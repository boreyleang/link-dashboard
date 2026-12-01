import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  SYNC_META_KEY,
  SYNC_CHUNK_PREFIX,
  SYNC_CHUNK_SIZE,
  SYNC_MAX_TOTAL_BYTES,
  compactStateForSync,
  buildSyncPayload,
  parseSyncPayload,
  mergeSyncedIntoLocal,
  createSyncClient,
} from '../lib/sync.js';

function createMockSyncAdapter(initial = {}) {
  const store = { ...initial };
  return {
    isAvailable: () => true,
    async getAll() {
      return structuredClone(store);
    },
    async set(items) {
      Object.assign(store, structuredClone(items));
    },
    async remove(keys) {
      for (const k of keys) delete store[k];
    },
    peek: () => store,
  };
}

describe('compactStateForSync', () => {
  it('strips data: URLs from shortcuts, archived items, and backgroundImage while keeping https URLs', () => {
    const state = {
      updatedAt: 12345,
      settings: {
        theme: 'light',
        backgroundImage: 'data:image/jpeg;base64,HUGE_WALLPAPER',
      },
      shortcuts: [
        { id: '1', title: 'Upload Icon', url: 'https://a.com', icon: 'data:image/png;base64,AAA' },
        { id: '2', title: 'URL Icon', url: 'https://b.com', icon: 'https://b.com/icon.png' },
      ],
      archived: [
        { id: '3', title: 'Old', url: 'https://c.com', icon: 'data:image/svg+xml;base64,BBB' },
      ],
    };

    const compacted = compactStateForSync(state);
    assert.equal(compacted.settings.backgroundImage, '');
    assert.equal(compacted.shortcuts[0].icon, '');
    assert.equal(compacted.shortcuts[1].icon, 'https://b.com/icon.png');
    assert.equal(compacted.archived[0].icon, '');
    assert.equal(compacted.updatedAt, 12345);
  });
});

describe('buildSyncPayload / parseSyncPayload', () => {
  it('chunks large shortcut lists below 8 KB per item and reassembles cleanly', () => {
    const shortcuts = Array.from({ length: 80 }, (_, i) => ({
      id: `sc_${i}`,
      title: `Shortcut ${i}`,
      url: `https://example${i}.com/some/path`,
      icon: `https://www.google.com/s2/favicons?domain=example${i}.com&sz=128`,
      group: 'Work',
      description: 'A sample description for testing sync chunking',
    }));

    const built = buildSyncPayload({
      updatedAt: 999,
      settings: { theme: 'light', backgroundGradient: 'light-aurora' },
      shortcuts,
      archived: [],
    });

    assert.equal(built.tooLarge, false);
    assert.ok(built.chunkCount >= 2);
    for (const [k, v] of Object.entries(built.payload)) {
      assert.ok(k.length + JSON.stringify(v).length <= 8192, `chunk ${k} exceeded 8 KB`);
    }

    const parsed = parseSyncPayload(built.payload);
    assert.equal(parsed.updatedAt, 999);
    assert.equal(parsed.settings.backgroundGradient, 'light-aurora');
    assert.equal(parsed.shortcuts.length, 80);
    assert.equal(parsed.shortcuts[79].id, 'sc_79');
  });

  it('drops archived items automatically when needed to stay within total quota', () => {
    const shortcuts = Array.from({ length: 50 }, (_, i) => ({
      id: `s_${i}`,
      title: `Link ${i}`,
      url: `https://site${i}.com`,
    }));
    const archived = Array.from({ length: 450 }, (_, i) => ({
      id: `arch_${i}`,
      title: `Archived Link Number ${i}`,
      url: `https://archived-example-${i}.com/very/long/path/segment/to/fill/quota`,
      description: 'Long archived description text to exceed total sync quota safely',
    }));

    const built = buildSyncPayload({
      updatedAt: 500,
      settings: { theme: 'dark' },
      shortcuts,
      archived,
    });

    assert.equal(built.truncatedArchived, true);
    assert.equal(built.tooLarge, false);
    assert.ok(built.totalBytes <= SYNC_MAX_TOTAL_BYTES);
    const parsed = parseSyncPayload(built.payload);
    assert.equal(parsed.shortcuts.length, 50);
    assert.equal(parsed.archived.length, 0);
  });

  it('returns null when chunks are missing or malformed', () => {
    assert.equal(parseSyncPayload(null), null);
    assert.equal(parseSyncPayload({ [SYNC_META_KEY]: { chunkCount: 2 }, [`${SYNC_CHUNK_PREFIX}0`]: '{}' }), null);
    assert.equal(parseSyncPayload({ [SYNC_META_KEY]: { chunkCount: 1 }, [`${SYNC_CHUNK_PREFIX}0`]: 'not-json' }), null);
  });
});

