/**
 * Anime background wallpaper & slideshow UI controller backed by the user's
 * configured GitHub wallpapers repository (`wallpapers/`) or JSON feed.
 */
import {
  DEFAULT_HOSTED_REPO,
  DEFAULT_HOSTED_BRANCH,
  DEFAULT_HOSTED_PATH,
  normalizeSlideshowSeconds,
  parseHostedSource,
  getHostedSlideLabel,
  hostedSlideshowStore,
} from '../../lib/hosted-wallpapers.js';

export function resolveBackgroundMode(settings) {
  const mode = settings?.backgroundMode;
  if (mode === 'none' || mode === 'url' || mode === 'upload') {
    return mode;
  }
  if (mode === 'anime' || mode === 'hosted') {
    return 'anime';
  }
  const bgImage = String(settings?.backgroundImage || '').trim();
  if (!bgImage) return 'none';
  if (bgImage.startsWith('data:')) return 'upload';
  return 'url';
}

const DEFAULT_SOURCE = {
  repo: DEFAULT_HOSTED_REPO,
  branch: DEFAULT_HOSTED_BRANCH,
  path: DEFAULT_HOSTED_PATH,
};

function getHostedSourceFromSettings() {
  return DEFAULT_SOURCE;
}

function getHostedOptions(settings) {
  const playback = (settings?.backgroundHostedPlayback || settings?.backgroundAnimePlayback) === 'fixed'
    ? 'fixed'
    : 'slideshow';
  const intervalSec = normalizeSlideshowSeconds(
    settings?.backgroundHostedIntervalSec ?? settings?.backgroundAnimeIntervalSec,
  );
  const category = String(settings?.backgroundHostedCategory || 'all').trim() || 'all';
  return { playback, intervalSec, category };
}

function isRandomCategory(category) {
  return String(category || 'all').trim().toLowerCase() === 'all';
}

