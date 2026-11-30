---
name: codebase-map
description: >-
  Fast file, export, DOM modal, and CSS section map for Chronicles of the Shattered Crown.
  Use before searching or reading large files (src/data.js, src/dialogs.js, src/pvpLobby.js,
  styles/main.css, styles/pvp.css, src/combat.js, src/pvp.js, src/renderer.js, src/world.js, index.html)
  to jump directly to exact line ranges.
---

# Codebase Map & Line-Range Navigator

Use this skill to jump directly to the right file and line range instead of grepping or reading multi-thousand-line files.

## Live Line Numbers (When Files Have Shifted)
Run the zero-dependency landmark indexer for exact current line numbers:
```powershell
node .agents/skills/codebase-map/scripts/find-landmarks.js styles/main.css styles/pvp.css src/dialogs.js src/pvpLobby.js
```

## Module Ownership Summary
| File | ~Lines | Owns |
| :--- | :--- | :--- |
| `index.html` | 1,440 | Overlays (`#studio-intro`, `#loading-screen`, `#pvp-vs-screen`, `#pvp-match-overlay`, `#main-menu`), 3-col HUD, `#pvp-sf-hud`, all `<dialog>` modals |
| `styles/main.css` | 5,645 | CSS variables (`:root`), desktop 3-col layout, mobile landscape HUD (`--hud-auto-scale`), bag drag/paperdoll, `#main-menu`, dungeon modals & responsive breakpoints |
| `styles/pvp.css` | 2,115 | PvP lobby modal (`.pvp-card`, LAN/Online tabs, map cards, room setup), VS matchup screen (`.pvp-vs-screen`), winner overlay (`.pvp-match-overlay`), `#pvp-sf-hud`, `#pvp-loadout-dialog` |
| `src/game.js` | 1,100 | Bootstrap, keyboard/mouse/touch joysticks, contextmenu block, button listeners, main `requestAnimationFrame` loop, APK updater |
| `src/state.js` | 850 | `runtime`, `SAVE_KEY` / `RUN_SAVE_KEY` (`localStorage`), camera, stat calculation, inventory helpers |
| `src/data.js` | 2,985 | `GAME_VERSION`, `PATCH_NOTES`, `DIFFICULTIES`, `HERO_CLASSES`, `ACTS`, `SPELLS`, `RELICS`, `ELITE_AFFIXES`, `ITEMS`, `EQUIPMENT_SETS`, `ENEMIES`, `META_UPGRADES`, `SOUL_FORGE_UPGRADES`, `LORE_CODEX`, `NPC_ENCOUNTERS`, `SHRINE_ENCOUNTERS` |
| `src/combat.js` | 2,070 | `damageEnemy`, `handleBossDefeated`, `performMeleeAttack`, `performDash`, `castSpell`, `stunPlayer`, `hurtPlayer`, `endRun` |
| `src/world.js` | 2,355 | `createNewRun`, `restoreRun`, `descendFloor`, `enterEndlessMode`, `interactProp`, `updateSimulation` |
| `src/enemyAI.js` | 1,150 | Dungeon enemy + Act boss behaviors, telegraphs, projectiles |
| `src/dungeon.js` | 670 | Procedural room/corridor generator, `MAP_W`/`MAP_H`, props/spawns |
| `src/renderer.js` | 2,345 | 2D Canvas `renderFrame`, tile/prop/entity/projectile/VFX drawing, `drawEntityChargesAndAuras`, `renderMinimap` |
| `src/ui.js` | 1,500 | Pointer bag/equip/shortcut drag-drop (`attachBagDragSource`), `buildSpellButtons`, `updateCooldownUI`, `updateUI`, `updateRoomAndBossHUD`, `updatePerfHUD`, `syncSettingsUI`, `showMainMenu`/`hideMainMenu` |
| `src/dialogs.js` | 2,355 | Inventory/item modal, skill upgrade, shop, confirm, forge, shrine, story/NPC, stairs, sanctum, codex, patch notes, hero & loadout wizard |
| `src/pvpLobby.js` | 1,235 | `openPvpDialog`, `openPvpLoadoutDialog` — Online/LAN connection UI, Phone LAN host controls, map thumbnail/splash picker, lobby browser, 1v1 room setup & Ready countdown |
| `src/pvp.js` | 2,180 | `PVP_MAPS`, `buildPvpArenaLevel`, `buildBalancedPvpPlayer`, `PvpNetworkClient` (`pvpNet`), VS screen, round lifecycle, remote sync/hit handling |
| `server.js` | 985 | Static dev/relay HTTP server + pure-Node RFC 6455 WebSocket (`/ws`) + UDP LAN discovery (`8081`) |
| `src/assets.js` / `src/audio.js` | ~275 / ~405 | Image/sprite manifest loader & WebAudio synth/BGM |

## Key Section Landmarks
- **`src/data.js`**: `GAME_VERSION`/`PATCH_NOTES` (L3–593), `HERO_CLASSES` (L600–656), `SPELLS` (L701–1266), `RELICS` & `ELITE_AFFIXES` (L1275–1368), `ITEMS` & `EQUIPMENT_SETS` (L1432–2592), `ENEMIES` (L2593–2801), Meta/Codex/NPC/Shrines (L2802–2986).
- **`src/ui.js`**: Bag pointer drag-and-drop (L46–305), `ensureInvToolbarWired` (L306–406), `buildSpellButtons`/`updateCooldownUI` (L407–640), `renderShortcuts`/`updateUI` (L641–1165), `updateRoomAndBossHUD` (L1166–1359), `updatePerfHUD`/`syncSettingsUI`/Main Menu (L1360–1502).
- **`src/dialogs.js`**: Inventory/Shortcuts (L64–539), Skill/Shop/Confirm/Forge/Shrine/Story/Stairs (L540–1852), Sanctum/Codex/PatchNotes (L1853–2187), Hero & Loadout Wizard (L2188–2354).
- **`src/pvpLobby.js`**: `openPvpDialog` (L36–1126): LAN/Online sync (L150–247), Hero & map pickers (L248–444), `renderPvpUI` room/lobby state (L445–1126), `openPvpLoadoutDialog` (L1127–1236).
- **`styles/main.css`**: `:root` & Top Bar (L1–191), Mobile HUD, Bag/Paperdoll/Shortcuts & Touch Controls (L365–2031), Hero/Equipment/Canvas/Action Bar (L2032–2623), Hero & Loadout Modals (L2836–3210), Loading & `#main-menu` (L3211–3874), Settings/Inventory/Forge/Dialogs & responsive rules (L3875–5644).
- **`styles/pvp.css`**: Lobby & Room UI `.pvp-card` + mobile `@media` (L1–1295), Countdown/VS Screen/Winner Overlay (L1296–1547), `#pvp-sf-hud` & `body.pvp-active` (L1548–1865), `#pvp-loadout-dialog` (L1866–2116).