describe('mergeSyncedIntoLocal', () => {
  it('preserves local-only data: icons and uploaded background photo when merging synced updates', () => {
    const localState = {
      updatedAt: 100,
      settings: { theme: 'dark', backgroundImage: 'data:image/jpeg;base64,LOCAL_BG' },
      shortcuts: [
        { id: 'sc_1', title: 'GitHub', url: 'https://github.com', icon: 'data:image/png;base64,LOCAL_ICON' },
      ],
      archived: [],
    };
    const syncState = {
      updatedAt: 200,
      settings: { theme: 'light', backgroundImage: '' },
      shortcuts: [
        { id: 'sc_1', title: 'GitHub Pro', url: 'https://github.com', icon: '' },
        { id: 'sc_2', title: 'Claude', url: 'https://claude.ai', icon: '' },
      ],
      archived: [],
    };

    const merged = mergeSyncedIntoLocal(syncState, localState);
    assert.equal(merged.settings.theme, 'light');
    assert.equal(merged.settings.backgroundImage, 'data:image/jpeg;base64,LOCAL_BG');
    assert.equal(merged.shortcuts[0].title, 'GitHub Pro');
    assert.equal(merged.shortcuts[0].icon, 'data:image/png;base64,LOCAL_ICON');
    assert.match(merged.shortcuts[1].icon, /claude\.ai/);
  });
});

describe('createSyncClient', () => {
  it('writes, removes stale chunks on shrink, and restores across simulated reinstall', async () => {
    const adapter = createMockSyncAdapter();
    const client = createSyncClient(adapter);

    // First write with multiple chunks
    const many = Array.from({ length: 60 }, (_, i) => ({
      id: `sc_${i}`,
      title: `Site ${i}`,
      url: `https://example-${i}.com/path/to/page`,
      description: 'Long description so multiple chunks are written to sync storage',
    }));
    const res1 = await client.write({
      updatedAt: 1000,
      settings: { theme: 'light', syncEnabled: true },
      shortcuts: many,
      archived: [],
    });
    assert.equal(res1.ok, true);
    assert.ok(res1.chunkCount >= 2);
    assert.ok(SYNC_CHUNK_PREFIX + '1' in adapter.peek());

    // Shrink to 1 chunk and verify stale chunk 1 is removed
    const res2 = await client.write({
      updatedAt: 2000,
      settings: { theme: 'light', syncEnabled: true },
      shortcuts: [{ id: 'sc_0', title: 'Only One', url: 'https://example.com' }],
      archived: [],
    });
    assert.equal(res2.ok, true);
    assert.equal(res2.chunkCount, 1);
    assert.equal(SYNC_CHUNK_PREFIX + '1' in adapter.peek(), false);

    // Simulated reinstall: new client instance reading from the same sync adapter
    const freshClient = createSyncClient(adapter);
    const restored = await freshClient.read();
    assert.equal(restored.updatedAt, 2000);
    assert.equal(restored.settings.theme, 'light');
    assert.equal(restored.shortcuts.length, 1);
    assert.equal(restored.shortcuts[0].title, 'Only One');
  });

  it('skips sync write when syncEnabled is false', async () => {
    const adapter = createMockSyncAdapter();
    const client = createSyncClient(adapter);
    const res = await client.write({
      updatedAt: 1,
      settings: { syncEnabled: false },
      shortcuts: [],
      archived: [],
    });
    assert.deepEqual(res, { ok: false, reason: 'disabled' });
    assert.equal(await client.read(), null);
  });
});
