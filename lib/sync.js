/**
 * Chrome Storage Sync helper (pure + injectable adapters).
 * Compacts state by stripping large embedded data: URLs (kept in local storage),
 * splits payloads into <= 6 KB chunks to stay under chrome.storage.sync's 8 KB
 * per-item quota, and merges newer synced state back into local state on load.
 */
import { faviconFromUrl } from './url.js';

export const SYNC_META_KEY = 'linkDashboard_sync_meta';
export const SYNC_CHUNK_PREFIX = 'linkDashboard_sync_';
export const SYNC_CHUNK_SIZE = 6000;
export const SYNC_MAX_TOTAL_BYTES = 92000;

function isDataUrl(value) {
  return typeof value === 'string' && value.trim().startsWith('data:');
}

function stripDataIcons(items) {
  if (!Array.isArray(items)) return [];
  return items.map((item) => {
    if (!item || typeof item !== 'object') return item;
    if (!isDataUrl(item.icon)) return { ...item };
    return { ...item, icon: '' };
  });
}

/**
 * Strip local-only data: URLs (uploaded icons & wallpaper photos) so the state
 * fits within chrome.storage.sync's 100 KB total quota.
 */
export function compactStateForSync(state, { includeArchived = true } = {}) {
  const settings = { ...(state?.settings || {}) };
  if (isDataUrl(settings.backgroundImage)) {
    settings.backgroundImage = '';
  }

  return {
    updatedAt: Number(state?.updatedAt) || Date.now(),
    settings,
    shortcuts: stripDataIcons(state?.shortcuts),
    archived: includeArchived ? stripDataIcons(state?.archived) : [],
  };
}

/** Split a string into fixed-size chunks (each <= maxLen characters). */
export function splitIntoChunks(str, maxLen = SYNC_CHUNK_SIZE) {
  const text = String(str || '');
  if (!text) return [''];
  const chunks = [];
  for (let i = 0; i < text.length; i += maxLen) {
    chunks.push(text.slice(i, i + maxLen));
  }
  return chunks;
}

/**
 * Build sync storage key/value payload with chunked shortcuts & archived arrays.
 * Drops archived links automatically if needed to stay under SYNC_MAX_TOTAL_BYTES.
 * Returns `{ payload, chunkCount, totalBytes, truncatedArchived, tooLarge }`.
 */
export function buildSyncPayload(state) {
  let compacted = compactStateForSync(state, { includeArchived: true });
  let truncatedArchived = false;

  const encode = (data) => {
    const bodyJson = JSON.stringify({
      shortcuts: data.shortcuts,
      archived: data.archived,
    });
    const chunks = splitIntoChunks(bodyJson, SYNC_CHUNK_SIZE);
    const meta = {
      version: 1,
      updatedAt: data.updatedAt,
      settings: data.settings,
      chunkCount: chunks.length,
    };
    const payload = { [SYNC_META_KEY]: meta };
    chunks.forEach((chunk, index) => {
      payload[`${SYNC_CHUNK_PREFIX}${index}`] = chunk;
    });
    const totalBytes = Object.entries(payload).reduce(
      (sum, [k, v]) => sum + k.length + JSON.stringify(v).length,
      0,
    );
    return { payload, chunkCount: chunks.length, totalBytes };
  };

  let result = encode(compacted);
  if (result.totalBytes > SYNC_MAX_TOTAL_BYTES && compacted.archived.length > 0) {
    truncatedArchived = true;
    compacted = compactStateForSync(state, { includeArchived: false });
    result = encode(compacted);
  }

  return {
    ...result,
    truncatedArchived,
    tooLarge: result.totalBytes > SYNC_MAX_TOTAL_BYTES,
  };
}

/**
 * Reassemble chunked sync entries read from chrome.storage.sync.
 * Returns null when no synced state exists or chunks are incomplete/corrupt.
 */
export function parseSyncPayload(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const meta = raw[SYNC_META_KEY];
  if (!meta || typeof meta !== 'object') return null;

  const chunkCount = Number(meta.chunkCount) || 0;
  if (chunkCount <= 0) return null;

  let json = '';
  for (let i = 0; i < chunkCount; i++) {
    const part = raw[`${SYNC_CHUNK_PREFIX}${i}`];
    if (typeof part !== 'string') return null;
    json += part;
  }

  try {
    const body = JSON.parse(json);
    return {
      updatedAt: Number(meta.updatedAt) || 0,
      settings: meta.settings && typeof meta.settings === 'object' ? meta.settings : {},
      shortcuts: Array.isArray(body.shortcuts) ? body.shortcuts : [],
      archived: Array.isArray(body.archived) ? body.archived : [],
    };
  } catch {
    return null;
  }
}

