/**
 * Settings (Customize) modal + applying settings to the DOM, panel visibility,
 * background photo picker, and reset-to-defaults.
 */
import { fileToBackgroundDataUrl } from '../../lib/icons.js';
import { createBackup } from '../../lib/backup.js';
import { syncClient } from '../../lib/sync.js';
import { formatBytes } from '../../lib/image-cache.js';
import { cityFromTimeZone } from '../../lib/slideshow.js';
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

const BG_MODES = new Set(['none', 'url', 'upload', 'city']);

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
    const hasPhoto = activeBgMode === 'city' || Boolean(settings.backgroundImage);
    const mask = settings.backgroundMask || 'balanced';
    document.documentElement.dataset.bgMask = mask;
    applyContrastFromBackground(bg, gradientSetting, hasPhoto);
    if (activeBgMode === 'city') {
      const currentSlide = ctx.slideshow?.getCurrentSlide?.();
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
    } else if (bgMode === 'city' && fromUser && !els.settingBgCity?.value.trim()) {
      promptLocationForSlideshow();
    }
    updateBgPreview();
  }

  async function loadSlidesForCityInput(city, { force = false } = {}) {
    const clean = String(city || '').trim();
    if (!clean || !ctx.slideshow) return;
    if (els.bgCityStatus) {
      els.bgCityStatus.textContent = `Loading slideshow photos for ${clean}…`;
    }
    try {
      const { slides } = await ctx.slideshow.loadCitySlides(clean, { force });
      if (!slides.length) {
        if (els.bgCityStatus) {
          els.bgCityStatus.textContent = `No photos found for "${clean}". Try a nearby major city.`;
        }
        return;
      }
      if (els.bgCityStatus) {
        els.bgCityStatus.textContent = `Loaded ${slides.length} photos for ${clean}.`;
      }
      updateBgPreview();
    } catch (err) {
      if (els.bgCityStatus) {
        els.bgCityStatus.textContent = err?.message || 'Could not load city photos.';
      }
    }
  }

  async function detectLocationAndFetch() {
    if (!ctx.slideshow) return;
    if (els.btnDetectCity) els.btnDetectCity.disabled = true;
    if (els.bgCityStatus) els.bgCityStatus.textContent = 'Requesting browser location…';
    try {
      const { city, label } = await ctx.slideshow.detectCity();
      const chosen = label || city;
      if (els.settingBgCity) els.settingBgCity.value = chosen;
      await loadSlidesForCityInput(chosen, { force: true });
      toast.show(`City detected: ${chosen}`);
    } catch (err) {
      const tzCity = cityFromTimeZone();
      if (tzCity && els.settingBgCity && !els.settingBgCity.value.trim()) {
        els.settingBgCity.value = tzCity;
        if (els.bgCityStatus) {
          els.bgCityStatus.textContent = `${err?.message || 'Location denied'} — suggested from timezone: ${tzCity}.`;
        }
        await loadSlidesForCityInput(tzCity, { force: true });
      } else if (els.bgCityStatus) {
        els.bgCityStatus.textContent = `${err?.message || 'Location unavailable'}. Type any city name above.`;
      }
    } finally {
      if (els.btnDetectCity) els.btnDetectCity.disabled = false;
    }
  }

  function promptLocationForSlideshow() {
    const allow = window.confirm(
      'Allow Link Dashboard to access your location to detect your city for the auto background slideshow?\n\n' +
      'Click OK to allow location access, or Cancel to type a city manually.',
    );
    if (allow) {
      detectLocationAndFetch();
    } else {
      if (els.bgCityStatus) {
        els.bgCityStatus.textContent = 'Type any city name above, or click Allow location anytime.';
      }
      els.settingBgCity?.focus();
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
    if (bgMode === 'city') {
      const slide = ctx.slideshow?.getCurrentSlide?.();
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
    if (els.settingBgCity) {
      els.settingBgCity.value = settings.backgroundCity || '';
    }
    if (els.settingBgSlideshowInterval) {
      els.settingBgSlideshowInterval.value = settings.backgroundSlideshowInterval || '5m';
    }
    if (els.bgCityStatus) {
      const count = ctx.slideshow?.getSlideCount?.() || 0;
      els.bgCityStatus.textContent = settings.backgroundCity && count
        ? `Ready: ${count} photos for ${settings.backgroundCity}`
        : 'Allow location to detect your city automatically, or type any city name.';
    }
    syncColumnsLabel();
    for (const input of els.settingsForm.querySelectorAll('input[name="tile-size"]')) {
      input.checked = input.value === (settings.tileSize || 'medium');
    }
    const maskValue = settings.backgroundMask || 'balanced';
    for (const input of els.settingsForm.querySelectorAll('input[name="bg-mask"]')) {
      input.checked = input.value === maskValue;
    }
    const mode = resolveBackgroundMode(settings);
    if (mode === 'city') {
      setBgMode('city');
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

    const backgroundCity = els.settingBgCity?.value.trim() || '';
    const backgroundMask = els.settingsForm.querySelector('input[name="bg-mask"]:checked')?.value || 'balanced';
    if (bgMode === 'city' && !backgroundCity) {
      toast.show('Enter a city name or click Allow location');
      els.settingBgCity?.focus();
      return;
    }

    const backgroundColor = normalizeHex(els.settingBgColor.value) || BG_DARK;
    const palette = contrastPaletteForBackground(backgroundColor);

    state.patchSettings({
      backgroundColor,
      backgroundGradient: selectedBgGradient,
      // Keep theme toggle aligned with the contrast that the background requires.
      theme: palette.theme,
      backgroundMode: bgMode,
      backgroundImage,
      backgroundCity,
      backgroundSlideshowInterval: els.settingBgSlideshowInterval?.value || '5m',
      backgroundMask,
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

    if (bgMode === 'city') {
      await ctx.slideshow?.loadCitySlides(backgroundCity);
    }

    apply(state.getSettings());
    applyPanelVisibility();
    if (bgMode === 'city') {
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
    for (const input of els.settingsForm.querySelectorAll('input[name="bg-mask"]')) {
      input.addEventListener('change', () => {
        document.documentElement.dataset.bgMask = input.value;
      });
    }

    for (const tab of document.querySelectorAll('[data-bg-mode]')) {
      tab.addEventListener('click', () => setBgMode(tab.dataset.bgMode, { fromUser: true }));
    }
    els.btnDetectCity?.addEventListener('click', detectLocationAndFetch);
    els.btnRefreshCitySlides?.addEventListener('click', () => {
      loadSlidesForCityInput(els.settingBgCity?.value, { force: true });
    });
    els.btnNextCitySlide?.addEventListener('click', async () => {
      const city = els.settingBgCity?.value.trim();
      if (!city) {
        toast.show('Enter a city name first');
        return;
      }
      if (!ctx.slideshow?.getSlideCount()) {
        await loadSlidesForCityInput(city, { force: true });
      }
      await ctx.slideshow?.loadCitySlides(city);
      await ctx.slideshow?.advanceSlide?.();
      updateBgPreview();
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