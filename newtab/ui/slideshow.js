/**
 * Slideshow & dynamic background wallpaper UI controller.
 * Supports both Top Anime wallpapers ('anime') and user-hosted GitHub/JSON
 * wallpapers ('hosted') via a unified store adapter.
 */
import {
  TOP_ANIME_DEFAULTS,
  animeSlideshowStore,
  fetchTopAnimeList,
  normalizeSlideshowSeconds,
} from '../../lib/anime-wallpapers.js';
import {
  DEFAULT_HOSTED_REPO,
  DEFAULT_HOSTED_BRANCH,
  DEFAULT_HOSTED_PATH,
  parseHostedSource,
  getHostedSlideLabel,
  hostedSlideshowStore,
} from '../../lib/hosted-wallpapers.js';

export function resolveBackgroundMode(settings) {
  const mode = settings?.backgroundMode;
  if (mode === 'none' || mode === 'url' || mode === 'upload' || mode === 'anime' || mode === 'hosted') {
    return mode;
  }
  const bgImage = String(settings?.backgroundImage || '').trim();
  if (!bgImage) return 'none';
  if (bgImage.startsWith('data:')) return 'upload';
  return 'url';
}

function getHostedSourceFromSettings(settings) {
  return {
    repo: String(settings?.backgroundHostedRepo || DEFAULT_HOSTED_REPO).trim() || DEFAULT_HOSTED_REPO,
    branch: String(settings?.backgroundHostedBranch || DEFAULT_HOSTED_BRANCH).trim() || DEFAULT_HOSTED_BRANCH,
    path: String(settings?.backgroundHostedPath || DEFAULT_HOSTED_PATH).trim() || DEFAULT_HOSTED_PATH,
  };
}