function restoreIconsFromLocal(syncedList, localList) {
  const localById = new Map();
  const localByUrl = new Map();
  for (const item of localList || []) {
    if (!item || !isDataUrl(item.icon)) continue;
    if (item.id) localById.set(item.id, item.icon);
    if (item.url) localByUrl.set(item.url, item.icon);
  }

  return (syncedList || []).map((item) => {
    if (!item || typeof item !== 'object') return item;
    if (item.icon) return item;
    const localDataIcon = localById.get(item.id) || localByUrl.get(item.url);
    return {
      ...item,
      icon: localDataIcon || (item.url ? faviconFromUrl(item.url) : ''),
    };
  });
}

/**
 * Merge a synced state snapshot with an optional existing local state snapshot,
 * preserving local-only data: URLs (uploaded wallpaper & custom data icons).
 */
export function mergeSyncedIntoLocal(syncState, localState = null) {
  const localSettings = localState?.settings || {};
  const syncedSettings = syncState?.settings || {};

  const mergedSettings = { ...syncedSettings };
  if (!mergedSettings.backgroundImage && isDataUrl(localSettings.backgroundImage)) {
    mergedSettings.backgroundImage = localSettings.backgroundImage;
  }

  return {
    updatedAt: Number(syncState?.updatedAt) || Date.now(),
    shortcuts: restoreIconsFromLocal(syncState?.shortcuts, localState?.shortcuts),
    archived: restoreIconsFromLocal(syncState?.archived, localState?.archived),
    settings: mergedSettings,
  };
}

function defaultChromeSyncAdapter() {
  return {
    isAvailable() {
      return typeof chrome !== 'undefined' && Boolean(chrome.storage?.sync);
    },
    async getAll() {
      return chrome.storage.sync.get(null);
    },
    async set(items) {
      await chrome.storage.sync.set(items);
    },
    async remove(keys) {
      if (keys.length) await chrome.storage.sync.remove(keys);
    },
    async getBytesInUse() {
      if (typeof chrome.storage.sync.getBytesInUse === 'function') {
        return chrome.storage.sync.getBytesInUse(null);
      }
      return null;
    },
  };
}

/**
 * Create a Chrome Sync client with an injectable storage adapter for tests.
 */
export function createSyncClient(adapter = defaultChromeSyncAdapter()) {
  async function read() {
    if (!adapter.isAvailable()) return null;
    try {
      const all = await adapter.getAll();
      return parseSyncPayload(all);
    } catch (err) {
      console.warn('Failed to read chrome.storage.sync', err);
      return null;
    }
  }

  async function write(state) {
    if (!adapter.isAvailable()) return { ok: false, reason: 'unavailable' };
    if (state?.settings?.syncEnabled === false) return { ok: false, reason: 'disabled' };

    const built = buildSyncPayload(state);
    if (built.tooLarge) {
      console.warn('Dashboard state exceeds chrome.storage.sync quota; skipping sync write');
      return { ok: false, reason: 'quota', totalBytes: built.totalBytes };
    }

    try {
      const existing = await adapter.getAll();
      const staleChunkKeys = Object.keys(existing || {}).filter((key) => {
        if (!key.startsWith(SYNC_CHUNK_PREFIX) || key === SYNC_META_KEY) return false;
        const idx = Number(key.slice(SYNC_CHUNK_PREFIX.length));
        return Number.isInteger(idx) && idx >= built.chunkCount;
      });
      await adapter.set(built.payload);
      if (staleChunkKeys.length) {
        await adapter.remove(staleChunkKeys);
      }
      return {
        ok: true,
        totalBytes: built.totalBytes,
        chunkCount: built.chunkCount,
        truncatedArchived: built.truncatedArchived,
      };
    } catch (err) {
      console.warn('Failed to write chrome.storage.sync', err);
      return { ok: false, reason: 'error', error: err?.message || 'Sync write failed' };
    }
  }

  async function getStatus() {
    if (!adapter.isAvailable()) {
      return { available: false, hasData: false, bytesInUse: 0, maxBytes: SYNC_MAX_TOTAL_BYTES, updatedAt: 0 };
    }
    try {
      const all = await adapter.getAll();
      const parsed = parseSyncPayload(all);
      const measured = await adapter.getBytesInUse?.();
      const bytesInUse = typeof measured === 'number'
        ? measured
        : Object.entries(all || {}).reduce((sum, [k, v]) => sum + k.length + JSON.stringify(v).length, 0);
      return {
        available: true,
        hasData: Boolean(parsed),
        bytesInUse,
        maxBytes: SYNC_MAX_TOTAL_BYTES,
        updatedAt: parsed?.updatedAt || 0,
      };
    } catch {
      return { available: true, hasData: false, bytesInUse: 0, maxBytes: SYNC_MAX_TOTAL_BYTES, updatedAt: 0 };
    }
  }

  return {
    isAvailable: () => adapter.isAvailable(),
    read,
    write,
    getStatus,
  };
}

export const syncClient = createSyncClient();
