/**
 * Local image cache for remote shortcut icons.
 * Stores fetched remote icon URLs as data URLs in chrome.storage.local
 * (falling back to localStorage in non-extension preview environments)
 * so icons render immediately on browser startup without waiting on the network.
 */

export const IMAGE_CACHE_KEY = 'linkDashboard_imageCache';
export const MAX_CACHE_ITEM_BYTES = 512 * 1024;
const MAX_CONCURRENT_FETCHES = 6;
const PERSIST_DEBOUNCE_MS = 350;

/**
 * True when a string is an HTTP(S) URL eligible for caching.
 * Data URLs, blob URLs, and empty values are not cached externally.
 * @param {string} value
 * @returns {boolean}
 */
export function isCacheableImageUrl(value) {
  const text = String(value || '').trim();
  return /^https?:\/\//i.test(text);
}

/**
 * Format a byte length into a concise human-readable label.
 * @param {number} bytes
 * @returns {string}
 */
export function formatBytes(bytes) {
  const n = Math.max(0, Number(bytes) || 0);
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}

function arrayBufferToBase64(buffer) {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(buffer).toString('base64');
  }
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

async function blobToDataUrl(blob) {
  const buffer = await blob.arrayBuffer();
  const rawMime = String(blob.type || '').split(';')[0].trim().toLowerCase();
  const mime = rawMime.startsWith('image/') ? rawMime : 'image/png';
  const base64 = arrayBufferToBase64(buffer);
  return `data:${mime};base64,${base64}`;
}

function defaultStorageAdapter() {
  return {
    async read() {
      if (typeof chrome !== 'undefined' && chrome.storage?.local) {
        const result = await chrome.storage.local.get(IMAGE_CACHE_KEY);
        return result[IMAGE_CACHE_KEY] ?? null;
      }
      try {
        const raw = localStorage.getItem(IMAGE_CACHE_KEY);
        return raw ? JSON.parse(raw) : null;
      } catch {
        return null;
      }
    },
    async write(payload) {
      if (typeof chrome !== 'undefined' && chrome.storage?.local) {
        await chrome.storage.local.set({ [IMAGE_CACHE_KEY]: payload });
        return;
      }
      localStorage.setItem(IMAGE_CACHE_KEY, JSON.stringify(payload));
    },
  };
}

function normalizeStore(raw) {
  if (!raw || typeof raw !== 'object') return {};
  const source = raw.entries && typeof raw.entries === 'object' ? raw.entries : raw;
  const clean = {};
  for (const [url, entry] of Object.entries(source)) {
    if (!isCacheableImageUrl(url)) continue;
    if (!entry || typeof entry !== 'object') continue;
    if (typeof entry.dataUrl !== 'string' || !entry.dataUrl.startsWith('data:image/')) continue;
    clean[url] = {
      dataUrl: entry.dataUrl,
      cachedAt: Number(entry.cachedAt) || 0,
      bytes: Number(entry.bytes) || entry.dataUrl.length,
    };
  }
  return clean;
}

/**
 * Create an image cache manager instance.
 * Accepts optional dependency overrides for deterministic unit testing.
 * @param {{ storage?: { read: () => Promise<any>, write: (data: any) => Promise<void> }, fetchImpl?: typeof fetch, debounceMs?: number }} [deps]
 */