export function createSlideshowModel(ctx) {
  const { els, state } = ctx;
  let timer = null;
  let applyGeneration = 0;
  let topAnimeTitles = [...TOP_ANIME_DEFAULTS];

  function clearTimer() {
    if (timer) {
      clearInterval(timer);
      timer = null;
    }
  }

  function buildAdapter(mode, settings) {
    if (mode === 'hosted') {
      const source = getHostedSourceFromSettings(settings);
      const parsed = parseHostedSource(source);
      const category = String(settings?.backgroundHostedCategory || 'all').trim() || 'all';
      const playback = settings?.backgroundHostedPlayback === 'fixed' ? 'fixed' : 'slideshow';
      const intervalSec = normalizeSlideshowSeconds(settings?.backgroundHostedIntervalSec);

      return {
        mode: 'hosted',
        playback,
        intervalSec,
        getVisibleSlides: () => hostedSlideshowStore.getVisibleSlides(category),
        getCurrentSlide: () => hostedSlideshowStore.getCurrentSlide(category),
        getNextSlide: () => hostedSlideshowStore.getNextSlide(category),
        advance: () => hostedSlideshowStore.advance(category),
        hasMatchingCache: () => {
          const data = hostedSlideshowStore.getData();
          return (
            Boolean(parsed?.key) &&
            data.sourceKey === parsed.key &&
            hostedSlideshowStore.getVisibleSlides(category).length > 0
          );
        },
        shouldRotateOnLoad: () => hostedSlideshowStore.shouldRotateOnLoad(playback, intervalSec),
        ensureSlides: () => hostedSlideshowStore.ensureSlides(source, { category }),
        isStillCurrent: (currentSettings) => {
          if (resolveBackgroundMode(currentSettings) !== 'hosted') return false;
          const activeParsed = parseHostedSource(getHostedSourceFromSettings(currentSettings));
          const activeCategory = String(currentSettings?.backgroundHostedCategory || 'all').trim() || 'all';
          return activeParsed?.key === parsed?.key && activeCategory === category;
        },
        formatPill: (slide) => {
          const total = hostedSlideshowStore.getVisibleSlides(category).length;
          const visible = hostedSlideshowStore.getVisibleSlides(category);
          const foundIdx = visible.findIndex((item) => item.url === slide?.url);
          const idx = foundIdx >= 0
            ? foundIdx
            : ((hostedSlideshowStore.getData().index % Math.max(1, total)) + Math.max(1, total)) % Math.max(1, total);
          const label = getHostedSlideLabel(slide);
          const detail = slide.title || slide.name || label;
          const title = slide.category ? `${label} — ${detail}` : detail;
          return { icon: '🖼️', label, idx, total, title };
        },
      };
    }

    const anime = String(settings?.backgroundAnime || 'random').trim() || 'random';
    const playback = settings?.backgroundAnimePlayback === 'fixed' ? 'fixed' : 'slideshow';
    const intervalSec = normalizeSlideshowSeconds(settings?.backgroundAnimeIntervalSec);

    return {
      mode: 'anime',
      playback,
      intervalSec,
      getVisibleSlides: () => animeSlideshowStore.getData().slides,
      getCurrentSlide: () => animeSlideshowStore.getCurrentSlide(),
      getNextSlide: () => animeSlideshowStore.getNextSlide(),
      advance: () => animeSlideshowStore.advance(),
      hasMatchingCache: () => {
        const data = animeSlideshowStore.getData();
        return data.anime.toLowerCase() === anime.toLowerCase() && data.slides.length > 0;
      },
      shouldRotateOnLoad: () => animeSlideshowStore.shouldRotateOnLoad(playback, intervalSec),
      ensureSlides: () => animeSlideshowStore.ensureSlidesForAnime(anime),
      isStillCurrent: (currentSettings) => {
        if (resolveBackgroundMode(currentSettings) !== 'anime') return false;
        const activeAnime = String(currentSettings?.backgroundAnime || 'random').trim() || 'random';
        return activeAnime.toLowerCase() === anime.toLowerCase();
      },
      formatPill: (slide) => {
        const data = animeSlideshowStore.getData();
        const total = data.slides.length;
        const idx = total ? ((data.index % total) + total) % total : 0;
        const label = settings?.backgroundAnime === 'random' || !settings?.backgroundAnime
          ? (slide.anime || 'Top Anime')
          : settings.backgroundAnime;
        const title = slide.resolution ? `${label} (${slide.resolution})` : label;
        return { icon: '🌸', label, idx, total, title };
      },
    };
  }

  function preloadSlide(slide) {
    if (!slide?.url) return;
    const img = new Image();
    img.referrerPolicy = 'no-referrer';
    img.src = slide.url;
  }

  function isSlideImageAcceptable(img, slide, mode) {
    if (!img || !img.naturalWidth || !img.naturalHeight) return false;
    if (mode === 'hosted') {
      return true;
    }
    if (slide?.source === 'anilist') {
      return img.naturalWidth >= 900;
    }
    return img.naturalWidth >= 1280 && img.naturalHeight >= 720 && img.naturalWidth > img.naturalHeight;
  }

  function loadVerifiedImage(slide, mode) {
    return new Promise((resolve) => {
      if (!slide?.url) {
        resolve(false);
        return;
      }
      const img = new Image();
      img.referrerPolicy = 'no-referrer';
      img.onload = () => resolve(isSlideImageAcceptable(img, slide, mode));
      img.onerror = () => resolve(false);
      img.src = slide.url;
    });
  }

  function updatePill(slide, adapter) {
    if (!els.slideshowPill) return;
    const info = slide ? adapter.formatPill(slide) : null;
    if (!slide || !info || !info.total) {
      els.slideshowPill.hidden = true;
      return;
    }
    els.slideshowPill.hidden = false;
    els.slideshowPillCity.textContent = `${info.icon} ${info.label}`;
    els.slideshowPillCount.textContent = adapter.playback === 'fixed'
      ? `${info.idx + 1}/${info.total} · Fixed`
      : `${info.idx + 1}/${info.total} · ${adapter.intervalSec}s`;
    els.slideshowPill.title = info.title;
  }

  async function applySlideToDom(slide, adapter, attemptsLeft = 3) {
    if (!slide?.url) return;
    const gen = ++applyGeneration;
    const ok = await loadVerifiedImage(slide, adapter.mode);
    if (gen !== applyGeneration) return;

    if (!ok && attemptsLeft > 0 && adapter.getVisibleSlides().length > 1) {
      const fallbackSlide = await adapter.advance();
      if (gen !== applyGeneration || !fallbackSlide) return;
      return applySlideToDom(fallbackSlide, adapter, attemptsLeft - 1);
    }

    document.documentElement.style.setProperty(
      '--bg-image',
      `url(${JSON.stringify(slide.url)})`,
    );
    document.documentElement.dataset.hasBgPhoto = 'true';
    updatePill(slide, adapter);
    preloadSlide(adapter.getNextSlide());
  }

  function stop() {
    clearTimer();
    if (els.slideshowPill) els.slideshowPill.hidden = true;
  }

  async function start(settings = state.getSettings()) {
    clearTimer();
    const mode = resolveBackgroundMode(settings);
    if (mode !== 'anime' && mode !== 'hosted') {
      if (els.slideshowPill) els.slideshowPill.hidden = true;
      return;
    }

    const adapter = buildAdapter(mode, settings);

    if (adapter.hasMatchingCache()) {
      if (adapter.shouldRotateOnLoad()) {
        await adapter.advance();
      }
      applySlideToDom(adapter.getCurrentSlide(), adapter);
    }

    // Refresh in background if source changed, cache empty, or TTL expired.
    adapter.ensureSlides().then(() => {
      const currentSettings = state.getSettings();
      const freshAdapter = buildAdapter(mode, currentSettings);
      if (!adapter.isStillCurrent(currentSettings)) return;
      const currentSlide = freshAdapter.getCurrentSlide();
      if (!currentSlide) return;
      applySlideToDom(currentSlide, freshAdapter);
    }).catch((err) => {
      console.warn(`Could not load ${mode} wallpapers:`, err);
    });

    if (adapter.playback === 'slideshow') {
      timer = setInterval(async () => {
        const currentSettings = state.getSettings();
        const activeMode = resolveBackgroundMode(currentSettings);
        if (activeMode !== mode) {
          stop();
          return;
        }
        const liveAdapter = buildAdapter(activeMode, currentSettings);
        if (liveAdapter.playback === 'fixed') {
          clearTimer();
          return;
        }
        const slide = await liveAdapter.advance();
        if (slide) applySlideToDom(slide, liveAdapter);
      }, adapter.intervalSec * 1000);
    }
  }

  async function nextSlide() {
    const settings = state.getSettings();
    const mode = resolveBackgroundMode(settings);
    if (mode !== 'anime' && mode !== 'hosted') return null;
    const adapter = buildAdapter(mode, settings);
    const slide = await adapter.advance();
    if (slide) {
      applySlideToDom(slide, adapter);
    }
    return slide;
  }

  async function advanceSlide(modeOverride, categoryOverride) {
    const mode = modeOverride || resolveBackgroundMode(state.getSettings());
    if (mode === 'hosted') {
      const category = categoryOverride || state.getSettings().backgroundHostedCategory || 'all';
      return hostedSlideshowStore.advance(category);
    }
    return animeSlideshowStore.advance();
  }

  async function loadTopAnimeTitles() {
    const { titles } = await fetchTopAnimeList();
    if (titles?.length) topAnimeTitles = titles;
    return topAnimeTitles;
  }

  async function loadAnimeSlides(anime = 'random', { force = false } = {}) {
    const slides = await animeSlideshowStore.ensureSlidesForAnime(anime, { force });
    return {
      slides,
      current: animeSlideshowStore.getCurrentSlide(),
    };
  }

  async function loadHostedSlides(source, { force = false, category = 'all' } = {}) {
    const slides = await hostedSlideshowStore.ensureSlides(source, { force, category });
    return {
      slides,
      current: hostedSlideshowStore.getCurrentSlide(category),
      categories: hostedSlideshowStore.getCategoryOptions(),
    };
  }

  async function setHostedCategory(category = 'all') {
    const slides = await hostedSlideshowStore.setCategory(category);
    return {
      slides,
      current: hostedSlideshowStore.getCurrentSlide(category),
    };
  }

  function getCurrentSlide(modeOverride, categoryOverride) {
    const settings = state.getSettings();
    const mode = modeOverride || resolveBackgroundMode(settings);
    if (mode === 'hosted') {
      return hostedSlideshowStore.getCurrentSlide(categoryOverride || settings.backgroundHostedCategory || 'all');
    }
    return animeSlideshowStore.getCurrentSlide();
  }

  function getSlideCount(modeOverride, categoryOverride) {
    const settings = state.getSettings();
    const mode = modeOverride || resolveBackgroundMode(settings);
    if (mode === 'hosted') {
      return hostedSlideshowStore.getVisibleSlides(categoryOverride || settings.backgroundHostedCategory || 'all').length;
    }
    return animeSlideshowStore.getData().slides.length;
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
    advanceSlide,
    loadTopAnimeTitles,
    getTopAnimeTitles: () => topAnimeTitles,
    loadAnimeSlides,
    loadHostedSlides,
    setHostedCategory,
    getHostedCategories: () => hostedSlideshowStore.getCategoryOptions(),
    getCurrentSlide,
    getSlideCount,
  };
}
