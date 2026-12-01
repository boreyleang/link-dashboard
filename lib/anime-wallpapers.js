/**
 * Top Anime background wallpaper & slideshow service (pure + injectable adapters).
 * Fetches trending/top SFW anime titles from AniList and high-resolution (1080p–4K)
 * 16:9 anime wallpapers from Wallhaven (ranked by favorites & resolution),
 * with AniList/Openverse fallbacks and local caching.
 */
import { searchBackgroundImages } from './images.js';

export const ANIME_SLIDESHOW_KEY = 'linkDashboard_animeSlideshow';
export const ANIME_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
export const MIN_SLIDESHOW_SECONDS = 3;
export const MAX_SLIDESHOW_SECONDS = 3600;
export const DEFAULT_SLIDESHOW_SECONDS = 15;

export const MIN_WALLPAPER_WIDTH = 1920;
export const MIN_WALLPAPER_HEIGHT = 1080;
export const MIN_WALLPAPER_BYTES = 120 * 1024;
export const MAX_WALLPAPER_BYTES = 8 * 1024 * 1024;
const MIN_WALLPAPER_RATIO = 1.45;
const MAX_WALLPAPER_RATIO = 2.2;

const ANILIST_GRAPHQL = 'https://graphql.anilist.co';
const WALLHAVEN_SEARCH = 'https://wallhaven.cc/api/v1/search';

/** Curated popular/top anime fallback list (available immediately offline). */
export const TOP_ANIME_DEFAULTS = [
  'Frieren: Beyond Journey\'s End',
  'Attack on Titan',
  'Demon Slayer',
  'Jujutsu Kaisen',
  'Solo Leveling',
  'Your Name',
  'Suzume',
  'Spirited Away',
  'One Piece',
  'Naruto',
  'Chainsaw Man',
  'Spy x Family',
  'Cyberpunk: Edgerunners',
  'Violet Evergarden',
  'Fullmetal Alchemist: Brotherhood',
  'Steins;Gate',
  'Death Note',
  'Hunter x Hunter',
  'Bleach',
  'My Hero Academia',
];

/**
 * Clamp slideshow interval in seconds to a safe range.
 * @param {number|string} value
 * @returns {number}
 */
export function normalizeSlideshowSeconds(value) {
  const num = Math.round(Number(value));
  if (!Number.isFinite(num) || num <= 0) return DEFAULT_SLIDESHOW_SECONDS;
  return Math.max(MIN_SLIDESHOW_SECONDS, Math.min(MAX_SLIDESHOW_SECONDS, num));
}

