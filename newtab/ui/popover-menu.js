/**
 * Shared popover-menu behavior: toggle from a trigger button, close on item
 * click, outside click, or Escape. Also hosts the display-mode menu items
 * (`[data-display]`) used by both the header ⋯ menu and the wallpaper pill.
 */

/**
 * @param {object} opts
 * @param {HTMLElement} opts.button  trigger button (gets aria-expanded)
 * @param {HTMLElement} opts.menu    menu element (toggled via `hidden`)
 * @param {() => void} [opts.onOpen] called right after the menu opens
 * @returns {{ open: () => void, close: () => void }}
 */
export function bindPopoverMenu({ button, menu, onOpen }) {
  if (!button || !menu) return { open() {}, close() {} };

  function setOpen(open) {
    menu.hidden = !open;
    button.setAttribute('aria-expanded', String(open));
    if (!open) return;
    onOpen?.();
    const target = menu.querySelector('[aria-checked="true"]')
      || menu.querySelector('button:not([hidden])');
    target?.focus();
  }

  button.addEventListener('click', (event) => {
    event.stopPropagation();
    setOpen(menu.hidden);
  });
  // Any actionable item closes the menu; its own click handler still runs.
  menu.addEventListener('click', (event) => {
    if (event.target.closest('button')) setOpen(false);
  });
  document.addEventListener('click', (event) => {
    if (menu.hidden || menu.contains(event.target)) return;
    setOpen(false);
  });
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || menu.hidden) return;
    setOpen(false);
    button.focus();
  });

  return { open: () => setOpen(true), close: () => setOpen(false) };
}

/** Mark the current display mode in a menu. */
export function syncDisplayItems(menu, display) {
  for (const item of menu.querySelectorAll('[data-display]')) {
    item.setAttribute('aria-checked', String(item.dataset.display === display));
  }
}

/** Wire `[data-display]` items in `menu` to the groups model. */
export function bindDisplayItems(menu, ctx) {
  menu?.addEventListener('click', (event) => {
    const item = event.target.closest('[data-display]');
    if (item) ctx.groups?.setDisplay(item.dataset.display);
  });
}
