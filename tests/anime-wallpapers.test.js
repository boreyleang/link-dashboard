import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  TOP_ANIME_DEFAULTS,
  ANIME_CACHE_TTL_MS,
  MIN_WALLPAPER_BYTES,
  MAX_WALLPAPER_BYTES,
  normalizeSlideshowSeconds,
  isHighQualityWallhavenItem,
  scoreWallpaper,
  fetchTopAnimeList,
  searchWallhavenAnime,
  fetchAnimeWallpapers,
  createAnimeSlideshowStore,
} from '../lib/anime-wallpapers.js';

describe('normalizeSlideshowSeconds', () => {
  it('clamps seconds to [3, 3600] and defaults invalid values to 15', () => {
    assert.equal(normalizeSlideshowSeconds(10), 10);
    assert.equal(normalizeSlideshowSeconds(1), 3);
    assert.equal(normalizeSlideshowSeconds(99999), 3600);
    assert.equal(normalizeSlideshowSeconds('abc'), 15);
    assert.equal(normalizeSlideshowSeconds(0), 15);
  });
});

describe('fetchTopAnimeList', () => {
  it('fetches trending/popular anime from AniList and dedupes with defaults', async () => {
    const mockFetch = async () => ({
      ok: true,
      async json() {
        return {
          data: {
            trending: {
              media: [
                {
                  title: { english: 'Frieren: Beyond Journey\'s End', romaji: 'Sousou no Frieren' },
                  bannerImage: 'https://s4.anilist.co/banner1.jpg',
                },
              ],
            },
            popular: {
              media: [
                {
                  title: { english: 'Dandadan', romaji: 'Dandadan' },
                  bannerImage: 'https://s4.anilist.co/banner2.jpg',
                },
              ],
            },
          },
        };
      },
    });

    const result = await fetchTopAnimeList(mockFetch);
    assert.ok(result.titles.includes('Dandadan'));
    assert.ok(result.titles.includes('Frieren: Beyond Journey\'s End'));
    assert.equal(
      result.titles.filter((t) => t === 'Frieren: Beyond Journey\'s End').length,
      1,
    );
    assert.equal(result.banners.length, 2);
  });

  it('falls back to TOP_ANIME_DEFAULTS on network failure', async () => {
    const result = await fetchTopAnimeList(async () => {
      throw new Error('offline');
    });
    assert.deepEqual(result.titles, TOP_ANIME_DEFAULTS);
    assert.deepEqual(result.banners, []);
  });
});

describe('isHighQualityWallhavenItem / scoreWallpaper', () => {
  it('accepts HD/4K widescreen SFW wallpapers and rejects low-res, portrait, or tiny files', () => {
    const good = {
      purity: 'sfw',
      path: 'https://w.wallhaven.cc/4k.jpg',
      dimension_x: 3840,
      dimension_y: 2160,
      file_size: 1200000,
      favorites: 500,
    };
    const lowRes = { ...good, dimension_x: 1280, dimension_y: 720 };
    const portrait = { ...good, dimension_x: 1080, dimension_y: 1920 };
    const thinStrip = { ...good, dimension_x: 2560, dimension_y: 600 };
    const tiny = { ...good, file_size: MIN_WALLPAPER_BYTES - 1 };
    const huge = { ...good, file_size: MAX_WALLPAPER_BYTES + 1 };
    const nsfw = { ...good, purity: 'nsfw' };

    assert.equal(isHighQualityWallhavenItem(good), true);
    assert.equal(isHighQualityWallhavenItem(lowRes), false);
    assert.equal(isHighQualityWallhavenItem(portrait), false);
    assert.equal(isHighQualityWallhavenItem(thinStrip), false);
    assert.equal(isHighQualityWallhavenItem(tiny), false);
    assert.equal(isHighQualityWallhavenItem(huge), false);
    assert.equal(isHighQualityWallhavenItem(nsfw), false);
  });

  it('ranks 4K highly-favorited wallpapers above 1080p low-favorite ones', () => {
    const uhd = { dimension_x: 3840, dimension_y: 2160, favorites: 400 };
    const fhd = { dimension_x: 1920, dimension_y: 1080, favorites: 5 };
    assert.ok(scoreWallpaper(uhd) > scoreWallpaper(fhd));
  });
});

