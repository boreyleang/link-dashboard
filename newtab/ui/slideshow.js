/**
 * City background slideshow UI controller.
 * Manages location detection (Geolocation + reverse geocode), Openverse slide
 * fetching, automatic rotation timer, preloading, and the dashboard slideshow pill.
 */
import {
  SLIDESHOW_INTERVALS,
  slideshowStore,
  requestBrowserCoordinates,
  reverseGeocodeCity,
} from '../../lib/slideshow.js';
import { formatImageAttribution } from '../../lib/images.js';

export function resolveBackgroundMode(settings) {
  const mode = settings?.backgroundMode;
  if (mode === 'none' || mode === 'url' || mode === 'upload' || mode === 'city') {
    return mode;
  }
  const bgImage = String(settings?.backgroundImage || '').trim();
  if (!bgImage) return 'none';
  if (bgImage.startsWith('data:')) return 'upload';
  return 'url';
}

export function createSlideshowModel(ctx) {
  const { els, state, toast } = ctx;
  let timer = null;

  function clearTimer() {
    if (timer) {
      clearInterval(timer);
      timer = null;
    }
  }

  function preloadSlide(slide) {
    if (!slide?.url) return;
    const img = new Image();
    img.referrerPolicy = 'no-referrer';
    img.src = slide.url;
  }

  function applySlideToDom(slide, city) {
    if (slide?.url) {
      document.documentElement.style.setProperty(
        '--bg-image',
        `url(${JSON.stringify(slide.url)})`,
      );
      document.documentElement.dataset.hasBgPhoto = 'true';
    }
    updatePill(slide, city);
    preloadSlide(slideshowStore.getNextSlide());
  }

  function updatePill(slide, city) {
    if (!els.slideshowPill) return;
    const data = slideshowStore.getData();
    const total = data.slides.length;
    if (!slide || !total) {
      els.slideshowPill.hidden = true;
      return;
    }
    const idx = ((data.index % total) + total) % total;
    els.slideshowPill.hidden = false;
    els.slideshowPillCity.textContent = `📍 ${city || data.city}`;
    els.slideshowPillCount.textContent = `${idx + 1}/${total}`;
    els.slideshowPill.title = formatImageAttribution(slide);
  }

  function stop() {
    clearTimer();
    if (els.slideshowPill) els.slideshowPill.hidden = true;
  }

  async function start(settings = state.getSettings()) {
    clearTimer();
    if (resolveBackgroundMode(settings) !== 'city') {
      if (els.slideshowPill) els.slideshowPill.hidden = true;
      return;
    }

    const city = String(settings.backgroundCity || '').trim();
    if (!city) {
      if (els.slideshowPill) els.slideshowPill.hidden = true;
      return;
    }

    const data = slideshowStore.getData();
    const intervalKey = settings.backgroundSlideshowInterval || '5m';
    const sameCity = data.city.toLowerCase() === city.toLowerCase();

    if (sameCity && data.slides.length > 0) {
      if (slideshowStore.shouldRotateOnLoad(intervalKey)) {
        await slideshowStore.advance();
      }
      applySlideToDom(slideshowStore.getCurrentSlide(), city);
    }

    // Refresh in background if city changed, cache empty, or 24h TTL expired.
    slideshowStore.ensureSlidesForCity(city).then((slides) => {
      const currentSettings = state.getSettings();
      if (resolveBackgroundMode(currentSettings) !== 'city') return;
      if (String(currentSettings.backgroundCity || '').trim().toLowerCase() !== city.toLowerCase()) return;
      if (!slides.length) return;
      applySlideToDom(slideshowStore.getCurrentSlide(), city);
    }).catch((err) => {
      console.warn('Could not load city slideshow images:', err);
    });

    const intervalMs = SLIDESHOW_INTERVALS[intervalKey];
    if (intervalMs > 0) {
      timer = setInterval(async () => {
        const currentSettings = state.getSettings();
        if (resolveBackgroundMode(currentSettings) !== 'city') {
          stop();
          return;
        }
        const slide = await slideshowStore.advance();
        if (slide) applySlideToDom(slide, currentSettings.backgroundCity);
      }, intervalMs);
    }
  }

  async function nextSlide() {
    const settings = state.getSettings();
    if (resolveBackgroundMode(settings) !== 'city') return null;
    const slide = await slideshowStore.advance();
    if (slide) {
      applySlideToDom(slide, settings.backgroundCity);
    }
    return slide;
  }

  async function detectCity() {
    const coords = await requestBrowserCoordinates();
    return reverseGeocodeCity(coords.latitude, coords.longitude);
  }

  async function loadCitySlides(city, { force = false } = {}) {
    const slides = await slideshowStore.ensureSlidesForCity(city, { force });
    return {
      slides,
      current: slideshowStore.getCurrentSlide(),
    };
  }

  function init() {
    els.btnSlideshowPillNext?.addEventListener('click', () => {
      nextSlide();
    });
  }

  return {
    init,
    start,
    stop,
    nextSlide,
    advanceSlide: () => slideshowStore.advance(),
    detectCity,
    loadCitySlides,
    getCurrentSlide: () => slideshowStore.getCurrentSlide(),
    getSlideCount: () => slideshowStore.getData().slides.length,
  };
}
