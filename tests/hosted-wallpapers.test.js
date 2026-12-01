import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_HOSTED_REPO,
  DEFAULT_HOSTED_BRANCH,
  DEFAULT_HOSTED_PATH,
  HOSTED_CACHE_TTL_MS,
  normalizeSlideshowSeconds,
  isImageFilename,
  parseHostedImageFilename,
  categoryFromRelativePath,
  formatHostedSegmentLabel,
  getHostedSlideLabel,
  matchesHostedCategory,
  parseHostedSource,
  normalizeHostedIndexPayload,
  fetchHostedWallpapers,
  createHostedSlideshowStore,
} from '../lib/hosted-wallpapers.js';

function createMemoryStorage() {
  const store = {};
  return {
    async read(key, fallback) {
      return Object.prototype.hasOwnProperty.call(store, key) ? store[key] : fallback;
    },
    async write(key, value) {
      store[key] = value;
    },
  };
}

describe('normalizeSlideshowSeconds', () => {
  it('clamps seconds to [3, 3600] and defaults invalid values to 15', () => {
    assert.equal(normalizeSlideshowSeconds(10), 10);
    assert.equal(normalizeSlideshowSeconds(1), 3);
    assert.equal(normalizeSlideshowSeconds(99999), 3600);
    assert.equal(normalizeSlideshowSeconds('abc'), 15);
    assert.equal(normalizeSlideshowSeconds(0), 15);
  });
});

describe('isImageFilename', () => {
  it('accepts common web image extensions case-insensitively and rejects others', () => {
    assert.equal(isImageFilename('hero.jpg'), true);
    assert.equal(isImageFilename('HERO.PNG'), true);
    assert.equal(isImageFilename('bg.webp'), true);
    assert.equal(isImageFilename('bg.avif'), true);
    assert.equal(isImageFilename('anim.gif'), true);
    assert.equal(isImageFilename('index.json'), false);
    assert.equal(isImageFilename('README.md'), false);
  });
});

describe('parseHostedSource', () => {
  it('parses owner/repo, GitHub URLs, and direct JSON feed URLs', () => {
    const repoParsed = parseHostedSource({
      repo: 'boreyleang/link-dashboard',
      branch: 'main',
      path: '/wallpapers/',
    });
    assert.equal(repoParsed.type, 'github');
    assert.equal(repoParsed.owner, 'boreyleang');
    assert.equal(repoParsed.repo, 'link-dashboard');
    assert.equal(repoParsed.branch, 'main');
    assert.equal(repoParsed.folder, 'wallpapers');
    assert.equal(repoParsed.key, 'boreyleang/link-dashboard@main/wallpapers');

    const ghUrlParsed = parseHostedSource({
      repo: 'https://github.com/octocat/my-walls',
      branch: 'dev',
      path: 'images',
    });
    assert.equal(ghUrlParsed.type, 'github');
    assert.equal(ghUrlParsed.owner, 'octocat');
    assert.equal(ghUrlParsed.repo, 'my-walls');
    assert.equal(ghUrlParsed.branch, 'dev');
    assert.equal(ghUrlParsed.folder, 'images');

    const jsonUrlParsed = parseHostedSource({
      repo: 'https://example.com/walls/index.json',
    });
    assert.equal(jsonUrlParsed.type, 'json-url');
    assert.equal(jsonUrlParsed.url, 'https://example.com/walls/index.json');
  });

  it('defaults empty repo fields when called with defaults', () => {
    const parsed = parseHostedSource({
      repo: DEFAULT_HOSTED_REPO,
      branch: DEFAULT_HOSTED_BRANCH,
      path: DEFAULT_HOSTED_PATH,
    });
    assert.equal(parsed.type, 'github');
    assert.equal(parsed.branch, 'main');
    assert.equal(parsed.folder, 'wallpapers');
  });
});