export function createImageCache(deps = {}) {
  const storage = deps.storage || defaultStorageAdapter();
  const fetchFn = deps.fetchImpl || ((...args) => globalThis.fetch(...args));
  const debounceMs = deps.debounceMs ?? PERSIST_DEBOUNCE_MS;

  /** @type {Record<string, { dataUrl: string, cachedAt: number, bytes: number }>} */
  let entries = {};
  let loaded = false;
  let persistTimer = null;
  let persistPromise = Promise.resolve();

  const inFlight = new Map();
  const queue = [];
  let activeFetches = 0;

  async function load() {
    try {
      const raw = await storage.read();
      entries = normalizeStore(raw);
    } catch {
      entries = {};
    }
    loaded = true;
    return entries;
  }

  async function persistNow() {
    clearTimeout(persistTimer);
    persistTimer = null;

    const writeWithEviction = async () => {
      try {
        await storage.write({ entries });
      } catch (err) {
        // Evict oldest entries if localStorage quota is hit in preview mode
        const keysByAge = Object.keys(entries).sort(
          (a, b) => (entries[a].cachedAt || 0) - (entries[b].cachedAt || 0),
        );
        while (keysByAge.length > 0) {
          const oldest = keysByAge.shift();
          delete entries[oldest];
          try {
            await storage.write({ entries });
            return;
          } catch {
            // keep evicting until write succeeds or empty
          }
        }
        console.warn('Failed to persist image cache', err);
      }
    };

    persistPromise = persistPromise.then(writeWithEviction, writeWithEviction);
    return persistPromise;
  }

  function schedulePersist() {
    if (debounceMs <= 0) {
      return persistNow();
    }
    clearTimeout(persistTimer);
    persistTimer = setTimeout(() => {
      persistNow();
    }, debounceMs);
    return persistPromise;
  }

  function getCachedImage(url) {
    const key = String(url || '').trim();
    if (!key) return '';
    return entries[key]?.dataUrl || '';
  }

  function hasCachedImage(url) {
    return Boolean(getCachedImage(url));
  }

  function resolveImageSrc(url) {
    const key = String(url || '').trim();
    if (!key) return '';
    return getCachedImage(key) || key;
  }

  function setCachedImage(url, dataUrl, { immediate = false } = {}) {
    const key = String(url || '').trim();
    if (!isCacheableImageUrl(key)) return false;
    if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/')) return false;
    if (dataUrl.length > MAX_CACHE_ITEM_BYTES) return false;

    entries[key] = {
      dataUrl,
      cachedAt: Date.now(),
      bytes: dataUrl.length,
    };
    if (immediate) return persistNow();
    schedulePersist();
    return true;
  }

  async function removeCachedImage(url) {
    const key = String(url || '').trim();
    if (!key || !(key in entries)) return false;
    delete entries[key];
    await persistNow();
    return true;
  }

  async function clearAllCachedImages() {
    const count = Object.keys(entries).length;
    entries = {};
    await persistNow();
    return count;
  }

  function listCachedImages() {
    return Object.entries(entries)
      .map(([url, meta]) => ({
        url,
        dataUrl: meta.dataUrl,
        cachedAt: meta.cachedAt || 0,
        bytes: meta.bytes || meta.dataUrl.length,
      }))
      .sort((a, b) => b.cachedAt - a.cachedAt);
  }

  function getCacheStats() {
    let totalBytes = 0;
    let count = 0;
    for (const meta of Object.values(entries)) {
      count += 1;
      totalBytes += meta.bytes || meta.dataUrl.length;
    }
    return { count, totalBytes };
  }

  function pumpQueue() {
    while (activeFetches < MAX_CONCURRENT_FETCHES && queue.length > 0) {
      const task = queue.shift();
      activeFetches += 1;
      task().finally(() => {
        activeFetches -= 1;
        pumpQueue();
      });
    }
  }

  function enqueueFetch(fn) {
    return new Promise((resolve, reject) => {
      queue.push(async () => {
        try {
          resolve(await fn());
        } catch (err) {
          reject(err);
        }
      });
      pumpQueue();
    });
  }

  /**
   * Fetch a remote image URL and store it in local cache.
   * Deduplicates concurrent requests and rejects gracefully on non-image or CORS errors.
   * @param {string} url
   * @returns {Promise<string>} cached dataUrl, or '' if not cacheable / failed
   */
  function cacheImageUrl(url) {
    const key = String(url || '').trim();
    if (!isCacheableImageUrl(key)) return Promise.resolve('');

    const existing = getCachedImage(key);
    if (existing) return Promise.resolve(existing);

    if (inFlight.has(key)) return inFlight.get(key);

    const promise = enqueueFetch(async () => {
      try {
        const response = await fetchFn(key, {
          referrerPolicy: 'no-referrer',
          credentials: 'omit',
        });
        if (!response || !response.ok) return '';

        const contentType = String(response.headers?.get?.('content-type') || '').toLowerCase();
        if (contentType && !contentType.startsWith('image/') && !contentType.includes('octet-stream')) {
          return '';
        }

        const blob = await response.blob();
        if (!blob || blob.size === 0 || blob.size > MAX_CACHE_ITEM_BYTES) {
          return '';
        }
        if (blob.type && !blob.type.startsWith('image/') && blob.type !== 'application/octet-stream') {
          return '';
        }

        const dataUrl = await blobToDataUrl(blob);
        if (!dataUrl || dataUrl.length > MAX_CACHE_ITEM_BYTES) {
          return '';
        }
        entries[key] = {
          dataUrl,
          cachedAt: Date.now(),
          bytes: dataUrl.length,
        };
        schedulePersist();
        return dataUrl;
      } catch {
        return '';
      } finally {
        inFlight.delete(key);
      }
    });

    inFlight.set(key, promise);
    return promise;
  }

  return {
    isLoaded: () => loaded,
    load,
    persistNow,
    getCachedImage,
    hasCachedImage,
    resolveImageSrc,
    setCachedImage,
    removeCachedImage,
    clearAllCachedImages,
    listCachedImages,
    getCacheStats,
    cacheImageUrl,
  };
}

export const imageCache = createImageCache();