export function createSlideshowModel(ctx) {
  const { els, state } = ctx;
  let timer = null;
  let applyGeneration = 0;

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

  function loadVerifiedImage(slide) {
    return new Promise((resolve) => {
      if (!slide?.url) {
        resolve(false);
        return;
      }
      const img = new Image();
      img.referrerPolicy = 'no-referrer';
      img.onload = () => resolve(Boolean(img.naturalWidth && img.naturalHeight));
      img.onerror = () => resolve(false);
      img.src = slide.url;
    });
  }

  function updatePill(slide, settings = state.getSettings()) {
    if (!els.slideshowPill) return;
    const { playback, intervalSec, category } = getHostedOptions(settings);
    const visible = hostedSlideshowStore.getVisibleSlides(category);
    const total = visible.length;
    if (!slide || !total) {
      els.slideshowPill.hidden = true;
      return;
    }
    const foundIdx = visible.findIndex((item) => item.url === slide.url);
    const idx = foundIdx >= 0
      ? foundIdx
      : ((hostedSlideshowStore.getData().index % total) + total) % total;
    const label = getHostedSlideLabel(slide);
    const detail = slide.title || slide.name || label;

    els.slideshowPill.hidden = false;
    els.slideshowPillCity.textContent = `🌸 ${label}`;
    els.slideshowPillCount.textContent = playback === 'fixed'
      ? `${idx + 1}/${total} · Fixed`
      : `${idx + 1}/${total} · ${intervalSec}s`;
    els.slideshowPill.title = slide.category ? `${label} — ${detail}` : detail;
    updatePauseButton(playback);
  }

  function updatePauseButton(playback = getHostedOptions(state.getSettings()).playback) {
    const btn = els.btnSlideshowPillPause;
    if (!btn) return;
    const paused = playback === 'fixed';
    btn.textContent = paused ? '▶' : '⏸';
    btn.title = paused ? 'Resume slideshow' : 'Pause slideshow (keep this wallpaper)';
    btn.setAttribute('aria-label', paused ? 'Resume slideshow' : 'Pause slideshow');
    btn.setAttribute('aria-pressed', String(paused));
  }

  async function togglePause() {
    const settings = state.getSettings();
    if (resolveBackgroundMode(settings) !== 'anime') return;
    const paused = getHostedOptions(settings).playback === 'fixed';
    state.patchSettings({ backgroundHostedPlayback: paused ? 'slideshow' : 'fixed' });
    await state.persist();
    // Restart so the timer matches the new playback; the current slide stays.
    clearTimer();
    const next = state.getSettings();
    const live = getHostedOptions(next);
    updatePill(hostedSlideshowStore.getCurrentSlide(live.category), next);
    if (live.playback === 'slideshow') startTimer(live.intervalSec);
  }

  function setMenuOpen(open) {
    const menu = els.slideshowPillMenu;
    if (!menu) return;
    menu.hidden = !open;
    els.btnSlideshowPillMore?.setAttribute('aria-expanded', String(open));
    if (!open) return;
    const display = state.getSettings().groupDisplay || 'flat';
    for (const item of menu.querySelectorAll('[data-display]')) {
      item.setAttribute('aria-checked', String(item.dataset.display === display));
    }
    menu.querySelector('[aria-checked="true"]')?.focus();
  }

  async function applySlideToDom(slide, settings = state.getSettings(), attemptsLeft = 3) {
    if (!slide?.url) return;
    const gen = ++applyGeneration;
    const ok = await loadVerifiedImage(slide);
    if (gen !== applyGeneration) return;

    const { category } = getHostedOptions(settings);
    const visible = hostedSlideshowStore.getVisibleSlides(category);
    if (!ok && attemptsLeft > 0 && visible.length > 1) {
      const fallbackSlide = await hostedSlideshowStore.advance(category);
      if (gen !== applyGeneration || !fallbackSlide) return;
      return applySlideToDom(fallbackSlide, settings, attemptsLeft - 1);
    }

    document.documentElement.style.setProperty(
      '--bg-image',
      `url(${JSON.stringify(slide.url)})`,
    );
    document.documentElement.dataset.hasBgPhoto = 'true';
    updatePill(slide, settings);
    preloadSlide(hostedSlideshowStore.getNextSlide(category));
  }

  function stop() {
    clearTimer();
    if (els.slideshowPill) els.slideshowPill.hidden = true;
  }

  async function start(settings = state.getSettings()) {
    clearTimer();
    if (resolveBackgroundMode(settings) !== 'anime') {
      if (els.slideshowPill) els.slideshowPill.hidden = true;
      return;
    }

    const source = getHostedSourceFromSettings(settings);
    const parsed = parseHostedSource(source);
    const { playback, intervalSec, category } = getHostedOptions(settings);
    const data = hostedSlideshowStore.getData();
    const sameSource = Boolean(parsed?.key) && data.sourceKey === parsed.key;
    const visible = hostedSlideshowStore.getVisibleSlides(category);

    if (sameSource && visible.length > 0) {
      if (hostedSlideshowStore.shouldRotateOnLoad(playback, intervalSec)) {
        await hostedSlideshowStore.advance(category, { random: isRandomCategory(category) });
      }
      applySlideToDom(hostedSlideshowStore.getCurrentSlide(category), settings);
    }

    // Refresh in background if source changed, cache empty, or 30m TTL expired.
    hostedSlideshowStore.ensureSlides(source, {
      category,
      randomStart: !sameSource && isRandomCategory(category),
    }).then((slides) => {
      const currentSettings = state.getSettings();
      if (resolveBackgroundMode(currentSettings) !== 'anime') return;
      const activeParsed = parseHostedSource(getHostedSourceFromSettings(currentSettings));
      if (activeParsed?.key !== parsed?.key) return;
      if (!slides.length) return;
      const activeCat = getHostedOptions(currentSettings).category;
      applySlideToDom(hostedSlideshowStore.getCurrentSlide(activeCat), currentSettings);
    }).catch((err) => {
      console.warn('Could not load anime wallpapers:', err);
    });

    if (playback === 'slideshow') startTimer(intervalSec);
  }

  function startTimer(intervalSec) {
    clearTimer();
    timer = setInterval(async () => {
      const currentSettings = state.getSettings();
      if (resolveBackgroundMode(currentSettings) !== 'anime') {
        stop();
        return;
      }
      const live = getHostedOptions(currentSettings);
      if (live.playback === 'fixed') {
        clearTimer();
        return;
      }
      const slide = await hostedSlideshowStore.advance(live.category, {
        random: isRandomCategory(live.category),
      });
      if (slide) applySlideToDom(slide, currentSettings);
    }, intervalSec * 1000);
  }

  async function nextSlide() {
    const settings = state.getSettings();
    if (resolveBackgroundMode(settings) !== 'anime') return null;
    const { category } = getHostedOptions(settings);
    const slide = await hostedSlideshowStore.advance(category, {
      random: isRandomCategory(category),
    });
    if (slide) {
      applySlideToDom(slide, settings);
    }
    return slide;
  }

  async function advanceSlide(categoryOverride) {
    const category = categoryOverride || getHostedOptions(state.getSettings()).category;
    return hostedSlideshowStore.advance(category, {
      random: isRandomCategory(category),
    });
  }

  async function loadHostedSlides({ force = false, category = 'all' } = {}) {
    const slides = await hostedSlideshowStore.ensureSlides(DEFAULT_SOURCE, {
      force,
      category,
      randomStart: isRandomCategory(category),
    });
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

  function getCurrentSlide(categoryOverride) {
    const category = categoryOverride || getHostedOptions(state.getSettings()).category;
    return hostedSlideshowStore.getCurrentSlide(category);
  }

  function getSlideCount(categoryOverride) {
    const category = categoryOverride || getHostedOptions(state.getSettings()).category;
    return hostedSlideshowStore.getVisibleSlides(category).length;
  }

  function init() {
    els.btnSlideshowPillNext?.addEventListener('click', () => {
      nextSlide();
    });
    els.btnSlideshowPillPause?.addEventListener('click', () => {
      togglePause();
    });
    els.btnSlideshowPillMore?.addEventListener('click', (event) => {
      event.stopPropagation();
      setMenuOpen(els.slideshowPillMenu?.hidden ?? false);
    });
    els.slideshowPillMenu?.addEventListener('click', async (event) => {
      const item = event.target.closest('[data-display]');
      if (!item) return;
      setMenuOpen(false);
      await ctx.groups?.setDisplay(item.dataset.display);
    });
    document.addEventListener('click', (event) => {
      if (els.slideshowPillMenu?.hidden) return;
      if (els.slideshowPill?.contains(event.target)) return;
      setMenuOpen(false);
    });
    document.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape' || els.slideshowPillMenu?.hidden) return;
      setMenuOpen(false);
      els.btnSlideshowPillMore?.focus();
    });
  }

  return {
    init,
    start,
    stop,
    nextSlide,
    togglePause,
    advanceSlide,
    loadHostedSlides,
    setHostedCategory,
    getHostedCategories: () => hostedSlideshowStore.getCategoryOptions(),
    getCurrentSlide,
    getSlideCount,
  };
}