describe('normalizeHostedIndexPayload', () => {
  it('normalizes relative paths, folder-prefixed paths, and full URLs into slides', () => {
    const source = parseHostedSource({
      repo: 'boreyleang/link-dashboard',
      branch: 'main',
      path: 'wallpapers',
    });
    const slides = normalizeHostedIndexPayload(
      {
        images: [
          'hero.jpg',
          { name: 'sunset.png', path: 'nature/sunset.png', category: 'nature' },
          { name: 'forest.jpg', path: 'wallpapers/nature/forest.jpg', category: 'nature' },
          { name: 'external.webp', url: 'https://cdn.example.com/external.webp', category: 'custom' },
        ],
      },
      source,
    );

    assert.equal(slides.length, 4);
    assert.equal(
      slides[0].url,
      'https://raw.githubusercontent.com/boreyleang/link-dashboard/main/wallpapers/hero.jpg',
    );
    assert.equal(
      slides[1].url,
      'https://raw.githubusercontent.com/boreyleang/link-dashboard/main/wallpapers/nature/sunset.png',
    );
    assert.equal(slides[1].category, 'nature');
    assert.equal(
      slides[2].url,
      'https://raw.githubusercontent.com/boreyleang/link-dashboard/main/wallpapers/nature/forest.jpg',
    );
    assert.equal(slides[3].url, 'https://cdn.example.com/external.webp');
    assert.equal(slides[3].category, 'custom');
  });
});

describe('fetchHostedWallpapers', () => {
  it('uses raw index.json fast path when available', async () => {
    const calls = [];
    const mockFetch = async (url) => {
      calls.push(url);
      return {
        ok: true,
        async json() {
          return {
            images: [
              { name: '01.jpg', path: 'anime/01.jpg', category: 'anime' },
            ],
          };
        },
      };
    };

    const slides = await fetchHostedWallpapers(
      { repo: 'boreyleang/link-dashboard', branch: 'main', path: 'wallpapers' },
      mockFetch,
    );
    assert.equal(calls.length, 1);
    assert.ok(calls[0].includes('raw.githubusercontent.com'));
    assert.ok(calls[0].endsWith('/index.json'));
    assert.equal(slides.length, 1);
    assert.equal(slides[0].category, 'anime');
  });

  it('falls back to GitHub Contents API including 1-level subfolders when index.json is missing', async () => {
    const mockFetch = async (url) => {
      if (url.includes('index.json')) {
        return { ok: false, status: 404, async json() { return {}; } };
      }
      if (url.endsWith('/contents/wallpapers?ref=main')) {
        return {
          ok: true,
          async json() {
            return [
              { type: 'file', name: 'root.jpg', download_url: 'https://raw.githubusercontent.com/u/r/main/wallpapers/root.jpg' },
              { type: 'file', name: 'README.md', download_url: 'https://raw.githubusercontent.com/u/r/main/wallpapers/README.md' },
              { type: 'dir', name: 'scenery', path: 'wallpapers/scenery' },
            ];
          },
        };
      }
      if (url.endsWith('/contents/wallpapers/scenery?ref=main')) {
        return {
          ok: true,
          async json() {
            return [
              { type: 'file', name: 'lake.webp', download_url: 'https://raw.githubusercontent.com/u/r/main/wallpapers/scenery/lake.webp' },
            ];
          },
        };
      }
      return { ok: false, status: 404, async json() { return {}; } };
    };

    const slides = await fetchHostedWallpapers(
      { repo: 'u/r', branch: 'main', path: 'wallpapers' },
      mockFetch,
    );
    assert.equal(slides.length, 2);
    assert.equal(slides[0].name, 'root.jpg');
    assert.equal(slides[0].category, '');
    assert.equal(slides[1].name, 'lake.webp');
    assert.equal(slides[1].category, 'scenery');
  });
});

