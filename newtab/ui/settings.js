/**
 * Settings (Customize) modal + applying settings to the DOM, panel visibility,
 * background photo picker, and reset-to-defaults.
 */
import { fileToBackgroundDataUrl } from '../../lib/icons.js';
import { createBackup } from '../../lib/backup.js';
import { syncClient } from '../../lib/sync.js';
import { formatBytes } from '../../lib/image-cache.js';
import {
  TOP_ANIME_DEFAULTS,
  normalizeSlideshowSeconds,
} from '../../lib/anime-wallpapers.js';
import {
  DEFAULT_HOSTED_REPO,
  DEFAULT_HOSTED_BRANCH,
  DEFAULT_HOSTED_PATH,
} from '../../lib/hosted-wallpapers.js';
import { resolveBackgroundMode } from './slideshow.js';
import {
  BG_DARK,
  BG_PRESETS,
  BG_GRADIENTS,
  findGradientPreset,
  resolveBackgroundGradient,
  normalizeHex,
  contrastPaletteForBackground,
} from '../../lib/theme.js';
import { toColorInput, setActiveTab } from '../core/dom.js';

const BG_MODES = new Set(['none', 'url', 'upload', 'anime', 'hosted']);

export function createSettingsModel(ctx) {
  const { els, state, grid, toast, bookmarks } = ctx;

  let bgMode = 'none';
  let selectedBgGradient = 'auto';

  /** Apply background + opposite-contrast text/UI colors for readability. */
  function applyContrastFromBackground(bg, gradientSetting = 'auto', hasPhoto = false) {
    const palette = contrastPaletteForBackground(bg);
    const gradientCss = resolveBackgroundGradient(palette.bg, gradientSetting);
    const root = document.documentElement;
    root.style.setProperty('--bg', palette.bg);
    root.style.setProperty('--bg-gradient', gradientCss);
    root.style.setProperty('--text', palette.text);
    root.style.setProperty('--text-muted', palette.textMuted);

    // Strengthen glass card contrast when sitting over a photo/slideshow.
    if (hasPhoto) {
      root.style.setProperty(
        '--bg-elevated',
        palette.isLight ? 'rgba(255, 255, 255, 0.80)' : 'rgba(12, 16, 32, 0.66)',
      );
      root.style.setProperty(
        '--bg-elevated-hover',
        palette.isLight ? 'rgba(255, 255, 255, 0.94)' : 'rgba(20, 26, 48, 0.82)',
      );
      root.style.setProperty(
        '--border',
        palette.isLight ? 'rgba(15, 23, 42, 0.14)' : 'rgba(255, 255, 255, 0.18)',
      );
    } else {
      root.style.setProperty('--bg-elevated', palette.bgElevated);
      root.style.setProperty('--bg-elevated-hover', palette.bgElevatedHover);
      root.style.setProperty('--border', palette.border);
    }

    root.style.setProperty('--shadow', palette.shadow);
    root.style.colorScheme = palette.colorScheme;
    document.body.style.backgroundColor = palette.bg;

    // Keep data-theme in sync so light-only CSS rules (modals, tiles) match text.
    if (palette.isLight) {
      root.setAttribute('data-theme', 'light');
      if (els.themeIcon) {
        els.themeIcon.textContent = '☀️';
        els.btnTheme.title = 'Switch to dark theme';
      }
    } else {
      root.removeAttribute('data-theme');
      if (els.themeIcon) {
        els.themeIcon.textContent = '🌙';
        els.btnTheme.title = 'Switch to light theme';
      }
    }
    return palette;
  }

  function apply(settings) {
    const bg = normalizeHex(settings.backgroundColor) || BG_DARK;
    const gradientSetting = settings.backgroundGradient || 'auto';
    const activeBgMode = resolveBackgroundMode(settings);
    const isSlideshowMode = activeBgMode === 'anime' || activeBgMode === 'hosted';
    const hasPhoto = isSlideshowMode || Boolean(settings.backgroundImage);
    applyContrastFromBackground(bg, gradientSetting, hasPhoto);
    if (isSlideshowMode) {
      const currentSlide = ctx.slideshow?.getCurrentSlide?.(activeBgMode);
      if (currentSlide?.url) {
        document.documentElement.style.setProperty(
          '--bg-image',
          `url(${JSON.stringify(currentSlide.url)})`,
        );
        document.documentElement.dataset.hasBgPhoto = 'true';
      }
    } else if (settings.backgroundImage) {
      document.documentElement.style.setProperty(
        '--bg-image',
        `url(${JSON.stringify(settings.backgroundImage)})`,
      );
      document.documentElement.dataset.hasBgPhoto = 'true';
    } else {
      document.documentElement.style.removeProperty('--bg-image');
      delete document.documentElement.dataset.hasBgPhoto;
    }
    els.app.dataset.tileSize = settings.tileSize || 'medium';
    els.app.dataset.showLabels = String(settings.showLabels !== false);
    els.app.dataset.groupDisplay = settings.groupDisplay || 'grid';
    els.app.dataset.showBookmarks = String(Boolean(settings.showBookmarks));

    const columns = Number(settings.columns) || 0;
    els.grid.dataset.columns = String(columns);
    if (columns > 0) els.grid.style.setProperty('--columns', String(columns));
    else els.grid.style.removeProperty('--columns');
  }

  function applyPanelVisibility() {
    const settings = state.getSettings();
    const showBookmarks = Boolean(settings.showBookmarks);
    const showNotes = Boolean(settings.showNotes);
    const showRecent = settings.showRecent !== false;
    const showPanel = showBookmarks || showNotes || showRecent;
    els.rightPanel.hidden = !showPanel;
    els.app.dataset.showBookmarks = String(showPanel);
    els.recentBar.hidden = !showRecent;
    els.notesWidget.hidden = !showNotes;
    els.bookmarksWidget.hidden = !showBookmarks;
    const divRN = document.getElementById('panel-divider-rn');
    const divNB = document.getElementById('panel-divider');
    if (divRN) divRN.hidden = !(showRecent && showNotes);
    if (divNB) divNB.hidden = !(showNotes && showBookmarks) && !(showRecent && !showNotes && showBookmarks);
  }

  function getSelectedAnimeSelection() {
    if (!els.settingBgAnime) return 'random';
    if (els.settingBgAnime.value === '__custom__') {
      return els.settingBgAnimeCustom?.value.trim() || 'random';
    }
    return els.settingBgAnime.value || 'random';
  }

  function syncPlaybackIntervalRow(radioName, rowEl) {
    if (!rowEl) return;
    const playback = els.settingsForm.querySelector(`input[name="${radioName}"]:checked`)?.value || 'slideshow';
    rowEl.hidden = playback === 'fixed';
  }

  function setPlaybackRadios(radioName, value) {
    const playback = value === 'fixed' ? 'fixed' : 'slideshow';
    for (const input of els.settingsForm.querySelectorAll(`input[name="${radioName}"]`)) {
      input.checked = input.value === playback;
    }
  }

  function syncAnimeControls() {
    if (els.bgAnimeCustomWrap && els.settingBgAnime) {
      els.bgAnimeCustomWrap.hidden = els.settingBgAnime.value !== '__custom__';
    }
    syncPlaybackIntervalRow('bg-anime-playback', els.bgAnimeIntervalRow);
  }

  function getHostedSourceValues() {
    return {
      repo: els.settingBgHostedRepo?.value.trim() || DEFAULT_HOSTED_REPO,
      branch: els.settingBgHostedBranch?.value.trim() || DEFAULT_HOSTED_BRANCH,
      path: els.settingBgHostedPath?.value.trim() || DEFAULT_HOSTED_PATH,
    };
  }

  function renderHostedCategoryOptions(categories = [], selectedValue = 'all') {
    if (!els.settingBgHostedCategory) return;
    const rawList = Array.isArray(categories) ? categories : [];
    const items = rawList
      .map((entry) => (
        typeof entry === 'string'
          ? { value: entry, displayLabel: entry }
          : { value: entry?.value, displayLabel: entry?.displayLabel || entry?.value }
      ))
      .filter((entry) => entry.value);
    els.settingBgHostedCategory.innerHTML = '';

    const allOpt = document.createElement('option');
    allOpt.value = 'all';
    allOpt.textContent = 'All categories';
    els.settingBgHostedCategory.appendChild(allOpt);

    const validValues = new Set();
    for (const item of items) {
      validValues.add(item.value);
      const opt = document.createElement('option');
      opt.value = item.value;
      opt.textContent = item.displayLabel;
      els.settingBgHostedCategory.appendChild(opt);
    }

    const clean = String(selectedValue || 'all').trim() || 'all';
    els.settingBgHostedCategory.value = clean === 'all' || validValues.has(clean) ? clean : 'all';
  }

  function syncHostedControls() {
    syncPlaybackIntervalRow('bg-hosted-playback', els.bgHostedIntervalRow);
  }

  function renderAnimeSelectOptions(titles, selectedValue = 'random') {
    if (!els.settingBgAnime) return;
    const list = Array.isArray(titles) && titles.length ? titles : TOP_ANIME_DEFAULTS;
    els.settingBgAnime.innerHTML = '';

    const randomOpt = document.createElement('option');
    randomOpt.value = 'random';
    randomOpt.textContent = '🎲 Random (Top Anime)';
    els.settingBgAnime.appendChild(randomOpt);

    for (const title of list) {
      const opt = document.createElement('option');
      opt.value = title;
      opt.textContent = title;
      els.settingBgAnime.appendChild(opt);
    }

    const customOpt = document.createElement('option');
    customOpt.value = '__custom__';
    customOpt.textContent = '🔍 Custom anime title…';
    els.settingBgAnime.appendChild(customOpt);

    const clean = String(selectedValue || 'random').trim() || 'random';
    if (clean.toLowerCase() === 'random') {
      els.settingBgAnime.value = 'random';
    } else if (list.some((t) => t.toLowerCase() === clean.toLowerCase())) {
      const match = list.find((t) => t.toLowerCase() === clean.toLowerCase());
      els.settingBgAnime.value = match;
    } else {
      els.settingBgAnime.value = '__custom__';
      if (els.settingBgAnimeCustom) els.settingBgAnimeCustom.value = clean;
    }
    syncAnimeControls();
  }

  function setBgMode(mode, { fromUser = false } = {}) {
    bgMode = BG_MODES.has(mode) ? mode : 'none';
    setActiveTab('[data-bg-mode]', '.bg-picker [data-bg-panel]', 'bgPanel', bgMode);
    if (bgMode === 'none') {
      els.settingBgImage.value = '';
      els.settingBgImageUrl.value = '';
      els.settingBgFile.value = '';
      els.bgUploadStatus.hidden = true;
      els.btnClearBg.hidden = true;
    } else if (bgMode === 'url') {
      els.settingBgImage.value = els.settingBgImageUrl.value.trim();
    } else if (bgMode === 'anime' && fromUser) {
      const selection = getSelectedAnimeSelection();
      if (!ctx.slideshow?.getSlideCount?.('anime')) {
        loadAnimeWallpapersForSelection(selection, { force: false });
      }
    } else if (bgMode === 'hosted' && fromUser) {
      if (!ctx.slideshow?.getSlideCount?.('hosted')) {
        loadHostedWallpapers({ force: false });
      }
    }
    updateBgPreview();
  }

  async function loadHostedWallpapers({ force = false } = {}) {
    if (!ctx.slideshow) return;
    const source = getHostedSourceValues();
    const category = els.settingBgHostedCategory?.value || 'all';
    if (els.bgHostedStatus) {
      els.bgHostedStatus.textContent = `Syncing wallpapers from ${source.repo}…`;
    }
    try {
      const { slides, categories } = await ctx.slideshow.loadHostedSlides(source, { force, category });
      renderHostedCategoryOptions(categories, category);
      if (!slides.length) {
        if (els.bgHostedStatus) {
          els.bgHostedStatus.textContent = 'No images found in wallpapers/. Add images and push to GitHub.';
        }
        updateBgPreview();
        return;
      }
      if (els.bgHostedStatus) {
        els.bgHostedStatus.textContent = `Synced ${slides.length} image${slides.length === 1 ? '' : 's'} from ${source.repo}.`;
      }
      updateBgPreview();
    } catch (err) {
      if (els.bgHostedStatus) {
        els.bgHostedStatus.textContent = err?.message || 'Could not sync wallpapers from GitHub.';
      }
    }
  }

  async function loadAnimeWallpapersForSelection(selection, { force = false } = {}) {
    const clean = String(selection || 'random').trim() || 'random';
    if (!ctx.slideshow) return;
    const label = clean === 'random' ? 'Top Anime (Random)' : clean;
    if (els.bgAnimeStatus) {
      els.bgAnimeStatus.textContent = `Loading wallpapers for ${label}…`;
    }
    try {
      const { slides } = await ctx.slideshow.loadAnimeSlides(clean, { force });
      if (!slides.length) {
        if (els.bgAnimeStatus) {
          els.bgAnimeStatus.textContent = `No wallpapers found for "${label}". Try Random or another title.`;
        }
        return;
      }
      if (els.bgAnimeStatus) {
        els.bgAnimeStatus.textContent = `Loaded ${slides.length} wallpapers for ${label}.`;
      }
      updateBgPreview();
    } catch (err) {
      if (els.bgAnimeStatus) {
        els.bgAnimeStatus.textContent = err?.message || 'Could not load anime wallpapers.';
      }
    }
  }

  async function applyBackgroundFile(file) {
    try {
      const dataUrl = await fileToBackgroundDataUrl(file);
      els.settingBgImage.value = dataUrl;
      els.bgUploadStatus.hidden = false;
      els.bgUploadStatus.textContent = `Ready: ${file.name}`;
      els.btnClearBg.hidden = false;
      if (bgMode !== 'upload') setBgMode('upload');
      updateBgPreview();
      toast.show('Photo ready');
    } catch (error) {
      els.bgUploadStatus.hidden = false;
      els.bgUploadStatus.textContent = error.message || 'Upload failed';
      toast.show(error.message || 'Upload failed');
    }
  }

  function clearBackgroundPhoto() {
    els.settingBgImage.value = '';
    els.settingBgImageUrl.value = '';
    els.settingBgFile.value = '';
    els.bgUploadStatus.hidden = true;
    els.btnClearBg.hidden = true;
    setBgMode('none');
    updateBgPreview();
  }

  function updateBgPreview() {
    const image = els.settingBgImage.value.trim();
    const color = normalizeHex(els.settingBgColor.value) || BG_DARK;
    els.bgPreview.style.backgroundColor = color;
    if (bgMode === 'anime' || bgMode === 'hosted') {
      const category = bgMode === 'hosted' ? (els.settingBgHostedCategory?.value || 'all') : undefined;
      const slide = ctx.slideshow?.getCurrentSlide?.(bgMode, category);
      els.bgPreviewWrap.hidden = false;
      if (slide?.url) {
        const safe = slide.url.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
        els.bgPreview.style.backgroundImage = `url("${safe}")`;
      } else {
        els.bgPreview.style.backgroundImage = resolveBackgroundGradient(color, selectedBgGradient);
      }
    } else if (image) {
      els.bgPreviewWrap.hidden = false;
      const safe = image.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
      els.bgPreview.style.backgroundImage = `url("${safe}")`;
    } else {
      els.bgPreview.style.backgroundImage = resolveBackgroundGradient(color, selectedBgGradient);
      els.bgPreviewWrap.hidden = bgMode === 'none';
    }
    syncBgPresetSelection(color);
    syncBgGradientSelection(selectedBgGradient);
  }

  function syncBgPresetSelection(color) {
    if (!els.bgPresets) return;
    const selected = (normalizeHex(color) || BG_DARK).toLowerCase();
    for (const btn of els.bgPresets.querySelectorAll('[data-bg-preset]')) {
      const active = (btn.dataset.bgPreset || '').toLowerCase() === selected;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-checked', String(active));
    }
  }

  function syncBgGradientSelection(gradientId) {
    if (!els.bgGradientPresets) return;
    const activeId = gradientId || 'auto';
    for (const btn of els.bgGradientPresets.querySelectorAll('[data-bg-gradient]')) {
      const active = btn.dataset.bgGradient === activeId;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-checked', String(active));
    }
  }

  function setBackgroundColor(color, { live = false, gradientMode = selectedBgGradient } = {}) {
    const next = normalizeHex(color) || BG_DARK;
    selectedBgGradient = gradientMode;
    els.settingBgColor.value = toColorInput(next, BG_DARK);
    updateBgPreview();
    if (live) {
      // Live-preview background + opposite font color so contrast is obvious.
      applyContrastFromBackground(next, selectedBgGradient);
    }
  }

  function setBackgroundGradient(gradientId, { live = false } = {}) {
    const preset = findGradientPreset(gradientId);
    if (preset) {
      selectedBgGradient = preset.id;
      els.settingBgColor.value = toColorInput(preset.baseColor, BG_DARK);
    } else {
      selectedBgGradient = gradientId === 'none' ? 'none' : 'auto';
    }
    const color = normalizeHex(els.settingBgColor.value) || BG_DARK;
    updateBgPreview();
    if (live) {
      applyContrastFromBackground(color, selectedBgGradient);
    }
  }

  function renderBgGradients() {
    if (!els.bgGradientPresets) return;
    const light = BG_GRADIENTS.filter((g) => g.group === 'light');
    const dark = BG_GRADIENTS.filter((g) => g.group === 'dark');
    const swatch = (item) =>
      `<button type="button" class="bg-preset bg-gradient-swatch" role="radio" data-bg-gradient="${item.id}" ` +
      `style="background: ${item.gradient}" title="${item.label}" ` +
      `aria-label="${item.label}" aria-checked="false"></button>`;

    els.bgGradientPresets.innerHTML =
      `<div class="bg-preset-group">` +
      `<span class="bg-preset-group-label">Light gradients</span>` +
      `<div class="bg-preset-swatches" role="presentation">${light.map(swatch).join('')}</div>` +
      `</div>` +
      `<div class="bg-preset-group">` +
      `<span class="bg-preset-group-label">Dark gradients</span>` +
      `<div class="bg-preset-swatches" role="presentation">${dark.map(swatch).join('')}` +
      `<button type="button" class="chip bg-gradient-mode-chip" role="radio" data-bg-gradient="auto" aria-checked="false" title="Match gradient to selected color">Auto</button>` +
      `<button type="button" class="chip bg-gradient-mode-chip" role="radio" data-bg-gradient="none" aria-checked="false" title="Use flat solid background color">Solid only</button>` +
      `</div>` +
      `</div>`;
  }

  function renderBgPresets() {
    if (!els.bgPresets) return;
    const dark = BG_PRESETS.filter((p) => p.group === 'dark');
    const light = BG_PRESETS.filter((p) => p.group === 'light');
    const swatch = (preset) =>
      `<button type="button" class="bg-preset" role="radio" data-bg-preset="${preset.value}" ` +
      `style="background-color: ${preset.value}" title="${preset.label}" ` +
      `aria-label="${preset.label}" aria-checked="false"></button>`;

    els.bgPresets.innerHTML =
      `<div class="bg-preset-group">` +
      `<span class="bg-preset-group-label">Popular dark</span>` +
      `<div class="bg-preset-swatches" role="presentation">${dark.map(swatch).join('')}</div>` +
      `</div>` +
      `<div class="bg-preset-group">` +
      `<span class="bg-preset-group-label">Popular light</span>` +
      `<div class="bg-preset-swatches" role="presentation">${light.map(swatch).join('')}</div>` +
      `</div>`;
  }

  function syncColumnsLabel() {
    const value = Number(els.settingColumns.value);
    els.settingColumnsValue.textContent = value === 0 ? 'Auto' : String(value);
  }

  async function updateSyncStatus() {
    if (!els.settingsSyncStatus) return;
    const status = await syncClient.getStatus();
    if (!status.available) {
      els.settingsSyncStatus.textContent = 'Unavailable in local preview';
      if (els.btnSyncNow) els.btnSyncNow.disabled = true;
      return;
    }
    if (els.btnSyncNow) els.btnSyncNow.disabled = !els.settingSyncEnabled?.checked;
    if (!els.settingSyncEnabled?.checked) {
      els.settingsSyncStatus.textContent = 'Sync paused';
      return;
    }
    els.settingsSyncStatus.textContent = status.hasData
      ? `Synced · ${formatBytes(status.bytesInUse)} / ${formatBytes(status.maxBytes)}`
      : 'Ready to sync';
  }

  async function syncNow() {
    if (els.settingSyncEnabled && !els.settingSyncEnabled.checked) {
      toast.show('Enable Chrome Sync first');
      return;
    }
    state.patchSettings({ syncEnabled: true });
    await state.persist();
    await updateSyncStatus();
    toast.show('Synced to Chrome account');
  }

  function open() {
    const settings = state.getSettings();
    const bgImage = settings.backgroundImage || '';
    selectedBgGradient = settings.backgroundGradient || 'auto';
    els.settingBgColor.value = toColorInput(settings.backgroundColor || BG_DARK, BG_DARK);
    els.settingBgImage.value = bgImage;
    els.settingBgImageUrl.value = bgImage.startsWith('http') ? bgImage : '';
    els.settingBgFile.value = '';
    els.bgUploadStatus.hidden = true;
    els.btnClearBg.hidden = !bgImage;
    els.settingColumns.value = String(settings.columns || 0);
    els.settingShowLabels.checked = settings.showLabels !== false;
    els.settingShowDescription.checked = settings.showDescription !== false;
    els.settingShowBookmarks.checked = Boolean(settings.showBookmarks);
    els.settingShowNotes.checked = Boolean(settings.showNotes);
    els.settingShowRecent.checked = settings.showRecent !== false;
    els.settingRecentCount.value = String(settings.recentCount || 5);
    els.settingShowFavorites.checked = settings.showFavorites !== false;
    if (els.settingSyncEnabled) {
      els.settingSyncEnabled.checked = settings.syncEnabled !== false;
    }
    const selectedAnime = settings.backgroundAnime || 'random';
    const initialTitles = ctx.slideshow?.getTopAnimeTitles?.() || TOP_ANIME_DEFAULTS;
    renderAnimeSelectOptions(initialTitles, selectedAnime);
    ctx.slideshow?.loadTopAnimeTitles?.().then((freshTitles) => {
      if (els.settingsModal?.open) {
        renderAnimeSelectOptions(freshTitles, getSelectedAnimeSelection());
      }
    });

    setPlaybackRadios('bg-anime-playback', settings.backgroundAnimePlayback);
    if (els.settingBgAnimeInterval) {
      els.settingBgAnimeInterval.value = String(normalizeSlideshowSeconds(settings.backgroundAnimeIntervalSec));
    }
    syncAnimeControls();
    if (els.bgAnimeStatus) {
      const count = ctx.slideshow?.getSlideCount?.('anime') || 0;
      const label = selectedAnime === 'random' ? 'Top Anime (Random)' : selectedAnime;
      els.bgAnimeStatus.textContent = count
        ? `Ready: ${count} wallpapers for ${label}`
        : 'Pick a top anime or Random, then choose Fixed image or Auto slideshow.';
    }

    if (els.settingBgHostedRepo) {
      els.settingBgHostedRepo.value = settings.backgroundHostedRepo || DEFAULT_HOSTED_REPO;
    }
    if (els.settingBgHostedBranch) {
      els.settingBgHostedBranch.value = settings.backgroundHostedBranch || DEFAULT_HOSTED_BRANCH;
    }
    if (els.settingBgHostedPath) {
      els.settingBgHostedPath.value = settings.backgroundHostedPath || DEFAULT_HOSTED_PATH;
    }
    const hostedCategories = ctx.slideshow?.getHostedCategories?.() || [];
    renderHostedCategoryOptions(hostedCategories, settings.backgroundHostedCategory || 'all');
    setPlaybackRadios('bg-hosted-playback', settings.backgroundHostedPlayback);
    if (els.settingBgHostedInterval) {
      els.settingBgHostedInterval.value = String(normalizeSlideshowSeconds(settings.backgroundHostedIntervalSec));
    }
    syncHostedControls();
    if (els.bgHostedStatus) {
      const hostedCount = ctx.slideshow?.getSlideCount?.('hosted') || 0;
      els.bgHostedStatus.textContent = hostedCount
        ? `Ready: ${hostedCount} wallpaper${hostedCount === 1 ? '' : 's'} synced.`
        : 'Add images to wallpapers/ and push to GitHub, then click Sync from GitHub.';
    }

    syncColumnsLabel();
    for (const input of els.settingsForm.querySelectorAll('input[name="tile-size"]')) {
      input.checked = input.value === (settings.tileSize || 'medium');
    }
    const mode = resolveBackgroundMode(settings);
    if (mode === 'anime' || mode === 'hosted') {
      setBgMode(mode);
    } else if (!bgImage) {
      setBgMode('none');
    } else if (bgImage.startsWith('data:')) {
      setBgMode('upload');
      els.bgUploadStatus.hidden = false;
      els.bgUploadStatus.textContent = 'Using uploaded photo.';
      els.btnClearBg.hidden = false;
    } else {
      setBgMode('url');
    }
    updateBgPreview();
    ctx.imageCacheUi?.updateSettingsSummary();
    updateSyncStatus();
    els.settingsModal.showModal();
  }

  async function save(event) {
    event.preventDefault();
    const tileSize = els.settingsForm.querySelector('input[name="tile-size"]:checked')?.value || 'medium';
    let backgroundImage = '';
    if (bgMode === 'url') backgroundImage = els.settingBgImageUrl.value.trim();
    else if (bgMode === 'upload') backgroundImage = els.settingBgImage.value.trim();

    const backgroundAnime = getSelectedAnimeSelection();
    const backgroundAnimePlayback =
      els.settingsForm.querySelector('input[name="bg-anime-playback"]:checked')?.value === 'fixed'
        ? 'fixed'
        : 'slideshow';
    const backgroundAnimeIntervalSec = normalizeSlideshowSeconds(els.settingBgAnimeInterval?.value);
    if (bgMode === 'anime' && els.settingBgAnime?.value === '__custom__' && !els.settingBgAnimeCustom?.value.trim()) {
      toast.show('Enter an anime title or choose from Top Anime');
      els.settingBgAnimeCustom?.focus();
      return;
    }

    const hostedSource = getHostedSourceValues();
    const backgroundHostedCategory = els.settingBgHostedCategory?.value || 'all';
    const backgroundHostedPlayback =
      els.settingsForm.querySelector('input[name="bg-hosted-playback"]:checked')?.value === 'fixed'
        ? 'fixed'
        : 'slideshow';
    const backgroundHostedIntervalSec = normalizeSlideshowSeconds(els.settingBgHostedInterval?.value);

    const backgroundColor = normalizeHex(els.settingBgColor.value) || BG_DARK;
    const palette = contrastPaletteForBackground(backgroundColor);

    state.patchSettings({
      backgroundColor,
      backgroundGradient: selectedBgGradient,
      // Keep theme toggle aligned with the contrast that the background requires.
      theme: palette.theme,
      backgroundMode: bgMode,
      backgroundImage,
      backgroundAnime,
      backgroundAnimePlayback,
      backgroundAnimeIntervalSec,
      backgroundHostedRepo: hostedSource.repo,
      backgroundHostedBranch: hostedSource.branch,
      backgroundHostedPath: hostedSource.path,
      backgroundHostedCategory,
      backgroundHostedPlayback,
      backgroundHostedIntervalSec,
      tileSize,
      columns: Number(els.settingColumns.value) || 0,
      showLabels: els.settingShowLabels.checked,
      showDescription: els.settingShowDescription.checked,
      showBookmarks: els.settingShowBookmarks.checked,
      showNotes: els.settingShowNotes.checked,
      showRecent: els.settingShowRecent.checked,
      showFavorites: els.settingShowFavorites.checked,
      syncEnabled: els.settingSyncEnabled ? els.settingSyncEnabled.checked : true,
      recentCount: Math.max(1, Math.min(20, Number(els.settingRecentCount.value) || 5)),
    });

    if (bgMode === 'anime') {
      await ctx.slideshow?.loadAnimeSlides(backgroundAnime);
    } else if (bgMode === 'hosted') {
      await ctx.slideshow?.loadHostedSlides(hostedSource, { category: backgroundHostedCategory });
    }

    apply(state.getSettings());
    applyPanelVisibility();
    if (bgMode === 'anime' || bgMode === 'hosted') {
      await ctx.slideshow?.start(state.getSettings());
    } else {
      ctx.slideshow?.stop();
    }
    if (els.settingShowBookmarks.checked) bookmarks.load();
    ctx.recent?.render();
    await state.persist();
    els.settingsModal.close();
    toast.show('Dashboard updated');
  }

  async function reset() {
    const ok = window.confirm(
      'Reset shortcuts and settings to defaults?\n\n' +
      'A backup of your current data will be created automatically so you can restore it later.',
    );
    if (!ok) return;
    try {
      await createBackup('auto-reset');
    } catch (err) {
      console.warn('Failed to create backup before reset:', err);
    }
    await state.reset();
    apply(state.getSettings());
    grid.render();
    els.settingsModal.close();
    toast.show('Defaults restored (backup created)');
  }

  function resetTheme() {
    state.patchSettings({ theme: 'dark', backgroundColor: BG_DARK, backgroundGradient: 'auto' });
    apply(state.getSettings());
    applyPanelVisibility();
    state.persist();
    toast.show('Theme reset to dark mode');
  }

  function init() {
    renderBgGradients();
    renderBgPresets();
    els.btnSettings.addEventListener('click', () => open());
    els.settingsModalClose.addEventListener('click', () => els.settingsModal.close());
    els.btnSettingsCancel.addEventListener('click', () => els.settingsModal.close());
    // Restore committed background if the user only live-previewed (Esc / cancel / X).
    els.settingsModal.addEventListener('close', () => {
      apply(state.getSettings());
      ctx.slideshow?.start(state.getSettings());
    });
    els.settingsForm.addEventListener('submit', save);
    els.btnReset.addEventListener('click', reset);
    els.btnResetTheme.addEventListener('click', resetTheme);
    els.settingColumns.addEventListener('input', syncColumnsLabel);
    els.settingSyncEnabled?.addEventListener('change', updateSyncStatus);
    els.btnSyncNow?.addEventListener('click', syncNow);

    for (const tab of document.querySelectorAll('[data-bg-mode]')) {
      tab.addEventListener('click', () => setBgMode(tab.dataset.bgMode, { fromUser: true }));
    }
    els.settingBgAnime?.addEventListener('change', () => {
      syncAnimeControls();
      if (els.settingBgAnime.value !== '__custom__') {
        loadAnimeWallpapersForSelection(getSelectedAnimeSelection(), { force: true });
      } else {
        els.settingBgAnimeCustom?.focus();
      }
    });
    els.btnSearchAnimeSlides?.addEventListener('click', () => {
      const custom = els.settingBgAnimeCustom?.value.trim();
      if (!custom) {
        toast.show('Type an anime title first');
        els.settingBgAnimeCustom?.focus();
        return;
      }
      loadAnimeWallpapersForSelection(custom, { force: true });
    });
    els.settingBgAnimeCustom?.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') {
        event.preventDefault();
        els.btnSearchAnimeSlides?.click();
      }
    });
    for (const input of els.settingsForm.querySelectorAll('input[name="bg-anime-playback"]')) {
      input.addEventListener('change', syncAnimeControls);
    }
    els.bgAnimeIntervalChips?.addEventListener('click', (event) => {
      const chip = event.target.closest('[data-anime-sec]');
      if (!chip || !els.settingBgAnimeInterval) return;
      els.settingBgAnimeInterval.value = chip.dataset.animeSec;
    });
    els.btnRefreshAnimeSlides?.addEventListener('click', () => {
      loadAnimeWallpapersForSelection(getSelectedAnimeSelection(), { force: true });
    });
    els.btnNextAnimeSlide?.addEventListener('click', async () => {
      const selection = getSelectedAnimeSelection();
      if (!ctx.slideshow?.getSlideCount('anime')) {
        await loadAnimeWallpapersForSelection(selection, { force: true });
      }
      await ctx.slideshow?.loadAnimeSlides(selection);
      await ctx.slideshow?.advanceSlide?.('anime');
      updateBgPreview();
    });

    for (const input of els.settingsForm.querySelectorAll('input[name="bg-hosted-playback"]')) {
      input.addEventListener('change', syncHostedControls);
    }
    els.bgHostedIntervalChips?.addEventListener('click', (event) => {
      const chip = event.target.closest('[data-hosted-sec]');
      if (!chip || !els.settingBgHostedInterval) return;
      els.settingBgHostedInterval.value = chip.dataset.hostedSec;
    });
    els.settingBgHostedCategory?.addEventListener('change', async () => {
      const category = els.settingBgHostedCategory.value || 'all';
      await ctx.slideshow?.setHostedCategory?.(category);
      updateBgPreview();
    });
    for (const input of [els.settingBgHostedRepo, els.settingBgHostedBranch, els.settingBgHostedPath]) {
      input?.addEventListener('keydown', (event) => {
        if (event.key === 'Enter') {
          event.preventDefault();
          loadHostedWallpapers({ force: true });
        }
      });
    }
    els.btnRefreshHostedSlides?.addEventListener('click', () => {
      loadHostedWallpapers({ force: true });
    });
    els.btnNextHostedSlide?.addEventListener('click', async () => {
      const category = els.settingBgHostedCategory?.value || 'all';
      if (!ctx.slideshow?.getSlideCount('hosted', category)) {
        await loadHostedWallpapers({ force: true });
      } else {
        await ctx.slideshow?.advanceSlide?.('hosted', category);
        updateBgPreview();
      }
    });
    els.settingBgImageUrl.addEventListener('input', () => {
      if (bgMode !== 'url') return;
      els.settingBgImage.value = els.settingBgImageUrl.value.trim();
      updateBgPreview();
    });
    els.settingBgColor.addEventListener('input', () => {
      setBackgroundColor(els.settingBgColor.value, { live: true, gradientMode: 'auto' });
    });
    if (els.bgGradientPresets) {
      els.bgGradientPresets.addEventListener('click', (event) => {
        const btn = event.target.closest('[data-bg-gradient]');
        if (!btn) return;
        setBackgroundGradient(btn.dataset.bgGradient, { live: true });
      });
    }
    if (els.bgPresets) {
      els.bgPresets.addEventListener('click', (event) => {
        const btn = event.target.closest('[data-bg-preset]');
        if (!btn) return;
        setBackgroundColor(btn.dataset.bgPreset, { live: true, gradientMode: 'auto' });
      });
    }
    els.settingBgFile.addEventListener('change', async (event) => {
      const file = event.target.files?.[0];
      if (file) await applyBackgroundFile(file);
    });
    els.btnClearBg.addEventListener('click', clearBackgroundPhoto);
    els.bgUploadDrop.addEventListener('dragover', (event) => {
      event.preventDefault();
      els.bgUploadDrop.classList.add('is-dragover');
    });
    els.bgUploadDrop.addEventListener('dragleave', () => els.bgUploadDrop.classList.remove('is-dragover'));
    els.bgUploadDrop.addEventListener('drop', async (event) => {
      event.preventDefault();
      els.bgUploadDrop.classList.remove('is-dragover');
      const file = event.dataTransfer?.files?.[0];
      if (file) await applyBackgroundFile(file);
    });
  }

  return { init, open, apply, applyPanelVisibility };
}