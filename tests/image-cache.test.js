import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  createImageCache,
  isCacheableImageUrl,
  formatBytes,
  MAX_CACHE_ITEM_BYTES,
} from '../lib/image-cache.js';

function createMemoryStorage(initial = null) {
  let data = initial;
  let writes = 0;
  return {
    async read() {
      return data ? structuredClone(data) : null;
    },
    async write(next) {
      writes += 1;
      data = structuredClone(next);
    },
    getWrites: () => writes,
    peek: () => data,
  };
}

describe('isCacheableImageUrl / formatBytes', () => {
  it('accepts http and https URLs only', () => {
    assert.equal(isCacheableImageUrl('https://www.google.com/s2/favicons?domain=github.com&sz=128'), true);
    assert.equal(isCacheableImageUrl('http://example.com/icon.png'), true);
    assert.equal(isCacheableImageUrl('data:image/png;base64,abc'), false);
    assert.equal(isCacheableImageUrl('blob:https://example.com/123'), false);
    assert.equal(isCacheableImageUrl(''), false);
  });

  it('formats byte counts cleanly', () => {
    assert.equal(formatBytes(512), '512 B');
    assert.equal(formatBytes(2048), '2.0 KB');
    assert.equal(formatBytes(1024 * 1024 * 1.5), '1.50 MB');
  });
});

describe('createImageCache', () => {
  it('returns original URL on cache miss and cached data URL on cache hit', async () => {
    const storage = createMemoryStorage();
    const cache = createImageCache({ storage, debounceMs: 0 });
    await cache.load();

    const url = 'https://www.google.com/s2/favicons?domain=github.com&sz=128';
    assert.equal(cache.hasCachedImage(url), false);
    assert.equal(cache.resolveImageSrc(url), url);

    const dataUrl = 'data:image/png;base64,iVBORw0KGgo=';
    await cache.setCachedImage(url, dataUrl, { immediate: true });

    assert.equal(cache.hasCachedImage(url), true);
    assert.equal(cache.getCachedImage(url), dataUrl);
    assert.equal(cache.resolveImageSrc(url), dataUrl);
    assert.deepEqual(cache.getCacheStats(), { count: 1, totalBytes: dataUrl.length });
  });

  it('fetches, converts to data URL, persists, and deduplicates concurrent requests', async () => {
    const storage = createMemoryStorage();
    let fetchCalls = 0;
    const pngBytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);

    const cache = createImageCache({
      storage,
      debounceMs: 0,
      fetchImpl: async () => {
        fetchCalls += 1;
        return {
          ok: true,
          headers: new Map([['content-type', 'image/png']]),
          async blob() {
            return new Blob([pngBytes], { type: 'image/png' });
          },
        };
      },
    });
    await cache.load();

    const url = 'https://www.google.com/s2/favicons?domain=google.com&sz=128';
    const [a, b] = await Promise.all([cache.cacheImageUrl(url), cache.cacheImageUrl(url)]);

    assert.equal(fetchCalls, 1);
    assert.match(a, /^data:image\/png;base64,/);
    assert.equal(a, b);

    await cache.persistNow();
    const reloaded = createImageCache({ storage, debounceMs: 0 });
    await reloaded.load();
    assert.equal(reloaded.getCachedImage(url), a);
  });

  it('ignores non-image responses, failed fetches, and oversized blobs', async () => {
    const storage = createMemoryStorage();
    const cache = createImageCache({
      storage,
      debounceMs: 0,
      fetchImpl: async (url) => {
        if (url.includes('html')) {
          return {
            ok: true,
            headers: new Map([['content-type', 'text/html']]),
            async blob() {
              return new Blob(['<html></html>'], { type: 'text/html' });
            },
          };
        }
        if (url.includes('big')) {
          return {
            ok: true,
            headers: new Map([['content-type', 'image/png']]),
            async blob() {
              return new Blob([new Uint8Array(MAX_CACHE_ITEM_BYTES + 1)], { type: 'image/png' });
            },
          };
        }
        throw new Error('CORS blocked');
      },
    });
    await cache.load();

    assert.equal(await cache.cacheImageUrl('https://example.com/html'), '');
    assert.equal(await cache.cacheImageUrl('https://example.com/big'), '');
    assert.equal(await cache.cacheImageUrl('https://example.com/cors'), '');
    assert.deepEqual(cache.getCacheStats(), { count: 0, totalBytes: 0 });
  });

  it('supports manual clear of 1 cached image and clearing all cached images', async () => {
    const storage = createMemoryStorage();
    const cache = createImageCache({ storage, debounceMs: 0 });
    await cache.load();

    const url1 = 'https://www.google.com/s2/favicons?domain=github.com&sz=128';
    const url2 = 'https://www.google.com/s2/favicons?domain=youtube.com&sz=128';
    await cache.setCachedImage(url1, 'data:image/png;base64,AAAA', { immediate: true });
    await cache.setCachedImage(url2, 'data:image/png;base64,BBBB', { immediate: true });

    assert.equal(cache.getCacheStats().count, 2);

    // Clear 1
    const removed = await cache.removeCachedImage(url1);
    assert.equal(removed, true);
    assert.equal(cache.hasCachedImage(url1), false);
    assert.equal(cache.resolveImageSrc(url1), url1);
    assert.equal(cache.hasCachedImage(url2), true);

    // Removing missing returns false
    assert.equal(await cache.removeCachedImage(url1), false);

    // Clear all
    const clearedCount = await cache.clearAllCachedImages();
    assert.equal(clearedCount, 1);
    assert.equal(cache.getCacheStats().count, 0);
    assert.equal(cache.resolveImageSrc(url2), url2);

    // Verify persisted state is empty
    const reloaded = createImageCache({ storage, debounceMs: 0 });
    await reloaded.load();
    assert.equal(reloaded.getCacheStats().count, 0);
  });

  it('evicts oldest entries when storage quota throws on write', async () => {
    const url1 = 'https://example.com/1.png';
    const url2 = 'https://example.com/2.png';
    let stored = null;
    const quotaStorage = {
      async read() { return stored; },
      async write(payload) {
        if (Object.keys(payload.entries).length > 1) {
          throw new Error('QuotaExceededError');
        }
        stored = structuredClone(payload);
      },
    };

    const cache = createImageCache({ storage: quotaStorage, debounceMs: 0 });
    await cache.load();
    await cache.setCachedImage(url1, 'data:image/png;base64,OLD', { immediate: true });
    await new Promise((r) => setTimeout(r, 5));
    await cache.setCachedImage(url2, 'data:image/png;base64,NEW', { immediate: true });

    assert.equal(cache.hasCachedImage(url1), false);
    assert.equal(cache.hasCachedImage(url2), true);
  });
});