describe('createHostedSlideshowStore', () => {
  it('caches slides, filters by category, and rotates only in slideshow playback after intervalSec', async () => {
    let fetchCount = 0;
    const mockFetch = async () => {
      fetchCount += 1;
      return {
        ok: true,
        async json() {
          return {
            images: [
              { name: 'a.jpg', path: 'anime/a.jpg', category: 'anime' },
              { name: 'b.jpg', path: 'anime/b.jpg', category: 'anime' },
              { name: 'c.jpg', path: 'minimal/c.jpg', category: 'minimal' },
            ],
          };
        },
      };
    };

    const store = createHostedSlideshowStore({
      storage: createMemoryStorage(),
      fetchImpl: mockFetch,
    });
    await store.load();

    const source = { repo: 'boreyleang/link-dashboard', branch: 'main', path: 'wallpapers' };
    const allSlides = await store.ensureSlides(source);
    assert.equal(allSlides.length, 3);
    assert.equal(fetchCount, 1);

    // Subsequent call within TTL uses cache.
    await store.ensureSlides(source);
    assert.equal(fetchCount, 1);

    // Force refresh hits fetch again.
    await store.ensureSlides(source, { force: true });
    assert.equal(fetchCount, 2);

    assert.deepEqual(store.getCategories(), ['anime', 'minimal']);
    const animeOnly = await store.setCategory('anime');
    assert.equal(animeOnly.length, 2);
    assert.equal(store.getCurrentSlide('anime')?.name, 'a.jpg');

    const advanced = await store.advance('anime');
    assert.equal(advanced?.name, 'b.jpg');

    const now = Date.now();
    assert.equal(store.shouldRotateOnLoad('fixed', 10, now + HOSTED_CACHE_TTL_MS), false);
    assert.equal(store.shouldRotateOnLoad('slideshow', 15, now + 5000), false);
    assert.equal(store.shouldRotateOnLoad('slideshow', 15, now + 20000), true);
  });

  it('supports nested series directories like anime/one_piece and anime/naruto across git tree and store filters', async () => {
    assert.equal(categoryFromRelativePath('anime/one_piece/01.jpg'), 'anime/one_piece');
    assert.equal(categoryFromRelativePath('wallpapers/anime/naruto/02.png', 'wallpapers'), 'anime/naruto');
    assert.equal(formatHostedSegmentLabel('one_piece'), 'One Piece');
    assert.equal(getHostedSlideLabel({ category: 'anime/one_piece', name: '01.jpg' }), 'One Piece');
    assert.equal(matchesHostedCategory('anime/one_piece', 'anime'), true);
    assert.equal(matchesHostedCategory('anime/one_piece', 'anime/one_piece'), true);
    assert.equal(matchesHostedCategory('anime/one_piece', 'anime/naruto'), false);

    const mockTreeFetch = async (url) => {
      if (url.includes('index.json')) {
        return { ok: false, status: 404, async json() { return {}; } };
      }
      if (url.includes('/git/trees/main?recursive=1')) {
        return {
          ok: true,
          async json() {
            return {
              truncated: false,
              tree: [
                { type: 'blob', path: 'wallpapers/anime/one_piece/luffy.jpg' },
                { type: 'blob', path: 'wallpapers/anime/one_piece/zoro.png' },
                { type: 'blob', path: 'wallpapers/anime/naruto/kakashi.webp' },
                { type: 'blob', path: 'wallpapers/minimal/dark.png' },
                { type: 'blob', path: 'wallpapers/README.md' },
              ],
            };
          },
        };
      }
      return { ok: false, status: 404, async json() { return {}; } };
    };

    const store = createHostedSlideshowStore({
      storage: createMemoryStorage(),
      fetchImpl: mockTreeFetch,
    });
    await store.load();

    const source = { repo: 'boreyleang/link-dashboard', branch: 'main', path: 'wallpapers' };
    const slides = await store.ensureSlides(source);
    assert.equal(slides.length, 4);

    assert.deepEqual(store.getCategories(), [
      'anime',
      'anime/naruto',
      'anime/one_piece',
      'minimal',
    ]);

    assert.equal(store.getVisibleSlides('anime').length, 3);
    assert.equal(store.getVisibleSlides('anime/one_piece').length, 2);
    assert.equal(store.getVisibleSlides('anime/naruto').length, 1);

    const options = store.getCategoryOptions();
    assert.deepEqual(
      options.map((o) => o.displayLabel),
      [
        'Anime (all) · 3',
        '  └ Naruto · 1',
        '  └ One Piece · 2',
        'Minimal · 1',
      ],
    );
  });

  it('splits flat [anime_name]__[image_name] files inside wallpapers/anime/ by double underscore', async () => {
    const parsed = parseHostedImageFilename('one_piece__luffy_standing_on_sunny.jpg');
    assert.equal(parsed.seriesSlug, 'one_piece');
    assert.equal(parsed.photoSlug, 'luffy_standing_on_sunny');
    assert.equal(parsed.title, 'Luffy Standing On Sunny');

    assert.equal(
      categoryFromRelativePath('anime/one_piece__luffy_standing_on_sunny.jpg'),
      'anime/one_piece',
    );
    assert.equal(
      categoryFromRelativePath('wallpapers/anime/naruto__hokage_rock.jpg', 'wallpapers'),
      'anime/naruto',
    );

    const mockFlatFetch = async (url) => {
      if (url.includes('index.json')) {
        return {
          ok: true,
          async json() {
            return {
              images: [
                'anime/one_piece__luffy_standing_on_sunny.jpg',
                'anime/one_piece__zoro_wano_sakura.png',
                'anime/naruto__hokage_rock_sunset.jpg',
                'nature/mount_fuji.jpg',
              ],
            };
          },
        };
      }
      return { ok: false, status: 404, async json() { return {}; } };
    };

    const store = createHostedSlideshowStore({
      storage: createMemoryStorage(),
      fetchImpl: mockFlatFetch,
    });
    await store.load();

    const source = { repo: 'boreyleang/link-dashboard', branch: 'main', path: 'wallpapers' };
    const slides = await store.ensureSlides(source);
    assert.equal(slides.length, 4);
    assert.equal(slides[0].category, 'anime/one_piece');
    assert.equal(slides[0].title, 'Luffy Standing On Sunny');
    assert.equal(slides[2].category, 'anime/naruto');
    assert.equal(slides[3].category, 'nature');
    assert.equal(slides[3].title, 'Mount Fuji');

    assert.equal(store.getVisibleSlides('anime').length, 3);
    assert.equal(store.getVisibleSlides('anime/one_piece').length, 2);
    assert.equal(store.getVisibleSlides('anime/naruto').length, 1);

    assert.deepEqual(
      store.getCategoryOptions().map((o) => o.displayLabel),
      [
        'Anime (all) · 3',
        '  └ Naruto · 1',
        '  └ One Piece · 2',
        'Nature · 1',
      ],
    );
  });

  it('supports randomStart and random non-repeating advance when cycling All anime', async () => {
    const mockFetch = async () => ({
      ok: true,
      async json() {
        return {
          images: [
            'one_piece__01.jpg',
            'naruto__02.jpg',
            'bleach__03.jpg',
            'frieren__04.jpg',
          ],
        };
      },
    });

    const store = createHostedSlideshowStore({
      storage: createMemoryStorage(),
      fetchImpl: mockFetch,
    });
    await store.load();

    // rng = 0.5 of 4 -> index 2 ('bleach__03.jpg')
    await store.ensureSlides({}, { category: 'all', randomStart: true, rng: () => 0.5 });
    const first = store.getCurrentSlide('all');
    assert.equal(first?.name, 'bleach__03.jpg');

    // random advance with rng = 0 picks offset = 1 -> skips current and lands on index 3
    const next = await store.advance('all', { random: true, rng: () => 0 });
    assert.equal(next?.name, 'frieren__04.jpg');
    assert.notEqual(next?.name, first?.name);
  });
});
