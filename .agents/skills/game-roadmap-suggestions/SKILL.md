---
name: game-roadmap-suggestions
description: >-
  Persistent feature roadmap and saved improvement suggestions for Chronicles of the Shattered Crown.
  Activate whenever the user asks for game suggestions, next feature ideas, roadmap items,
  or wants to recall previous suggestions and add new ones.
---

# Chronicles of the Shattered Crown — Saved Game Suggestions

When the user asks for suggestions for the game:
1. Present the **Pending Saved Suggestions** below (noting what is already completed).
2. Check `GAME_VERSION` and recent `PATCH_NOTES` in `src/data.js` so you don't suggest anything already implemented.
3. Add **fresh, new suggestions** tailored to the current state of the game, and update this file whenever the user asks to save new ones or marks items done.

---

## Pending Saved Suggestions (from v.1.3.2.8 Beta)

### 1. Gameplay & Replayability
- **Add a 4th Hero Class (e.g., Shadow Rogue / Necromancer / Paladin Return):**
  `HERO_CLASSES` (`src/data.js:647-702`) currently has 3 classes (`Arcane Archmage`, `Gilded Knight`, `Sylvan Ranger`). Adding a fast melee assassin (bleed/backstab/clone) or a summoner/support hybrid would round out both PvE builds and PvP matchups.
- **Daily / Seeded Runs or Challenge Modifiers:**
  Adding optional run modifiers (e.g., *Glass Cannon*, *Double Elites*, *No Potions / High Lifesteal*) or a **Daily Seeded Dungeon** with a local/PvP-server leaderboard would give players a strong reason to replay after clearing Act IV.
- **Boss Rush / Practice Arena Mode:**
  Since there are already 4 Act bosses with 2-phase cinematics (`royal_goblin`, `foundry_executioner`, `void_king`, `mirror_self`) and arena building in `src/pvp.js`, a **Boss Rush** mode (fight all 4 bosses back-to-back with preset or carried-over gear) would be relatively lightweight to build and great for testing builds.

### 2. 1v1 PvP & Multiplayer
- **Bot / AI Sparring Opponent in PvP:**
  When no human opponent is online or on LAN, letting players queue against an AI-controlled hero (reusing the `mirror_self` smart-combo AI logic) lets them practice PvP loadouts, test class balance, and enjoy the VS screen / `#pvp-sf-hud` solo.
- **Best-of-3 / Rematch Flow & PvP Match Stats:**
  Adding a quick **Rematch** button on `#pvp-match-overlay` plus post-match stats (Damage Dealt, Crits Landed, Skills Hit, Accuracy) makes 1v1 sessions much stickier without returning to the lobby every round.
- **2v2 or Co-op Boss Raid (Longer-term):**
  Since `server.js` already handles WebSocket rooms and state sync, a 2-player co-op dungeon or co-op Boss Rush would be a huge draw for LAN/mobile play.

### 3. UX, Onboarding & Juice
- **Quick-Start Tutorial / Practice Dummy Room:**
  With channeled skills, directional attack wheels, class passives (every 3rd hit, crit CD reduction), and dash perks, new players—especially on mobile—would benefit from a 30-second interactive **Training Yard** (or target dummy in Sanctum) to test skills before entering Act I.
- **Build Loadout Presets / Favorite Skills:**
  Players who switch between PvE and PvP (or different acts) could save 2–3 skill/equipment presets per class instead of re-equipping manually.
- **Combat Feel & Accessibility Options:**
  Small toggles in Settings like **Screen Shake Intensity**, **Damage Number Size / Compact Mode** (e.g., `1.2k` during Endless), and **Auto-Pickup Gold/Potions** go a long way on mobile screens.

---

## Completed Suggestions
- **4. Engineering & Stability — Automated Logic Tests Beyond Syntax Checks** *(Completed in v.1.3.2.8 Beta)*:
  Added `node:test` suites in `tests/state.test.mjs`, `tests/combat.test.mjs`, and `tests/pvp-server.test.mjs` wired into `npm test`.