function dedupeStrings(list) {
  const seen = new Set();
  const out = [];
  for (const item of list) {
    const clean = String(item || '').trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
  }
  return out;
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

/**
 * True when a Wallhaven candidate meets HD/4K widescreen wallpaper quality standards.
 * Rejects non-SFW, low-resolution, tiny over-compressed files, huge >8MB files,
 * portrait images, and ultra-thin banner strips.
 * @param {object} item
 * @returns {boolean}
 */
export function isHighQualityWallhavenItem(item) {
  if (!item?.path || item.purity !== 'sfw') return false;
  const width = Number(item.dimension_x) || 0;
  const height = Number(item.dimension_y) || 0;
  const fileSize = Number(item.file_size) || 0;

  if (width && height) {
    if (width < MIN_WALLPAPER_WIDTH || height < MIN_WALLPAPER_HEIGHT) return false;
    const ratio = width / height;
    if (ratio < MIN_WALLPAPER_RATIO || ratio > MAX_WALLPAPER_RATIO) return false;
  } else if (item.ratio) {
    const ratio = Number(item.ratio);
    if (!Number.isFinite(ratio) || ratio < MIN_WALLPAPER_RATIO || ratio > MAX_WALLPAPER_RATIO) {
      return false;
    }
  }

  if (fileSize > 0 && (fileSize < MIN_WALLPAPER_BYTES || fileSize > MAX_WALLPAPER_BYTES)) {
    return false;
  }

  return true;
}

/**
 * Score a wallpaper candidate by resolution (4K/1440p > 1080p) and community favorites.
 * @param {object} item
 * @returns {number}
 */
export function scoreWallpaper(item) {
  const width = Number(item.width || item.dimension_x) || 0;
  const height = Number(item.height || item.dimension_y) || 0;
  const favorites = Number(item.favorites) || 0;
  const megapixels = (width * height) / 1_000_000;
  const ratio = width && height ? width / height : 1.78;
  const aspectBonus = Math.abs(ratio - 16 / 9) < 0.08 ? 10 : 0;
  return Math.min(megapixels, 10) * 6 + Math.log10(favorites + 1) * 18 + aspectBonus;
}

function shuffleList(items) {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/**
 * Fetch live top/trending SFW anime titles (plus banner wallpapers) from AniList.
 * Falls back gracefully to TOP_ANIME_DEFAULTS on network failure.
 * @param {typeof fetch} [fetchImpl]
 * @returns {Promise<{ titles: string[], banners: Array<object> }>}
 */
export async function fetchTopAnimeList(fetchImpl = globalThis.fetch) {
  const query = `
    query {
      trending: Page(page: 1, perPage: 20) {
        media(type: ANIME, sort: TRENDING_DESC, isAdult: false) {
          title { english romaji }
          bannerImage
        }
      }
      popular: Page(page: 1, perPage: 20) {
        media(type: ANIME, sort: SCORE_DESC, isAdult: false) {
          title { english romaji }
          bannerImage
        }
      }
    }
  `;

  try {
    const response = await fetchImpl(ANILIST_GRAPHQL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({ query }),
    });
    if (!response.ok) throw new Error(`AniList failed (${response.status})`);
    const json = await response.json();
    const allMedia = [
      ...(json?.data?.trending?.media || []),
      ...(json?.data?.popular?.media || []),
    ];

    const titles = [];
    const banners = [];
    for (const m of allMedia) {
      const title = String(m?.title?.english || m?.title?.romaji || '').trim();
      if (title) titles.push(title);
      if (m?.bannerImage) {
        banners.push({
          url: String(m.bannerImage),
          title: title || 'Top Anime',
          anime: title || 'Top Anime',
          source: 'anilist',
        });
      }
    }

    return {
      titles: dedupeStrings([...titles, ...TOP_ANIME_DEFAULTS]),
      banners: dedupeSlides(banners),
    };
  } catch {
    return {
      titles: [...TOP_ANIME_DEFAULTS],
      banners: [],
    };
  }
}

/**
 * Search SFW high-resolution (1080p–4K) widescreen anime wallpapers on Wallhaven.
 * Uses `toplist` / `favorites` sorting so every image is community-vetted.
 * @param {string} query
 * @param {{ random?: boolean, page?: number, fetchImpl?: typeof fetch }} [options]
 */
export async function searchWallhavenAnime(query, options = {}) {
  const fetchImpl = options.fetchImpl || globalThis.fetch;
  const url = new URL(WALLHAVEN_SEARCH);
  if (query && query !== 'random') {
    url.searchParams.set('q', query);
  }
  url.searchParams.set('categories', '010'); // anime only
  url.searchParams.set('purity', '100'); // SFW only
  url.searchParams.set('atleast', '1920x1080');
  url.searchParams.set('ratios', '16x9,16x10');
  if (options.random) {
    url.searchParams.set('sorting', 'toplist');
    url.searchParams.set('topRange', '1y');
    if (options.page) url.searchParams.set('page', String(options.page));
  } else {
    url.searchParams.set('sorting', 'favorites');
  }

  const response = await fetchImpl(url.toString(), {
    headers: { Accept: 'application/json' },
  });
  if (!response.ok) {
    throw new Error(`Wallhaven search failed (${response.status})`);
  }
  const json = await response.json();
  const filtered = (json?.data || [])
    .filter(isHighQualityWallhavenItem)
    .sort((a, b) => scoreWallpaper(b) - scoreWallpaper(a))
    .map((item) => ({
      url: String(item.path),
      thumbnail: String(item.thumbs?.large || item.thumbs?.original || item.path),
      width: Number(item.dimension_x) || 0,
      height: Number(item.dimension_y) || 0,
      favorites: Number(item.favorites) || 0,
      title: query && query !== 'random' ? query : 'Top Anime',
      anime: query && query !== 'random' ? query : 'Top Anime',
      resolution: String(item.resolution || ''),
      source: 'wallhaven',
    }));

  return options.random ? shuffleList(filtered) : filtered;
}

async function searchAniListBanner(animeQuery, fetchImpl = globalThis.fetch) {
  const query = `
    query ($search: String) {
      Page(page: 1, perPage: 10) {
        media(type: ANIME, search: $search, sort: POPULARITY_DESC, isAdult: false) {
          title { english romaji }
          bannerImage
        }
      }
    }
  `;
  const response = await fetchImpl(ANILIST_GRAPHQL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ query, variables: { search: animeQuery } }),
  });
  if (!response.ok) return [];
  const json = await response.json();
  return (json?.data?.Page?.media || [])
    .filter((m) => m?.bannerImage)
    .map((m) => {
      const name = String(m.title?.english || m.title?.romaji || animeQuery).trim();
      return {
        url: String(m.bannerImage),
        title: name,
        anime: name,
        source: 'anilist',
      };
    });
}

/**
 * Fetch high-resolution anime wallpapers for a chosen anime or `'random'` (top anime).
 * Prefers vetted 1080p–4K Wallhaven wallpapers; tries simplified title (before `:`)
 * before falling back to Openverse (large) or AniList banners only if no HD wallpapers exist.
 * @param {string} selection `'random'` or an anime title
 * @param {{ fetchImpl?: typeof fetch, searchOpenverse?: typeof searchBackgroundImages }} [deps]
 */
