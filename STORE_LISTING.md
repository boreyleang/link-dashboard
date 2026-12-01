# Chrome Web Store Listing Assets

Copy-paste-ready text for the Chrome Web Store Developer Dashboard
(https://chrome.google.com/webstore/devconsole/). Screenshots and the
128×128 store icon are image uploads — see the last section.

---

## 1. Listing language

Default to **English (United States)**. Add other locales if you translate the strings.

---

## 2. Extension name (max 30 chars)

```
Link Dashboard
```

(Already set in `manifest.json` — the store reads it from there. Keep them identical.)

---

## 3. Summary / short description (max 132 chars)

The store's "Summary" field. Keep it close to the manifest `description`
so reviewers see consistency.

```
A customizable new-tab dashboard for your web link shortcuts — icons, colors, and sizes your way.
```

(99 chars — within the 132 limit.)

---

## 4. Detailed description (max 16,000 chars)

Paste this into the store's "Description" field. It is separate from the
manifest `description` and can be much longer.

```
Link Dashboard turns your browser's New Tab page into a clean, customizable home for the links you actually use. Your favorite sites are one click away every time you open a tab — no typing, no bookmarks bar hunting, no clutter.

★ WHY YOU'LL LIKE IT
• Your shortcuts replace the default New Tab — open a tab, and they're already there.
• Your shortcuts, notes, and backups are stored locally on your device, with optional Chrome Sync across your signed-in browsers. No developer account, no third-party tracking.
• Built-in curated wallpapers, gradients, icons, and favicons load fast and stay cached locally.

★ WHAT YOU CAN DO
• Add, edit, and delete link shortcuts with a title, URL, and optional description — or save any open tab in one click using the toolbar popup.
• Pick an icon three ways: enter an image URL, upload your own image, or search thousands of free icons (powered by Iconify). Leave the icon empty and the site's favicon is fetched and cached automatically.
• Choose a per-tile accent color, a custom dashboard background color, or modern light & dark gradients.
• Set a background wallpaper from the built-in Anime wallpaper slideshow (choose All anime for a random slideshow across 20 popular series or pick a specific series, with Fixed image or Auto slideshow timing in seconds), an image URL, or an uploaded photo.
• Adjust tile size (small / medium / large) and grid columns (auto or fixed).
• Show or hide labels under icons, with hover zoom animations and clean icon shadows.
• Organize links with groups — choose flat, grid, or tabs layout (flat by default), rename/reorder groups, and assign each group a color and emoji.
• Drag & drop to reorder tiles.
• Mark favorites for one-tap access.
• Archive links you don't need right now without deleting them.
• Search your links instantly with a command palette (Ctrl/Cmd+K).
• A "Recent" bar remembers the shortcuts you click inside the dashboard, so you can jump back quickly.
• Optional bookmarks widget shows your browser's bookmark tree so you can browse and open bookmarks from the new tab.
• Optional notes widget for quick text you want to keep in front of you.
• A clock and theme controls (auto following your system light/dark setting with dark-mode priority, or explicit light/dark).
• Lock the layout to prevent accidental edits; unlock when you want to rearrange.

★ BACKUP & PORTABILITY
• Export your entire dashboard to a JSON file and import it on another computer.
• Optional Chrome Sync (`chrome.storage.sync`) keeps lightweight shortcuts and settings backed up automatically across devices (while large embedded photos remain local-only).
• Optional automatic backups on an hourly, daily, weekly, or monthly schedule, kept locally on your device. Restore or delete individual snapshots any time.

★ PRIVACY
Your shortcuts, groups, settings, notes, and backups are stored in your browser (`chrome.storage.local`, `localStorage`, and optional `chrome.storage.sync`). The extension does not require a developer account and does not collect analytics, telemetry, or browsing history. Network requests only load icon search results (Iconify), site favicons (`no-referrer`), and Anime wallpapers from the extension's public GitHub repository (`boreyleang/link-dashboard`). Bookmarks are read-only and never leave your browser. See the privacy policy link on this listing for full details.

★ PERMISSIONS, EXPLAINED
• storage / unlimitedStorage — saves your dashboard, cached icons/wallpapers, and uploaded images locally (plus optional Chrome Sync).
• tabs — reads only the active tab's title and URL when you click the toolbar button to save a link via the popup.
• bookmarks — powers the optional bookmarks widget (read-only display of your bookmark tree).
• alarms — schedules the optional automatic backups.
• host permissions — api.iconify.design (icon search), api.github.com & raw.githubusercontent.com (Anime wallpaper slideshow), and google.com/s2/favicons / gstatic.com (cached site favicons).

★ FREE AND OPEN SOURCE
Link Dashboard is MIT-licensed and the source code is available on GitHub.

We hope Link Dashboard makes every new tab feel like home. Feedback and feature ideas are welcome via the project repository.
```

---

## 5. Category

```
Productivity
```

---

## 6. Language

```
English
```

---

## 7. Single purpose (required, max 132 chars)

Plain-English statement of the one thing the extension does. Keep it under 132 chars.

```
Replace the New Tab page with a customizable dashboard of the user's web link shortcuts.
```

(83 chars.)

---

## 8. Permission justifications (REQUIRED for each permission)

The store asks you to justify each permission. Paste these verbatim into the
"Permissions" justification fields in the dev console.

### storage
```
Saves the user's dashboard — shortcuts, groups, settings, and cached icons/wallpapers — in chrome.storage.local (and optionally syncs lightweight shortcuts/settings via chrome.storage.sync when Chrome Sync is enabled).
```

### unlimitedStorage
```
Allows uploaded tile icons, background images, and cached shortcut icons (stored as data URLs) to exceed the default local-storage quota. All image data stays on the user's device; nothing is uploaded to any developer server.
```

### tabs
```
Used only when the user clicks the extension's toolbar icon to open the "Save link to Dashboard" popup, reading the active tab's title and URL to pre-fill the shortcut form. Only the active tab is read on demand; no browsing history is collected or transmitted.
```

### bookmarks
```
Used only by the optional Bookmarks widget, which displays the user's existing browser bookmark tree so they can browse and open bookmarks from the new tab. The extension only reads bookmarks; it never creates, modifies, or deletes them, and never transmits them anywhere.
```

### alarms
```
Schedules the optional automatic backup of the user's local dashboard state on an hourly, daily, weekly, or monthly interval. No background network activity occurs; the alarm only triggers a local snapshot stored in the browser.
```

### host permission — https://api.iconify.design/*
```
Powers the optional icon search when the user is editing a shortcut and chooses to search free icons. Only the icon name or search term is sent; no user identifiers or dashboard data are sent.
```

### host permissions — https://api.github.com/* and https://raw.githubusercontent.com/*
```
Fetches the public anime wallpaper index and images from the extension's public GitHub repository (boreyleang/link-dashboard) to render the New Tab Anime background slideshow. No user data or credentials are sent.
```

### host permissions — https://www.google.com/s2/favicons* and https://*.gstatic.com/*
```
Loads and caches website favicons locally for dashboard shortcut tiles using referrerPolicy="no-referrer" and no credentials.
```

---

## 9. Privacy practices

In the "Privacy Practices" tab of the dev console, you'll be asked which data
your extension collects/uses. For Link Dashboard the answers are:

- Authentication info — **No**
- Personal communications — **No**
- Location — **No**
- Web history — **No** (the "Recent" bar records only the user's own dashboard shortcut clicks, stored locally; it never reads `chrome.history`)
- User activity on websites — **No**
- Website content — **No** (the extension only loads public Iconify icons, public GitHub anime wallpapers, and `no-referrer` site favicons into the user's own local dashboard; no webpage content is collected or sent to any developer server)
- Financial & payment info — **No**
- Personal credentials — **No**

Tick **"I do not sell or transfer user data to third parties"** and
**"I do not use or transfer user data for purposes unrelated to my item's single purpose"**.

Then provide your hosted privacy-policy URL. Host the repo's
`PRIVACY.md` at a public URL (e.g. GitHub Pages):
`https://raw.githubusercontent.com/boreyleang/link-dashboard/main/PRIVACY.md`
or a GitHub Pages link you prefer.

---

## 10. Screenshots (1280×800, 1–5 PNG/JPG)

The store requires between 1 and 5 screenshots at **1280×800** (or 640×400, but
1280×800 looks best). Capture them from the REAL extension, not the
`npm run dev` preview, so the UI matches what users install.

### How to capture

1. Run the real extension:

   ```bash
   npm run chrome
   ```

   (Or Load unpacked from the project root in chrome://extensions.)

2. Open a new tab — the dashboard appears.
3. Chrome menu → More tools → Developer tools, then
   Device Toolbar (Ctrl+Shift+M), set Responsive **1280×800**.
4. Resize the window, then use the screenshot command palette action
   (Ctrl+Shift+P → "Capture full size screenshot"), or use
   your OS screen-grab tool cropped to 1280×800.

### Suggested shots (in order)

1. **Default dashboard** — the starter shortcuts in flat layout with the random Anime wallpaper slideshow, clock, and command-palette hint visible. Show users what they get out of the box.
2. **Editing a shortcut** — the edit form open with the icon search popover showing results from Iconify, plus the color picker.
3. **Groups & colors** — a populated dashboard with groups visible (`grid` or `tabs`), each group showing its accent color and emoji.
4. **Customize panel** — the Customize sheet open showing the Anime background series picker, playback interval, tile size, gradients, and layout toggles.
5. **Bookmarks & widgets** — the optional bookmarks tree, notes, or recent bar shown on the dashboard.

Save them as `store/screenshot-1.png` … `store/screenshot-5.png` in your repo
(or a local folder outside the repo — these don't need to ship with the extension).

Minimum: **at least one**. Aim for 3–5; they sell the extension.

---

## 11. Store icon (128×128 PNG)

The store asks for a **128×128** icon for the listing itself (separate from
the icons inside your extension). Your `icons/icon128.png` already exists at
128×128 and can be reused as the store icon — upload that file directly.

If it looks blurry or too plain at full size, regenerate it from a larger
source image or simplify the design to something that reads well small (think
16×16). The same icon is shown at many sizes in the store, so keep it bold
and high-contrast.

---

## 12. Promotional images (optional but recommended)

Boosts your listing's visibility. Recommended sizes:

- Small promo tile: **440×280** PNG/JPG
- Large promo tile: **920×680** PNG/JPG
- Marquee promo tile: **1400×560** PNG/JPG

Reuse a screenshot or design a simple "dashboard preview" graphic. These are optional but still help on category pages.

---

## 13. Final pre-submit checklist

- [ ] `manifest.json` version is `1.4.0` (it is).
- [ ] `npm test` passes (it did: 85/85).
- [ ] `npm run package` produces `dist/` and `link-dashboard-v1.4.0.zip` (it did).
- [ ] Upload **the zip** to the dev console (not the raw `dist/` folder — the store takes a zip).
- [ ] Fill the listing fields using the text above.
- [ ] Upload 1–5 screenshots at 1280×800.
- [ ] Upload the 128×128 store icon.
- [ ] Provide the public privacy-policy URL (hosted `PRIVACY.md`).
- [ ] Complete the Privacy Practices questionnaire as above.
- [ ] Submit for review. Single-purpose New Tab overrides typically review in 1–7 days.