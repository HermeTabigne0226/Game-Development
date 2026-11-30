---
name: mobile-ui-and-dialogs
description: >-
  Guide for editing responsive mobile landscape HUD, touch controls, Main Menu, and native <dialog>
  modals in Chronicles of the Shattered Crown. Use when fixing layout overlaps, mobile WebView quirks,
  joystick/button scaling, HUD elements, or modal flows across index.html, styles/main.css, src/ui.js, and src/dialogs.js.
---

# Mobile Landscape HUD, Touch Controls & Modal Guide

Avoid scanning all 5,644 lines of `styles/main.css`, 2,116 lines of `styles/pvp.css`, or 2,354 lines of `src/dialogs.js`. Jump straight to the target section below.

## 1. Exact File & Line Jump Table
- **`index.html`**:
  - `#main-menu`: L87–160
  - Desktop 3-column HUD + Mobile HUD (`#mobile-hud`, joysticks, action wheel): L161–536
  - Quest setup modals (`#title-dialog` L538–620, `#hero-dialog` L733–851, `#loadout-dialog` L852–896)
  - Gameplay modals (`#story-dialog` L621, `#shop-dialog` L636, `#codex-dialog` L674, `#help-dialog` L692, `#skill-dialog` L714, `#item-action-dialog` L897, `#hero-updates-dialog` L917, `#patch-notes-dialog` L933, `#settings-dialog` L949, `#stairs-dialog` L1026, `#forge-dialog` L1045, `#pvp-dialog` L1079, `#pvp-guide-dialog` L1295, `#pvp-loadout-dialog` L1330, `#update-dialog` L1351, `#ingame-menu-dialog` L1387, `#confirm-dialog` L1405, `#end-dialog` L1423)
- **`styles/main.css` & `styles/pvp.css`** (run `node .agents/skills/codebase-map/scripts/find-landmarks.js styles/main.css styles/pvp.css` if shifted):
  - `:root` tokens & `--hud-auto-scale`: `styles/main.css` L1–73
  - Mobile HUD, Bag/Paperdoll/Shortcuts & touch controls (`@media all` / `(pointer: coarse)`): `styles/main.css` L365–2031
  - Hero & Loadout wizard modals: `styles/main.css` L2836–3210
  - `#loading-screen` & `#main-menu` (incl. `@media (max-height: 520px)`): `styles/main.css` L3211–3874
  - Settings, Inventory, Forge & Native `<dialog>` base rules: `styles/main.css` L3875–5644
  - PvP Lobby, VS Screen, Winner Overlay, `#pvp-sf-hud` & `#pvp-loadout-dialog`: `styles/pvp.css` L1–2116
- **JS Controllers**:
  - Bag pointer drag-and-drop, HUD updates, cooldown rings, `syncSettingsUI`, button size (`small`/`medium`/`big`): `src/ui.js` L46–1502
  - Touch joystick/aim math, contextmenu block & listener setup: `src/game.js` L44–500
  - Modal rendering & event handlers: `src/dialogs.js` (dungeon/menu modals) & `src/pvpLobby.js` (PvP lobby & loadout modals)

## 2. Mobile WebView & Responsive Constraints
1. **Short-Phone Landscape Fit**: Mobile landscape viewports can be `360px–430px` tall. Always check `@media (max-height: 540px)` and `(pointer: coarse)` rules, and respect `--hud-auto-scale` so the top-right Minimap never overlaps the bottom-right Ultimate/Skill wheel.
2. **Touch Stick 1:1 Scaling**: When changing touch button sizes (`data-btn-size` / `--hud-auto-scale`), keep visual thumbstick radius synced with pointer drag radius in `src/game.js`.
3. **Android WebView Text Inputs**: Keep `autocomplete="off" autocorrect="off" spellcheck="false"` on hero/room `<input type="text">` elements to prevent reversed-character IME bugs on Android WebViews, and ensure focused inputs stay visible above the landscape virtual keyboard.
4. **Sync After Edits**: Always run `npm test; npm run sync` (use `;` on Windows PowerShell 5.1) so `www/` reflects `index.html` and `styles/main.css` updates.