export async function fetchAnimeWallpapers(selection = 'random', deps = {}) {
  const fetchImpl = deps.fetchImpl || globalThis.fetch;
  const searchOpenverse = deps.searchOpenverse || searchBackgroundImages;
  const clean = String(selection || 'random').trim() || 'random';
  const isRandom = clean.toLowerCase() === 'random';

  let slides = [];

  // 1. Primary: Wallhaven high-res SFW 16:9 wallpapers sorted by toplist/favorites
  try {
    const query = isRandom ? '' : clean;
    slides = await searchWallhavenAnime(query, {
      random: isRandom,
      page: isRandom ? 1 : undefined,
      fetchImpl,
    });

    // Retry with shorter main title (e.g. "Frieren: Beyond..." -> "Frieren") if few matches
    if (!isRandom && slides.length < 3 && clean.includes(':')) {
      const shortTitle = clean.split(':')[0].trim();
      if (shortTitle) {
        const extra = await searchWallhavenAnime(shortTitle, { random: false, fetchImpl });
        slides = dedupeSlides([...slides, ...extra]);
      }
    }
  } catch {
    slides = [];
  }

  // 2. Fallback only when Wallhaven yields < 3 HD slides: Openverse large wide images (>= 1600x900)
  if (slides.length < 3) {
    try {
      const q = isRandom ? 'anime landscape illustration' : `${clean.split(':')[0].trim()} anime`;
      const ov = await searchOpenverse(q, { pageSize: 12, aspectRatio: 'wide', size: 'large' });
      const hdOv = (ov.images || []).filter(
        (img) => (!img.width || img.width >= 1600) && (!img.height || img.height >= 900),
      );
      slides = dedupeSlides([
        ...slides,
        ...hdOv.map((img) => ({
          ...img,
          anime: isRandom ? 'Top Anime' : clean,
        })),
      ]);
    } catch {
      // ignore
    }
  }

  // 3. Last resort only when still empty (e.g. local preview where Wallhaven has no CORS): AniList banners
  if (slides.length === 0) {
    try {
      if (isRandom) {
        const top = await fetchTopAnimeList(fetchImpl);
        slides = dedupeSlides(top.banners);
      } else {
        slides = dedupeSlides(await searchAniListBanner(clean, fetchImpl));
      }
    } catch {
      // ignore
    }
  }

  return slides.slice(0, 20);
}

function defaultStorageAdapter() {
  return {
    async read() {
      if (typeof chrome !== 'undefined' && chrome.storage?.local) {
        const res = await chrome.storage.local.get(ANIME_SLIDESHOW_KEY);
        return res[ANIME_SLIDESHOW_KEY] ?? null;
      }
      try {
        const raw = localStorage.getItem(ANIME_SLIDESHOW_KEY);
        return raw ? JSON.parse(raw) : null;
      } catch {
        return null;
      }
    },
    async write(value) {
      if (typeof chrome !== 'undefined' && chrome.storage?.local) {
        await chrome.storage.local.set({ [ANIME_SLIDESHOW_KEY]: value });
        return;
      }
      localStorage.setItem(ANIME_SLIDESHOW_KEY, JSON.stringify(value));
    },
  };
}

/**
 * Create an anime slideshow store + rotation controller.
 */
export function createAnimeSlideshowStore(deps = {}) {
  const storage = deps.storage || defaultStorageAdapter();
  const fetchSlidesFn = deps.fetchSlidesFn || fetchAnimeWallpapers;

  let data = {
    anime: 'random',
    fetchedAt: 0,
    index: 0,
    lastRotatedAt: 0,
    slides: [],
  };

  async function load() {
    const saved = await storage.read();
    if (saved && typeof saved === 'object') {
      data = {
        anime: String(saved.anime || 'random'),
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

  async function ensureSlidesForAnime(anime = 'random', { force = false } = {}) {
    const clean = String(anime || 'random').trim() || 'random';
    const sameAnime = data.anime.toLowerCase() === clean.toLowerCase();
    const expired = Date.now() - data.fetchedAt > ANIME_CACHE_TTL_MS;

    if (!force && sameAnime && data.slides.length > 0 && !expired) {
      return data.slides;
    }

    const slides = await fetchSlidesFn(clean);
    data = {
      anime: clean,
      fetchedAt: Date.now(),
      index: 0,
      lastRotatedAt: Date.now(),
      slides,
    };
    await save();
    return slides;
  }

  function shouldRotateOnLoad(playback, intervalSec, now = Date.now()) {
    if (playback !== 'slideshow' || data.slides.length < 2) return false;
    const ms = normalizeSlideshowSeconds(intervalSec) * 1000;
    return now - data.lastRotatedAt >= ms;
  }

  return {
    load,
    save,
    getData: () => data,
    getCurrentSlide,
    getNextSlide,
    advance,
    ensureSlidesForAnime,
    shouldRotateOnLoad,
  };
}

export const animeSlideshowStore = createAnimeSlideshowStore();
