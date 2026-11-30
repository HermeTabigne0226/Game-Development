import { DEFAULT_LOADOUT, DIFFICULTIES, EQUIPMENT_SETS, HERO_CLASSES, RARITIES, RELICS, SPELLS } from "./data.js";
import { MAP_H, MAP_W } from "./dungeon.js";

export const TILE_SIZE = 32;
export const DEFAULT_MAX_INVENTORY = 20;
export const SAVE_KEY = "shattered_crown_meta_v1";
export const RUN_SAVE_KEY = "shattered_crown_run_v1";

export const canvas = document.getElementById("game-canvas");
export const ctx = canvas.getContext("2d");
canvas.width = MAP_W * TILE_SIZE;
canvas.height = MAP_H * TILE_SIZE;

export const portraitCanvas = document.getElementById("hero-portrait");
export const portraitCtx = portraitCanvas.getContext("2d");
export const mobilePortraitCanvas = document.getElementById("mobile-portrait");
export const mobilePortraitCtx = mobilePortraitCanvas ? mobilePortraitCanvas.getContext("2d") : null;
export const storyPortraitCanvas = document.getElementById("story-portrait");
export const storyPortraitCtx = storyPortraitCanvas.getContext("2d");

export const keys = new Set();
export const mouse = { x: null, y: null, inside: false, down: false };
export const touchMove = { x: 0, y: 0, active: false };
export const touchAim = { x: 0, y: 0, angle: 0, active: false };
export const camera = { x: 0, y: 0 };

export const runtime = {
  assets: {},
  animFrame: 0,
  animTimer: 0,
  lastFrameTime: 0,
  isCanvasVisible: true,
  meta: null,
  state: null,
  uiDirty: true,
};

export function loadMeta() {
  let loaded = null;
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (raw) loaded = JSON.parse(raw);
  } catch {}
  const base = {
    heroName: "Sir Aldric",
    difficulty: "normal",
    soulShards: 0,
    upgrades: { vitality: 0, might: 0, arcane: 0, provisions: 0 },
    soulForge: { relic_pouch: 0, gold_reserve: 0, forge_mastery: 0, scholar_tome: 0 },
    unlockedCodex: ["crown"],
    bestiary: {},
    runHistory: [],
    bestFloor: 1,
    endlessBestFloor: 0,
    victories: 0,
    lastSeenPatchVersion: "",
    settings: { sfxLevel: "high", musicLevel: "low", screenShake: true, showPerf: true, mobileButtonSize: "small", floatingText: "all", graphicsQuality: "high" },
  };
  if (!loaded || typeof loaded !== "object") return base;
  return {
    ...base,
    ...loaded,
    upgrades: { ...base.upgrades, ...(loaded.upgrades || {}) },
    soulForge: { ...base.soulForge, ...(loaded.soulForge || {}) },
    unlockedCodex: Array.isArray(loaded.unlockedCodex) ? loaded.unlockedCodex : ["crown"],
    bestiary: loaded.bestiary && typeof loaded.bestiary === "object" ? loaded.bestiary : {},
    runHistory: Array.isArray(loaded.runHistory) ? loaded.runHistory : [],
    settings: { ...base.settings, ...(loaded.settings || {}) },
  };
}

export function saveMeta(nextMeta = runtime.meta) {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(nextMeta));
  } catch {}
}

runtime.meta = loadMeta();

const HISTORY_DB_NAME = "shattered_crown_db";
const HISTORY_STORE = "run_history";

