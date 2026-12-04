/**
 * Header ⋯ overflow menu: display-mode switcher (always available) plus the
 * less-used management actions (Archive, Groups, Store, Import/Export, Backup).
 * Those action buttons keep their ids, so their own modules still wire them and
 * lock.js still hides them while the dashboard is locked.
 */
import { bindPopoverMenu, bindDisplayItems, syncDisplayItems } from './popover-menu.js';

export function createHeaderMenuModel(ctx) {
  const { els, state } = ctx;

  function init() {
    const menu = els.headerMenu;
    bindPopoverMenu({
      button: els.btnHeaderMore,
      menu,
      onOpen: () => syncDisplayItems(menu, state.getSettings().groupDisplay || 'flat'),
    });
    bindDisplayItems(menu, ctx);
  }

  return { init };
}