describe('searchWallhavenAnime', () => {
  it('requests SFW 16:9 HD+ anime wallpapers sorted by favorites or toplist and ranks best first', async () => {
    const mockFetch = async (url) => {
      assert.match(url, /categories=010/);
      assert.match(url, /purity=100/);
      assert.match(url, /atleast=1920x1080/);
      assert.match(url, /q=Demon\+Slayer/);
      assert.match(url, /sorting=favorites/);
      return {
        ok: true,
        async json() {
          return {
            data: [
              { id: '1', purity: 'sfw', path: 'https://w.wallhaven.cc/1080.jpg', dimension_x: 1920, dimension_y: 1080, file_size: 400000, favorites: 10, resolution: '1920x1080', thumbs: { large: 'https://th.wallhaven.cc/1080.jpg' } },
              { id: '2', purity: 'sfw', path: 'https://w.wallhaven.cc/4k.jpg', dimension_x: 3840, dimension_y: 2160, file_size: 2000000, favorites: 500, resolution: '3840x2160', thumbs: { large: 'https://th.wallhaven.cc/4k.jpg' } },
              { id: '3', purity: 'nsfw', path: 'https://w.wallhaven.cc/nsfw.jpg', dimension_x: 3840, dimension_y: 2160, file_size: 2000000, favorites: 900 },
              { id: '4', purity: 'sfw', path: 'https://w.wallhaven.cc/low.jpg', dimension_x: 800, dimension_y: 600, file_size: 200000, favorites: 900 },
            ],
          };
        },
      };
    };

    const slides = await searchWallhavenAnime('Demon Slayer', { fetchImpl: mockFetch });
    assert.equal(slides.length, 2);
    assert.equal(slides[0].url, 'https://w.wallhaven.cc/4k.jpg');
    assert.equal(slides[0].resolution, '3840x2160');
  });

  it('uses toplist sorting in random mode so random wallpapers remain high quality', async () => {
    let requestedUrl = '';
    const mockFetch = async (url) => {
      requestedUrl = url;
      return { ok: true, async json() { return { data: [] }; } };
    };
    await searchWallhavenAnime('', { random: true, fetchImpl: mockFetch });
    assert.match(requestedUrl, /sorting=toplist/);
    assert.match(requestedUrl, /topRange=1y/);
  });
});

describe('fetchAnimeWallpapers', () => {
  it('falls back to AniList banners when Wallhaven fails', async () => {
    const mockFetch = async (url) => {
      if (url.includes('wallhaven.cc')) {
        throw new Error('blocked');
      }
      return {
        ok: true,
        async json() {
          return {
            data: {
              trending: {
                media: [
                  { title: { english: 'Solo Leveling' }, bannerImage: 'https://s4.anilist.co/1.jpg' },
                  { title: { english: 'One Piece' }, bannerImage: 'https://s4.anilist.co/2.jpg' },
                  { title: { english: 'Bleach' }, bannerImage: 'https://s4.anilist.co/3.jpg' },
                ],
              },
              popular: { media: [] },
            },
          };
        },
      };
    };

    const slides = await fetchAnimeWallpapers('random', {
      fetchImpl: mockFetch,
      searchOpenverse: async () => ({ images: [] }),
    });
    assert.equal(slides.length, 3);
    assert.equal(slides[0].source, 'anilist');
  });
});

describe('createAnimeSlideshowStore', () => {
  it('supports fixed vs seconds-based slideshow rotation and anime cache', async () => {
    let saved = null;
    let fetches = 0;
    const store = createAnimeSlideshowStore({
      storage: {
        async read() { return saved ? structuredClone(saved) : null; },
        async write(v) { saved = structuredClone(v); },
      },
      fetchSlidesFn: async (anime) => {
        fetches += 1;
        return [
          { url: `https://img.test/${anime}/1.jpg`, anime },
          { url: `https://img.test/${anime}/2.jpg`, anime },
        ];
      },
    });

    await store.load();
    await store.ensureSlidesForAnime('Your Name');
    assert.equal(fetches, 1);
    assert.equal(store.getCurrentSlide().url, 'https://img.test/Your Name/1.jpg');

    // Cache hit for same anime
    await store.ensureSlidesForAnime('Your Name');
    assert.equal(fetches, 1);

    // Fixed mode never auto-rotates
    assert.equal(store.shouldRotateOnLoad('fixed', 5, Date.now() + 999999), false);

    // Slideshow mode rotates once intervalSec seconds have elapsed
    const last = store.getData().lastRotatedAt;
    assert.equal(store.shouldRotateOnLoad('slideshow', 10, last + 5000), false);
    assert.equal(store.shouldRotateOnLoad('slideshow', 10, last + 10000), true);

    await store.advance();
    assert.equal(store.getCurrentSlide().url, 'https://img.test/Your Name/2.jpg');

    // Switching to random fetches fresh slides
    await store.ensureSlidesForAnime('random');
    assert.equal(fetches, 2);

    // Expired TTL refreshes
    store.getData().fetchedAt -= ANIME_CACHE_TTL_MS + 1000;
    await store.ensureSlidesForAnime('random');
    assert.equal(fetches, 3);
  });
});