function openHistoryDb() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB unavailable"));
      return;
    }
    const req = indexedDB.open(HISTORY_DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(HISTORY_STORE)) {
        db.createObjectStore(HISTORY_STORE, { keyPath: "id", autoIncrement: true });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function saveRunToDb(runEntry) {
  try {
    const db = await openHistoryDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(HISTORY_STORE, "readwrite");
      tx.objectStore(HISTORY_STORE).add({ ...runEntry, createdAt: Date.now() });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {}
}

export async function loadRunHistoryFromDb() {
  try {
    const db = await openHistoryDb();
    const rows = await new Promise((resolve, reject) => {
      const tx = db.transaction(HISTORY_STORE, "readonly");
      const req = tx.objectStore(HISTORY_STORE).getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error);
    });
    if (rows.length > 0) {
      rows.sort((a, b) => (b.id || 0) - (a.id || 0));
      runtime.meta.runHistory = rows.slice(0, 50);
    } else if (Array.isArray(runtime.meta.runHistory) && runtime.meta.runHistory.length > 0) {
      // One-time migration of existing localStorage runs into IndexedDB
      const legacy = [...runtime.meta.runHistory].reverse();
      await new Promise((resolve, reject) => {
        const tx = db.transaction(HISTORY_STORE, "readwrite");
        const store = tx.objectStore(HISTORY_STORE);
        for (const r of legacy) store.add({ ...r, createdAt: Date.now() });
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    }
    db.close();
  } catch {}
  return runtime.meta.runHistory || [];
}

export function archiveAbandonedRun(saved) {
  if (!saved || !saved.player || saved.runEnded) return;
  const p = saved.player;
  const heroName = p.name || "Sir Aldric";
  const resolvedCls = p.heroClass === "paladin" ? "gilded" : p.heroClass;
  const clsName = HERO_CLASSES[resolvedCls]?.name || "Gilded Knight";
  const secs = Math.floor(saved.elapsed || 0);
  const mins = Math.floor(secs / 60);
  const rem = String(secs % 60).padStart(2, "0");
  const entry = {
    heroName,
    heroClass: clsName,
    level: p.level || 1,
    difficulty: saved.difficulty || "normal",
    floor: saved.floor || 1,
    isEndless: Boolean(saved.isEndless),
    kills: saved.kills || 0,
    gold: p.gold || 0,
    shards: 0,
    crownShards: (p.crownShards || []).filter(Boolean).length,
    time: `${mins}:${rem}`,
    victory: false,
    abandoned: true,
    date: new Date().toLocaleDateString(),
  };
  if (!Array.isArray(runtime.meta.runHistory)) runtime.meta.runHistory = [];
  runtime.meta.runHistory.unshift(entry);
  if (runtime.meta.runHistory.length > 50) runtime.meta.runHistory.length = 50;
  saveRunToDb(entry);
  saveMeta();
}

export function saveRun() {
  const s = runtime.state;
  if (!s || s.isPvp || s.runEnded || s.dyingTimer > 0 || !s.startedByUser) return;
  try {
    const snapshot = {
      floor: s.floor,
      difficulty: s.difficulty,
      isEndless: Boolean(s.isEndless),
      bossFightStarted: s.bossFightStarted,
      hasBossKey: s.hasBossKey,
      bossKeyDrop: s.bossKeyDrop,
      level: s.level,
      elapsed: s.elapsed,
      kills: s.kills,
      seenBosses: Array.from(s.seenBosses),
      shardsCollected: s.shardsCollected,
      spellCooldowns: s.spellCooldowns,
      player: s.player,
    };
    localStorage.setItem(RUN_SAVE_KEY, JSON.stringify(snapshot));
  } catch {}
}

export function loadSavedRun() {
  try {
    const raw = localStorage.getItem(RUN_SAVE_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw);
    if (!data || !data.level || !data.player) return null;
    return data;
  } catch {
    return null;
  }
}

export function clearSavedRun() {
  try {
    localStorage.removeItem(RUN_SAVE_KEY);
  } catch {}
}

export function isMobileLayout() {
  return true;
}

export function isTouchOnlyDevice() {
  return window.matchMedia("(pointer: coarse)").matches && !window.matchMedia("(any-pointer: fine)").matches;
}

export function clientToTile(clientX, clientY) {
  const rect = canvas.getBoundingClientRect();
  const px = ((clientX - rect.left) / rect.width) * canvas.width + camera.x;
  const py = ((clientY - rect.top) / rect.height) * canvas.height + camera.y;
  return { x: px / TILE_SIZE, y: py / TILE_SIZE };
}

export function getEnteredHeroName() {
  const input = document.getElementById("hero-name-input");
  const raw = input ? input.value.trim() : "";
  const name = raw || runtime.meta.heroName || "Sir Aldric";
  runtime.meta.heroName = name;
  saveMeta();
  return name;
}

export function getSelectedDifficulty() {
  const sel = document.getElementById("difficulty-select");
  const id = sel ? sel.value : runtime.meta.difficulty || "normal";
  runtime.meta.difficulty = DIFFICULTIES[id] ? id : "normal";
  saveMeta();
  return runtime.meta.difficulty;
}

export function getActiveSpells(player = runtime.state?.player) {
  const ids = Array.isArray(player?.loadout) && player.loadout.length === 4 ? player.loadout : DEFAULT_LOADOUT;
  return ids
    .map((id, idx) => {
      const sp = SPELLS.find((s) => s.id === id);
      return sp ? { ...sp, hotkey: String(idx + 1) } : null;
    })
    .filter(Boolean);
}

export function hasRelic(id, p = runtime.state?.player) {
  return Array.isArray(p?.relics) && p.relics.includes(id);
}

export function grantRandomRelic(p = runtime.state?.player) {
  if (!p) return null;
  if (!Array.isArray(p.relics)) p.relics = [];
  const cls = p.heroClass === "paladin" ? "gilded" : (p.heroClass || "gilded");
  const pool = Object.values(RELICS).filter((r) => !p.relics.includes(r.id) && (!r.classes || r.classes.includes(cls)));
  if (pool.length === 0) return null;
  const picked = pool[Math.floor(Math.random() * pool.length)];
  p.relics.push(picked.id);
  runtime.uiDirty = true;
  return picked;
}

export function getActiveSetBonuses(p = runtime.state?.player) {
  const counts = {};
  if (p?.equipment) {
    for (const item of Object.values(p.equipment)) {
      if (item?.setId) counts[item.setId] = (counts[item.setId] || 0) + 1;
    }
  }
  const totals = { atk: 0, def: 0, crit: 0, maxHp: 0, maxMp: 0, speed: 0 };
  const passives = new Set();
  const activeLabels = [];
  for (const [setId, count] of Object.entries(counts)) {
    const def = EQUIPMENT_SETS[setId];
    if (!def) continue;
    let best = null;
    for (const b of def.bonuses) {
      if (count >= b.count) {
        best = b;
        if (b.passiveId) passives.add(b.passiveId);
      }
    }
    if (best) {
      totals.atk += best.atk || 0;
      totals.def += best.def || 0;
      totals.crit += best.crit || 0;
      totals.maxHp += best.maxHp || 0;
      totals.maxMp += best.maxMp || 0;
      totals.speed += best.speed || 0;
      activeLabels.push({ name: def.name, color: def.color, count, label: best.label });
    }
  }
  return { counts, totals, passives, activeLabels };
}

export function getItemRarityEffect(item, heroClass = "gilded") {
  if (!item || !item.slot) return null;
  const rKey = getRarityKey(item);
  const tier = rKey === "legendary" ? 3 : rKey === "unique" ? 2 : rKey === "rare" ? 1 : 0;
  if (tier === 0) return null;

  const resolvedCls = heroClass === "paladin" ? "gilded" : heroClass;
  const isWeapon = item.slot === "weapon" || (item.slot === "subweapon" && item.subType !== "shield");
  if (isWeapon) {
    const chance = tier === 3 ? 0.45 : tier === 2 ? 0.35 : 0.25;
    const dmg = tier === 3 ? 8 : tier === 2 ? 5 : 3;
    const dur = tier === 3 ? 3.5 : 3.0;
    const isMage = resolvedCls === "mage" || item.weaponType === "wand" || item.subType === "tome";
    const isRanger = resolvedCls === "ranger" || item.weaponType === "bow" || item.subType === "quiver";
    const isReaver = resolvedCls === "reaver" || item.weaponType === "scythe" || item.subType === "chalice";
    const kind = isMage ? "burn" : "bleed";
    const name = isMage ? "Arcane Burn" : isReaver ? "Sanguine Bleed" : isRanger ? "Serrated Bleed" : "Bleed";
    return {
      kind,
      chance,
      dmg,
      dur,
      label: `${Math.round(chance * 100)}% on hit: ${name} (${dmg}/tick, ${dur}s)`,
    };
  }
  if (item.slot === "armor") {
    const dmgReducePct = tier === 3 ? 14 : tier === 2 ? 9 : 5;
    return { kind: "dmgReduce", value: dmgReducePct, label: `-${dmgReducePct}% Incoming Damage` };
  }
  if (item.slot === "helmet") {
    const flatBlock = tier === 3 ? 7 : tier === 2 ? 4 : 2;
    return { kind: "flatBlock", value: flatBlock, label: `+${flatBlock} Flat Damage Block` };
  }
  if (item.slot === "boots") {
    const dodgePct = tier === 3 ? 15 : tier === 2 ? 10 : 6;
    return { kind: "dodge", value: dodgePct, label: `${dodgePct}% Dodge Chance` };
  }
  if (item.slot === "subweapon" && item.subType === "shield") {
    const thornsPct = tier === 3 ? 30 : tier === 2 ? 20 : 12;
    return { kind: "thorns", value: thornsPct, label: `Reflects ${thornsPct}% Damage` };
  }
  if (item.slot === "ring") {
    const hpRegen = tier === 3 ? 4 : tier === 2 ? 2 : 1;
    return { kind: "hpRegen", value: hpRegen, label: `Regenerates +${hpRegen} HP / 2.4s` };
  }
  if (item.slot === "necklace") {
    const mpRegen = tier === 3 ? 4 : tier === 2 ? 2 : 1;
    return { kind: "mpRegen", value: mpRegen, label: `Regenerates +${mpRegen} MP / 2.4s` };
  }
  return null;
}

export function getPlayerStats(p = runtime.state?.player) {
  if (!p) {
    return {
      atk: 7, def: 2, crit: 10, maxHp: 42, maxMp: 20, moveSpeed: 4.5,
      setPassives: new Set(), dmgReducePct: 0, flatBlock: 0, dodgePct: 0,
      thornsPct: 0, itemHpRegen: 0, itemMpRegen: 0, onHitEffects: [],
    };
  }
  const resolvedId = p.heroClass === "paladin" ? "gilded" : p.heroClass;
  const cls = HERO_CLASSES[resolvedId] || HERO_CLASSES.gilded;
  const tempDefBonus = p.tempDef || 0;
  let atk = p.baseAtk + (p.tempAtk || 0);
  let def = p.baseDef + tempDefBonus;
  let crit = p.baseCrit;
  let bonusHp = 0;
  let bonusMp = 0;
  let speedBonus = cls.bonusSpeed || 0;
  let dmgReducePct = 0;
  let flatBlock = 0;
  let dodgePct = 0;
  let thornsPct = 0;
  let itemHpRegen = 0;
  let itemMpRegen = 0;
  const onHitEffects = [];

  for (const item of Object.values(p.equipment || {})) {
    if (!item) continue;
    atk += item.atk || 0;
    def += item.def || 0;
    crit += item.crit || 0;
    bonusHp += item.maxHp || 0;
    bonusMp += item.maxMp || 0;
    speedBonus += item.speed || 0;
    if (item.slot === "boots") speedBonus += 0.55;
    const rEff = getItemRarityEffect(item, p.heroClass);
    if (rEff) {
      if (rEff.kind === "dmgReduce") dmgReducePct += rEff.value;
      else if (rEff.kind === "flatBlock") flatBlock += rEff.value;
      else if (rEff.kind === "dodge") dodgePct += rEff.value;
      else if (rEff.kind === "thorns") thornsPct += rEff.value;
      else if (rEff.kind === "hpRegen") itemHpRegen += rEff.value;
      else if (rEff.kind === "mpRegen") itemMpRegen += rEff.value;
      else if (rEff.kind === "bleed" || rEff.kind === "burn") onHitEffects.push(rEff);
    }
  }

  const sets = getActiveSetBonuses(p);
  atk += sets.totals.atk;
  def += sets.totals.def;
  crit += sets.totals.crit;
  bonusHp += sets.totals.maxHp;
  bonusMp += sets.totals.maxMp;
  speedBonus += sets.totals.speed;

  if (hasRelic("greedy_idol", p)) {
    atk += Math.min(10, Math.floor((p.gold || 0) / 100));
  }
  if (hasRelic("windrunner_feather", p)) {
    speedBonus += 0.35;
    crit += 4;
  }
  if (hasRelic("crimson_chalice_relic", p)) {
    bonusHp += 12;
    crit += 3;
  }
  if (hasRelic("radiant_bulwark", p) && p.hp > (p.maxHp + bonusHp) * 0.5) {
    dmgReducePct = Math.min(55, dmgReducePct + 6);
  }

  const critCap = runtime.state?.isPvp ? 75 : 55;
  return {
    atk,
    def,
    crit: Math.min(critCap, crit),
    maxHp: p.maxHp + bonusHp,
    maxMp: p.maxMp + bonusMp,
    moveSpeed: 4.5 + speedBonus + (p.bonusSpeed || 0) + (p.hasteTimer > 0 ? (p.hasteBonus || 0.7) : 0),
    setPassives: sets.passives,
    dmgReducePct: Math.min(40, dmgReducePct),
    flatBlock,
    dodgePct: Math.min(35, dodgePct),
    thornsPct,
    itemHpRegen,
    itemMpRegen,
    onHitEffects,
  };
}

export function addLog(text, kind = "info") {
  const logEl = document.getElementById("combat-log");
  if (!logEl) return;
  const div = document.createElement("div");
  div.className = `log-entry ${kind}`;
  div.textContent = text;
  logEl.prepend(div);
  while (logEl.children.length > 60) logEl.removeChild(logEl.lastChild);
}

export function clearLog() {
  const logEl = document.getElementById("combat-log");
  if (logEl) logEl.innerHTML = "";
}

export function showFloorBanner(text) {
  const banner = document.getElementById("floor-banner");
  if (!banner) return;
  banner.textContent = text;
  banner.classList.add("visible");
  clearTimeout(showFloorBanner._t);
  showFloorBanner._t = setTimeout(() => banner.classList.remove("visible"), 2600);
}

export function addFloat(tx, ty, text, color = "#fff", kind = null) {
  const s = runtime.state;
  if (!s) return;
  const mode = runtime.meta?.settings?.floatingText || "all";
  if (mode === "off") return;
  const resolvedKind = kind || (/^[+-]?\d+!?$/.test(String(text).trim()) ? "damage" : "skill");
  if (mode === "damage" && resolvedKind !== "damage") return;
  if (s.floatingTexts.length >= 18) s.floatingTexts.shift();
  const x = tx * TILE_SIZE;
  let y = ty * TILE_SIZE - 10;
  for (let pass = 0; pass < 4; pass++) {
    if (s.floatingTexts.some((ft) => Math.abs(ft.x - x) < 64 && Math.abs(ft.y - y) < 14)) {
      y -= 15;
    } else {
      break;
    }
  }
  s.floatingTexts.push({
    x,
    y,
    vy: resolvedKind === "skill" ? -22 : -28,
    text,
    color,
    kind: resolvedKind,
    life: 0.78,
    maxLife: 0.78,
  });
}

export function spawnBurst(tx, ty, color, count = 10, speedScale = 1) {
  const s = runtime.state;
  if (!s) return;
  const cx = tx * TILE_SIZE;
  const cy = ty * TILE_SIZE;
  const q = runtime.meta.settings?.graphicsQuality || "high";
  const actualCount = q === "low" ? Math.max(2, Math.ceil(count * 0.35)) : q === "medium" ? Math.max(3, Math.ceil(count * 0.65)) : count;
  const maxParticles = q === "low" ? 28 : q === "medium" ? 52 : 80;
  if (s.particles.length >= maxParticles) {
    s.particles.splice(0, s.particles.length - maxParticles + Math.min(actualCount, 16));
  }
  for (let i = 0; i < actualCount; i++) {
    const ang = Math.random() * Math.PI * 2;
    const spd = (28 + Math.random() * 72) * speedScale;
    const life = 0.32 + Math.random() * 0.28;
    s.particles.push({
      x: cx,
      y: cy,
      vx: Math.cos(ang) * spd,
      vy: Math.sin(ang) * spd,
      color,
      size: 2 + Math.random() * 3,
      life,
      maxLife: life,
    });
  }
}

export function spawnRing(tx, ty, maxRadiusPx, color, duration = 0.35, { delay = 0, lineWidth = 2.5 } = {}) {
  const s = runtime.state;
  if (!s) return;
  if (s.rings.length >= 30) s.rings.shift();
  s.rings.push({
    x: tx * TILE_SIZE,
    y: ty * TILE_SIZE,
    radius: 4,
    maxRadius: maxRadiusPx,
    color,
    life: duration,
    maxLife: duration,
    delay,
    lineWidth,
  });
}

export function spawnGroundDecal(
  tx,
  ty,
  spriteKey,
  sizePx,
  duration = 0.65,
  { angle = 0, spin = 0, scaleStart = 1, scaleEnd = 1 } = {}
) {
  const s = runtime.state;
  if (!s) return;
  if (!Array.isArray(s.groundDecals)) s.groundDecals = [];
  if (s.groundDecals.length >= 24) s.groundDecals.shift();
  s.groundDecals.push({
    x: tx * TILE_SIZE,
    y: ty * TILE_SIZE,
    spriteKey,
    sizePx,
    life: duration,
    maxLife: duration,
    angle,
    spin,
    scaleStart,
    scaleEnd,
  });
}

export function spawnVfxAnim(
  tx,
  ty,
  sheetKey,
  sizePx = 64,
  duration = 0.55,
  { angle = 0, flipX = false, scaleStart = 1, scaleEnd = 1, anchorX = 0.5, anchorY = 0.5, alpha = 1, loops = 1, followTarget = null, followAim = false, offsetX = 0, offsetY = 0, filter = null } = {}
) {
  const s = runtime.state;
  if (!s) return;
  if (!Array.isArray(s.vfxAnims)) s.vfxAnims = [];
  const q = runtime.meta.settings?.graphicsQuality || "high";
  const maxVfx = q === "low" ? 12 : q === "medium" ? 20 : 32;
  if (s.vfxAnims.length >= maxVfx) s.vfxAnims.shift();
  s.vfxAnims.push({
    x: tx * TILE_SIZE,
    y: ty * TILE_SIZE,
    sheetKey,
    sizePx,
    life: duration,
    maxLife: duration,
    angle,
    flipX: Boolean(flipX),
    scaleStart,
    scaleEnd,
    anchorX,
    anchorY,
    alpha,
    loops,
    followTarget,
    followAim: Boolean(followAim),
    offsetX,
    offsetY,
    filter,
  });
}

export function getWeaponCategory(weapon) {
  if (!weapon) return null;
  if (weapon.weaponType === "bow") return "bow";
  if (weapon.weaponType === "wand" || weapon.weaponType === "staff") return "wand";
  return "melee";
}

export function getSubWeaponCategory(sub) {
  if (!sub) return null;
  if (sub.subType === "arrows") return "bow";
  if (sub.subType === "book") return "wand";
  return "melee";
}

export function isWeaponSubPairValid(weapon, sub) {
  if (!weapon || !sub) return true;
  return getWeaponCategory(weapon) === getSubWeaponCategory(sub);
}

export function getRequiredClassForItem(item) {
  if (!item || !item.slot) return null;
  if (item.slot === "ring" || item.slot === "necklace") return null;
  if (item.heroClass) return item.heroClass;
  if (item.weaponType === "wand" || item.weaponType === "staff" || item.subType === "book") return "mage";
  if (item.subType === "chalice" || item.setId === "reaver" || item.setId === "bloodmoon" || item.setId === "warlock") return "reaver";
  if (item.subType === "shield") return "gilded";
  if (item.weaponType === "melee") return "gilded";
  if (item.weaponType === "bow" || item.subType === "arrows") return "ranger";
  if (item.setId === "astral" || item.setId === "sunfire") return "mage";
  if (item.setId === "vanguard" || item.setId === "voidbreaker") return "gilded";
  if (item.setId === "ranger") return "ranger";
  return null;
}

export function isItemAllowedForClass(item, heroClass = runtime.state?.player?.heroClass) {
  const req = getRequiredClassForItem(item);
  if (!req) return true;
  const resolved = heroClass === "paladin" ? "gilded" : (heroClass || "gilded");
  return Array.isArray(req) ? req.includes(resolved) : req === resolved;
}

const RARITY_POWER_RANK = { common: 1, uncommon: 2, rare: 3, unique: 4, legendary: 5 };

function getRarityKey(item) {
  return (
    item?.rarity ||
    (item?.tier === 3 ? "legendary" : item?.tier === 2 ? "unique" : item?.setId ? "rare" : "common")
  );
}

export function isBetterEquipmentItem(item, p = runtime.state?.player) {
  if (!item || !item.slot || !p) return false;
  if (!isItemAllowedForClass(item, p.heroClass)) return false;
  if (item.slot === "subweapon" && p.equipment?.weapon && !isWeaponSubPairValid(p.equipment.weapon, item)) {
    return false;
  }
  const currentInSlot = p.equipment?.[item.slot] || null;
  if (!currentInSlot) return true;

  const nextEquipment = { ...p.equipment, [item.slot]: item };
  if (item.slot === "weapon" && nextEquipment.subweapon && !isWeaponSubPairValid(item, nextEquipment.subweapon)) {
    nextEquipment.subweapon = null;
  }
  const nextPlayer = { ...p, equipment: nextEquipment };
  const curStats = getPlayerStats(p);
  const nextStats = getPlayerStats(nextPlayer);
  const curSets = getActiveSetBonuses(p);
  const nextSets = getActiveSetBonuses(nextPlayer);

  const statScore = (st, sets, eqMap) => {
    let rarityScore = 0;
    for (const eq of Object.values(eqMap || {})) {
      if (!eq) continue;
      rarityScore += (RARITY_POWER_RANK[getRarityKey(eq)] || 1) * 14;
    }
    const setScore = (sets?.activeLabels?.length || 0) * 10 + (sets?.passives?.size || 0) * 14;
    return (
      (st.atk || 0) * 2.5 +
      (st.def || 0) * 2.4 +
      (st.crit || 0) * 1.25 +
      (st.maxHp || 0) * 0.55 +
      (st.maxMp || 0) * 0.5 +
      (st.moveSpeed || 4.5) * 12 +
      setScore +
      rarityScore
    );
  };
  return statScore(nextStats, nextSets, nextEquipment) > statScore(curStats, curSets, p.equipment) + 0.05;
}

export function getRarityInfo(item) {
  const key =
    item?.rarity ||
    (item?.tier === 3 ? "legendary" : item?.tier === 2 ? "unique" : item?.setId ? "rare" : "common");
  return RARITIES[key] || RARITIES.common;
}

export function getMaxInventory(p = runtime.state?.player) {
  return p?.maxInventory || DEFAULT_MAX_INVENTORY;
}

export function pruneEmptyShortcuts(p = runtime.state?.player) {
  if (!p || !Array.isArray(p.shortcuts)) return;
  for (let i = 0; i < p.shortcuts.length; i++) {
    const id = p.shortcuts[i];
    if (!id) continue;
    const found = p.inventory?.find((it) => it && it.id === id && (it.qty || 1) > 0);
    if (!found) p.shortcuts[i] = null;
  }
}

export function getDashMpCost() {
  return 0;
}

export function getDashCooldown(p = runtime.state?.player) {
  const discount = Math.min(2.4, Math.max(0, p?.dashCdDiscount || 0));
  return Math.max(3.6, 6.0 - discount);
}

export function isBlockedAt(tx, ty) {
  const s = runtime.state;
  if (!s?.level) return true;
  if (tx < 0 || ty < 0 || tx >= MAP_W || ty >= MAP_H) return true;
  if (s.level.grid[ty][tx] === 0) return true;
  return s.level.props.some((pr) => pr.solid && pr.x === tx && pr.y === ty);
}

export function distPointToSegment(px, py, ax, ay, bx, by) {
  const abx = bx - ax;
  const aby = by - ay;
  const abSq = abx * abx + aby * aby;
  if (abSq <= 0.00001) return Math.hypot(px - ax, py - ay);
  const t = Math.max(0, Math.min(1, ((px - ax) * abx + (py - ay) * aby) / abSq));
  return Math.hypot(px - (ax + abx * t), py - (ay + aby * t));
}

export function canOccupy(cx, cy, radius) {
  for (const [ox, oy] of [
    [-radius, -radius],
    [radius, -radius],
    [-radius, radius],
    [radius, radius],
  ]) {
    if (isBlockedAt(Math.floor(cx + ox), Math.floor(cy + oy))) return false;
  }
  return true;
}

export function moveWithSlide(entity, dx, dy, radius) {
  if (canOccupy(entity.x + dx, entity.y, radius)) entity.x += dx;
  if (canOccupy(entity.x, entity.y + dy, radius)) entity.y += dy;
}

export function addItemToInventory(itemTpl, qty = itemTpl?.qty || 1, { silentFull = false } = {}) {
  if (itemTpl?.grantGold) {
    const goldGain = itemTpl.grantGold * qty;
    const p = runtime.state.player;
    p.gold += goldGain;
    addFloat(p.x, p.y, `+${goldGain} GOLD`, "#fde047");
    addLog(`Found ${itemTpl.name}: converted into +${goldGain} Gold!`, "loot");
    runtime.uiDirty = true;
    return true;
  }
  const inv = runtime.state.player.inventory;
  const maxInv = getMaxInventory();
  if (itemTpl.type === "consumable") {
    const existing = inv.find((i) => i.id === itemTpl.id);
    if (existing) {
      existing.qty += qty;
      runtime.uiDirty = true;
      return true;
    }
  }
  if (inv.length >= maxInv) {
    if (!silentFull) {
      addLog("Inventory is full!", "info");
    }
    return false;
  }
  inv.push({ ...itemTpl, qty });
  runtime.uiDirty = true;
  return true;
}

export function spawnGroundItem(itemTpl, x, y, options = {}) {
  const s = runtime.state;
  if (!s?.level) return null;
  if (!Array.isArray(s.level.groundItems)) s.level.groundItems = [];
  const { requireLeave = false, fullMsgCd = 0, qty = itemTpl?.qty || 1 } = options;

  let spawnX = x;
  let spawnY = y;
  const existing = s.level.groundItems;
  if (existing.some((g) => Math.hypot(g.x - spawnX, g.y - spawnY) < 0.28)) {
    for (let attempt = 0; attempt < 8; attempt++) {
      const ang = (attempt / 8) * Math.PI * 2;
      const nx = x + Math.cos(ang) * 0.34;
      const ny = y + Math.sin(ang) * 0.34;
      if (canOccupy(nx, ny, 0.16) && !existing.some((g) => Math.hypot(g.x - nx, g.y - ny) < 0.25)) {
        spawnX = nx;
        spawnY = ny;
        break;
      }
    }
  }

  const entry = {
    uid: `gi_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    item: { ...itemTpl, qty },
    x: spawnX,
    y: spawnY,
    requireLeave: Boolean(requireLeave),
    fullMsgCd,
    bobPhase: Math.random() * Math.PI * 2,
  };
  s.level.groundItems.push(entry);
  return entry;
}

export function giveOrDropItem(itemTpl, x, y, options = {}) {
  const qty = options.qty || itemTpl?.qty || 1;
  if (addItemToInventory(itemTpl, qty, { silentFull: true })) {
    return true;
  }
  spawnGroundItem(itemTpl, x, y, {
    requireLeave: Boolean(options.requireLeave),
    fullMsgCd: 1.8,
    qty,
  });
  return false;
}

export function dropInventoryItem(index, amount = 1) {
  const s = runtime.state;
  if (!s || s.runEnded || s.dyingTimer > 0) return;
  const p = s.player;
  const inv = p.inventory;
  const item = inv[index];
  if (!item) return;

  const currentQty = item.qty || 1;
  const dropQty = Math.min(Math.max(1, amount), currentQty);
  const dropped = { ...item, qty: dropQty };

  if (currentQty > dropQty) {
    item.qty = currentQty - dropQty;
  } else {
    inv.splice(index, 1);
  }

  spawnGroundItem(dropped, p.x, p.y, { requireLeave: true, qty: dropQty });
  const label = dropQty > 1 ? `${dropped.name} (x${dropQty})` : dropped.name;
  addFloat(p.x, p.y - 0.3, `Dropped ${label}`, "#cbd5e1");
  addLog(`Dropped ${label} on the ground.`, "info");
  runtime.uiDirty = true;
  saveRun();
}
