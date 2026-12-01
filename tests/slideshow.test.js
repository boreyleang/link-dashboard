import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  cityFromTimeZone,
  reverseGeocodeCity,
  requestBrowserCoordinates,
  fetchCitySlides,
  createSlideshowStore,
  SLIDESHOW_CACHE_TTL_MS,
} from '../lib/slideshow.js';

describe('cityFromTimeZone', () => {
  it('extracts readable city names from IANA timezones', () => {
    assert.equal(cityFromTimeZone('Asia/Phnom_Penh'), 'Phnom Penh');
    assert.equal(cityFromTimeZone('America/New_York'), 'New York');
    assert.equal(cityFromTimeZone('Asia/Tokyo'), 'Tokyo');
    assert.equal(cityFromTimeZone('UTC'), '');
  });
});

describe('reverseGeocodeCity', () => {
  it('parses city and country from BigDataCloud response', async () => {
    const mockFetch = async (url) => {
      assert.match(url, /latitude=11\.55/);
      assert.match(url, /longitude=104\.92/);
      return {
        ok: true,
        async json() {
          return {
            city: 'Phnom Penh',
            countryName: 'Cambodia',
          };
        },
      };
    };

    const result = await reverseGeocodeCity(11.55, 104.92, mockFetch);
    assert.deepEqual(result, {
      city: 'Phnom Penh',
      country: 'Cambodia',
      label: 'Phnom Penh, Cambodia',
    });
  });

  it('throws on failed geocode response', async () => {
    const mockFetch = async () => ({ ok: false, status: 503 });
    await assert.rejects(() => reverseGeocodeCity(0, 0, mockFetch), /503/);
  });
});

describe('requestBrowserCoordinates', () => {
  it('resolves coordinates when geolocation permission is granted', async () => {
    const mockGeo = {
      getCurrentPosition(success) {
        success({ coords: { latitude: 35.6762, longitude: 139.6503 } });
      },
    };
    const coords = await requestBrowserCoordinates(mockGeo);
    assert.deepEqual(coords, { latitude: 35.6762, longitude: 139.6503 });
  });

  it('rejects clearly when user denies location permission', async () => {
    const mockGeo = {
      getCurrentPosition(_success, error) {
        error({ code: 1, message: 'User denied Geolocation' });
      },
    };
    await assert.rejects(() => requestBrowserCoordinates(mockGeo), /denied/i);
  });
});

describe('fetchCitySlides', () => {
  it('falls back to broader city search and dedupes URLs when skyline returns few images', async () => {
    const calls = [];
    const searchFn = async (query) => {
      calls.push(query);
      if (query.includes('skyline')) {
        return {
          images: [
            { url: 'https://img.test/1.jpg', title: 'Skyline' },
          ],
        };
      }
      return {
        images: [
          { url: 'https://img.test/1.jpg', title: 'Duplicate' },
          { url: 'https://img.test/2.jpg', title: 'City 2' },
          { url: 'https://img.test/3.jpg', title: 'City 3' },
        ],
      };
    };

    const slides = await fetchCitySlides('Phnom Penh, Cambodia', { searchFn });
    assert.equal(calls[0], 'Phnom Penh skyline');
    assert.equal(slides.length, 3);
    assert.deepEqual(slides.map((s) => s.url), [
      'https://img.test/1.jpg',
      'https://img.test/2.jpg',
      'https://img.test/3.jpg',
    ]);
  });
});

describe('createSlideshowStore', () => {
  it('caches slides per city, advances slides, and honors rotation intervals', async () => {
    let saved = null;
    let fetchCount = 0;
    const store = createSlideshowStore({
      storage: {
        async read() { return saved ? structuredClone(saved) : null; },
        async write(v) { saved = structuredClone(v); },
      },
      fetchSlidesFn: async (city) => {
        fetchCount += 1;
        return [
          { url: `https://img.test/${city}/1.jpg` },
          { url: `https://img.test/${city}/2.jpg` },
        ];
      },
    });

    await store.load();
    await store.ensureSlidesForCity('Tokyo');
    assert.equal(fetchCount, 1);
    assert.equal(store.getCurrentSlide().url, 'https://img.test/Tokyo/1.jpg');

    // Second call for same fresh city uses cache
    await store.ensureSlidesForCity('Tokyo');
    assert.equal(fetchCount, 1);

    // Rotation check
    assert.equal(store.shouldRotateOnLoad('newtab'), true);
    assert.equal(store.shouldRotateOnLoad('5m', store.getData().lastRotatedAt + 1000), false);
    assert.equal(store.shouldRotateOnLoad('5m', store.getData().lastRotatedAt + 5 * 60 * 1000), true);

    await store.advance();
    assert.equal(store.getCurrentSlide().url, 'https://img.test/Tokyo/2.jpg');

    // City change fetches new slides
    await store.ensureSlidesForCity('Paris');
    assert.equal(fetchCount, 2);
    assert.equal(store.getCurrentSlide().url, 'https://img.test/Paris/1.jpg');

    // Expired TTL triggers refresh
    store.getData().fetchedAt -= SLIDESHOW_CACHE_TTL_MS + 1000;
    await store.ensureSlidesForCity('Paris');
    assert.equal(fetchCount, 3);
  });
});
