# Privacy Policy — Link Dashboard

_Last updated: 2026-07-25_

Link Dashboard ("the extension") replaces your browser's New Tab page with a customizable dashboard of web-link shortcuts. This policy describes what data the extension accesses, where it is stored, and what network requests it makes.

## 1. Data we store

All user content is stored **locally** in the browser via `chrome.storage.local`. When **Chrome Sync** is enabled (default), lightweight shortcuts, archived links, and dashboard settings are also backed up to `chrome.storage.sync` so they restore automatically if you reinstall or sign in on another device. Large embedded `data:` URLs (uploaded background photos and embedded icon images) stay **local only** in `chrome.storage.local` and are never uploaded to `chrome.storage.sync`.

| Data | Key | Purpose |
|------|-----|---------|
| Shortcuts, groups, archived links, dashboard settings | `linkDashboard` | The main dashboard state |
| Synced shortcuts & settings (without embedded `data:` images) | `linkDashboard_sync_meta`, `linkDashboard_sync_*` | Cross-device / reinstall restore via `chrome.storage.sync` |
| Free-text notes | `linkDashboard_notes` | The optional notes widget |
| Recently-visited shortcuts | `linkDashboard_recent` | The "Recent" bar |
| Automatic backups | `linkDashboard_backups` | Local snapshots taken on the schedule you choose |
| Cached shortcut icons | `linkDashboard_imageCache` | Locally cached favicon/icon images for fast startup |
| Anime background slideshow cache | `linkDashboard_animeSlideshow` | Locally cached SFW anime wallpaper URLs for the optional Anime background |
| Hosted GitHub wallpapers cache | `linkDashboard_hostedSlideshow` | Locally cached wallpaper index & URLs from your configured GitHub repo or JSON feed |

Uploaded tile icons and background images are stored as **data URLs** inside the main state, which is why the extension requests the `unlimitedStorage` permission (large images can exceed the default 5 MB `chrome.storage.local` quota).

All of this data lives on your machine. The developer does not collect, receive, or have access to it.

## 2. Permissions and why each is requested

- **`storage`** / **`unlimitedStorage`** — persist your dashboard, notes, and backups locally, allow large uploaded images, and sync lightweight shortcuts/settings via `chrome.storage.sync` when enabled.
- **`tabs`** — read the active tab's title and URL when you click the toolbar icon to save a link via the popup form. Only the current tab is accessed; no browsing history is collected.
- **`bookmarks`** — read your browser bookmark tree for the optional Bookmarks widget. The extension only **reads** bookmarks; it never creates, modifies, or deletes them, and does not send them anywhere.
- **`alarms`** — schedule the optional automatic backup of your local dashboard state.

The `history` permission is **not** requested. The "Recent" bar records only the shortcuts you click from within the dashboard, stored in `localStorage` — it does not read your browser history.

## 3. Network requests

The extension is offline-first. The only outbound requests it makes are for optional media lookups:

- **Iconify** (`https://api.iconify.design/*`) — searching and embedding free icons when you pick one in the edit form. The request contains the icon name/search term you typed; no user identifiers are sent.
- **Openverse** (`https://api.openverse.org/*`) — searching Creative Commons / public-domain background images (and fallback anime illustrations). The request contains your search query; no user identifiers are sent.
- **AniList** (`https://graphql.anilist.co/*`) & **Wallhaven** (`https://wallhaven.cc/*`) — fetching the public Top Anime list and SFW widescreen anime wallpapers **only** when you enable the optional Anime background mode. No user identifiers are sent.
- **GitHub Raw & API** (`https://raw.githubusercontent.com/*` & `https://api.github.com/*`) — fetching the public `index.json` manifest, directory listing, and wallpaper images from the GitHub repository you configure **only** when you enable the optional My GitHub background mode. No user identifiers or tokens are sent.
- **Google Favicon Service** (`https://www.google.com/s2/favicons*` / `https://*.gstatic.com/*`) — loading and locally caching site favicons when no custom icon image is cached yet (sent with `referrerPolicy="no-referrer"` and no credentials). Cached images can be cleared individually or all at once from Customize or the shortcut editor.

No analytics, telemetry, crash reporting, advertising, or tracking SDK is included in this extension.

## 4. Third-party content displayed

Default shortcuts shipped with the extension link to third-party websites (e.g. search engines, social networks). The extension does not embed those sites; it simply opens their URLs when you click a tile. Visiting them is governed by those sites' own policies.

## 5. Your controls

- **Reset to defaults** — Customize → Reset defaults clears your shortcuts and restores starter links.
- **Import / Export** — back up or transfer your state as a JSON file.
- **Delete backups** — the Backup panel lets you remove individual backups or disable auto-backup.
- **Chrome Sync toggle** — Customize → Chrome Sync lets you pause/disable `chrome.storage.sync` at any time so data stays strictly in `chrome.storage.local`.
- **Clear cached icon images** — clear 1 or all locally cached shortcut icons from Customize → Icon image cache or the shortcut edit dialog.
- **Browser controls** — removing the extension, or clearing extension data via Chrome's site settings, deletes all locally stored data.

## 6. Children's privacy

The extension does not knowingly collect any data from anyone, including children under 13.

## 7. Changes to this policy

Material changes will be reflected by updating this document and bumping the extension version. Your continued use after an update constitutes acceptance.

## 8. Contact

For privacy questions or data-handling concerns, please open an issue on the project repository or contact the developer at the address listed on the Chrome Web Store listing.