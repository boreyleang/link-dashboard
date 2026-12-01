/**
 * City-based background slideshow service (pure + injectable adapters).
 * Resolves user's city via browser Geolocation + BigDataCloud reverse geocoding
 * (with timezone fallback), fetches landscape city photos via Openverse,
 * and caches slides locally in chrome.storage.local (or localStorage).
 */
import { searchBackgroundImages } from './images.js';

export const SLIDESHOW_STORAGE_KEY = 'linkDashboard_slideshow';
export const SLIDESHOW_CACHE_TTL_MS = 24 * 60 * 60 * 1000;

export const SLIDESHOW_INTERVALS = {
  newtab: 0,
  '1m': 60 * 1000,
  '5m': 5 * 60 * 1000,
  '15m': 15 * 60 * 1000,
  '1h': 60 * 60 * 1000,
};

const REVERSE_GEOCODE_URL = 'https://api.bigdatacloud.net/data/reverse-geocode-client';

/**
 * Derive a fallback city name from an IANA timezone string (e.g. "Asia/Phnom_Penh" -> "Phnom Penh").
 * @param {string} [timeZone]
 * @returns {string}
 */
export function cityFromTimeZone(timeZone) {
  const tz = String(
    timeZone || Intl.DateTimeFormat?.().resolvedOptions?.().timeZone || '',
  ).trim();
  if (!tz || !tz.includes('/')) return '';
  const segment = tz.split('/').pop() || '';
  return segment.replace(/_/g, ' ').trim();
}

/**
 * Reverse geocode coordinates into `{ city, country, label }` via BigDataCloud.
 * @param {number} latitude
 * @param {number} longitude
 * @param {typeof fetch} [fetchImpl]
 * @returns {Promise<{ city: string, country: string, label: string }>}
 */
export async function reverseGeocodeCity(latitude, longitude, fetchImpl = globalThis.fetch) {
  const url = new URL(REVERSE_GEOCODE_URL);
  url.searchParams.set('latitude', String(latitude));
  url.searchParams.set('longitude', String(longitude));
  url.searchParams.set('localityLanguage', 'en');

  const response = await fetchImpl(url.toString());
  if (!response.ok) {
    throw new Error(`Location lookup failed (${response.status})`);
  }
  const data = await response.json();
  const city = String(
    data.city || data.locality || data.principalSubdivision || '',
  ).trim();
  const country = String(data.countryName || '').trim();
  const label = [city, country].filter(Boolean).join(', ');
  if (!city && !country) {
    throw new Error('Could not determine city name');
  }
  return { city: city || country, country, label: label || city || country };
}

/**
 * Request the browser's current geolocation position as a Promise.
 * @param {Geolocation} [geo]
 * @returns {Promise<{ latitude: number, longitude: number }>}
 */
export function requestBrowserCoordinates(geo = globalThis.navigator?.geolocation) {
  return new Promise((resolve, reject) => {
    if (!geo || typeof geo.getCurrentPosition !== 'function') {
      reject(new Error('Geolocation is not supported in this browser'));
      return;
    }
    geo.getCurrentPosition(
      (pos) => resolve({
        latitude: pos.coords.latitude,
        longitude: pos.coords.longitude,
      }),
      (err) => {
        if (err?.code === 1) {
          reject(new Error('Location permission was denied'));
        } else {
          reject(new Error(err?.message || 'Could not detect your location'));
        }
      },
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 300000 },
    );
  });
}

/**
 * Fetch landscape wallpaper slides for a city using Openverse.
 * Tries `"<city> skyline"` first and falls back to `"<city>"` if too few results.
 * @param {string} cityLabel
 * @param {{ searchFn?: typeof searchBackgroundImages }} [deps]
 */
export async function fetchCitySlides(cityLabel, deps = {}) {
  const searchFn = deps.searchFn || searchBackgroundImages;
  const raw = String(cityLabel || '').trim();
  if (!raw) return [];
  const cityOnly = raw.split(',')[0].trim() || raw;

  let res = await searchFn(`${cityOnly} skyline`, { pageSize: 16, aspectRatio: 'wide' });
  let images = res.images || [];
  if (images.length < 4 && raw !== cityOnly) {
    const broader = await searchFn(raw, { pageSize: 16, aspectRatio: 'wide' });
    images = dedupeSlides([...images, ...(broader.images || [])]);
  }
  if (images.length < 4) {
    const fallback = await searchFn(cityOnly, { pageSize: 16, aspectRatio: 'wide' });
    images = dedupeSlides([...images, ...(fallback.images || [])]);
  }
  return images.slice(0, 16);
}

function dedupeSlides(list) {
  const seen = new Set();
  const out = [];
  for (const item of list) {
    if (!item?.url || seen.has(item.url)) continue;
    seen.add(item.url);
    out.push(item);
  }
  return out;
}

function defaultStorageAdapter() {
  return {
    async read() {
      if (typeof chrome !== 'undefined' && chrome.storage?.local) {
        const res = await chrome.storage.local.get(SLIDESHOW_STORAGE_KEY);
        return res[SLIDESHOW_STORAGE_KEY] ?? null;
      }
      try {
        const raw = localStorage.getItem(SLIDESHOW_STORAGE_KEY);
        return raw ? JSON.parse(raw) : null;
      } catch {
        return null;
      }
    },
    async write(value) {
      if (typeof chrome !== 'undefined' && chrome.storage?.local) {
        await chrome.storage.local.set({ [SLIDESHOW_STORAGE_KEY]: value });
        return;
      }
      localStorage.setItem(SLIDESHOW_STORAGE_KEY, JSON.stringify(value));
    },
  };
}

/**
 * Create a slideshow store + rotation controller.
 */
export function createSlideshowStore(deps = {}) {
  const storage = deps.storage || defaultStorageAdapter();
  const fetchSlidesFn = deps.fetchSlidesFn || fetchCitySlides;

  let data = {
    city: '',
    fetchedAt: 0,
    index: 0,
    lastRotatedAt: 0,
    slides: [],
  };

  async function load() {
    const saved = await storage.read();
    if (saved && typeof saved === 'object') {
      data = {
        city: String(saved.city || ''),
        fetchedAt: Number(saved.fetchedAt) || 0,
        index: Number(saved.index) || 0,
        lastRotatedAt: Number(saved.lastRotatedAt) || 0,
        slides: Array.isArray(saved.slides) ? saved.slides : [],
      };
    }
    return data;
  }

  async function save() {
    await storage.write(data);
  }

  function getCurrentSlide() {
    if (!data.slides.length) return null;
    const idx = ((data.index % data.slides.length) + data.slides.length) % data.slides.length;
    return data.slides[idx] || null;
  }

  function getNextSlide() {
    if (data.slides.length < 2) return null;
    const idx = ((data.index + 1) % data.slides.length + data.slides.length) % data.slides.length;
    return data.slides[idx] || null;
  }

  async function advance() {
    if (!data.slides.length) return null;
    data.index = (data.index + 1) % data.slides.length;
    data.lastRotatedAt = Date.now();
    await save();
    return getCurrentSlide();
  }

  /**
   * Ensure slides exist for `city`, refreshing if empty, city changed, or TTL expired.
   */
  async function ensureSlidesForCity(city, { force = false } = {}) {
    const cleanCity = String(city || '').trim();
    if (!cleanCity) return [];
    const sameCity = data.city.toLowerCase() === cleanCity.toLowerCase();
    const expired = Date.now() - data.fetchedAt > SLIDESHOW_CACHE_TTL_MS;

    if (!force && sameCity && data.slides.length > 0 && !expired) {
      return data.slides;
    }

    const slides = await fetchSlidesFn(cleanCity);
    data = {
      city: cleanCity,
      fetchedAt: Date.now(),
      index: 0,
      lastRotatedAt: Date.now(),
      slides,
    };
    await save();
    return slides;
  }

  function shouldRotateOnLoad(intervalKey, now = Date.now()) {
    if (data.slides.length < 2) return false;
    if (intervalKey === 'newtab') return true;
    const ms = SLIDESHOW_INTERVALS[intervalKey];
    if (!ms) return false;
    return now - data.lastRotatedAt >= ms;
  }

  return {
    load,
    save,
    getData: () => data,
    getCurrentSlide,
    getNextSlide,
    advance,
    ensureSlidesForCity,
    shouldRotateOnLoad,
  };
}

export const slideshowStore = createSlideshowStore();
