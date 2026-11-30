import { drawSheetFrame } from "./assets.js";
import { getAimAngle } from "./combat.js";
import { NPC_ENCOUNTERS } from "./data.js";
import { MAP_H, MAP_W, TILE } from "./dungeon.js";
import {
  camera,
  canvas,
  ctx,
  getRarityInfo,
  getWeaponCategory,
  isMobileLayout,
  mobilePortraitCtx,
  mouse,
  portraitCtx,
  runtime,
  TILE_SIZE,
  touchAim,
} from "./state.js";
import { syncPvpIntroTimer } from "./pvp.js";
import { updateSimulation } from "./world.js";

export const renderHooks = {
  updateCooldownUI: null,
  updateUI: null,
};

const VFX_SHEET_META = {
  vfx_arcane_beam: { fw: 168, fh: 64, cols: 8, frames: 8 },
  vfx_arcane_orb: { fw: 128, fh: 52, cols: 8, frames: 27 },
  vfx_blink_dash: { fw: 128, fh: 48, cols: 8, frames: 22 },
  vfx_mana_shield: { fw: 80, fh: 76, cols: 8, frames: 20 },
  vfx_fireball_impact: { fw: 96, fh: 64, cols: 8, frames: 15 },
  vfx_meteor_strike: { fw: 96, fh: 96, cols: 8, frames: 26 },
  vfx_chain_lightning: { fw: 180, fh: 72, cols: 8, frames: 14 },
  vfx_fireball_flight: { fw: 72, fh: 32, cols: 6, frames: 6 },
  vfx_ice_shard: { fw: 112, fh: 48, cols: 8, frames: 19 },
  vfx_lightning_bolt: { fw: 72, fh: 32, cols: 8, frames: 10 },
  vfx_holy_lance: { fw: 72, fh: 28, cols: 8, frames: 8 },
  vfx_magic_missile: { fw: 156, fh: 60, cols: 8, frames: 28 },
  vfx_arcane_burst: { fw: 72, fh: 72, cols: 8, frames: 20 },
  vfx_pyro_beam: { fw: 128, fh: 48, cols: 8, frames: 16 },
  vfx_inferno_pillar: { fw: 48, fh: 80, cols: 8, frames: 16 },
  vfx_glacial_blizzard: { fw: 80, fh: 56, cols: 8, frames: 16 },
  vfx_freeze_encase: { fw: 56, fh: 64, cols: 8, frames: 20 },
  vfx_fire_explosion: { fw: 64, fh: 64, cols: 4, frames: 16 },
  vfx_void_rift: { fw: 64, fh: 94, cols: 8, frames: 24 },
  vfx_storm_field: { fw: 124, fh: 129, cols: 8, frames: 24 },
  vfx_thunderclap: { fw: 128, fh: 112, cols: 8, frames: 11 },
  vfx_gravity_well: { fw: 112, fh: 100, cols: 8, frames: 24 },
  vfx_thorn_shot: { fw: 64, fh: 28, cols: 8, frames: 8 },
  vfx_vine_snare: { fw: 56, fh: 56, cols: 8, frames: 19 },
  vfx_leaf_storm: { fw: 80, fh: 56, cols: 8, frames: 18 },
  vfx_water_bolt: { fw: 56, fh: 28, cols: 8, frames: 6 },
  vfx_lightning_impact: { fw: 64, fh: 64, cols: 8, frames: 12 },
  vfx_holy_impact: { fw: 72, fh: 72, cols: 8, frames: 17 },
  vfx_water_impact: { fw: 72, fh: 52, cols: 8, frames: 18 },
  vfx_thorn_impact: { fw: 64, fh: 40, cols: 8, frames: 17 },
  vfx_frost_explosion: { fw: 136, fh: 104, cols: 8, frames: 25 },
  vfx_ground_slam: { fw: 128, fh: 64, cols: 8, frames: 19 },
  vfx_sonic_boom: { fw: 128, fh: 96, cols: 8, frames: 16 },
  vfx_greatsword_sweep: { fw: 104, fh: 64, cols: 8, frames: 15 },
  vfx_quickdraw_slash: { fw: 104, fh: 64, cols: 8, frames: 11 },
  vfx_sword_combo: { fw: 104, fh: 64, cols: 8, frames: 14 },
  vfx_holy_sword_fall: { fw: 104, fh: 112, cols: 8, frames: 14 },
  vfx_shield_bubble: { fw: 72, fh: 88, cols: 8, frames: 16 },
  vfx_shadow_step: { fw: 96, fh: 60, cols: 8, frames: 22 },
  vfx_shadow_spikes: { fw: 136, fh: 64, cols: 8, frames: 22 },
  vfx_soul_drain: { fw: 96, fh: 48, cols: 8, frames: 23 },
  vfx_holy_smite: { fw: 80, fh: 120, cols: 8, frames: 14 },
  vfx_holy_heal: { fw: 64, fh: 96, cols: 8, frames: 21 },
  vfx_spin_slash: { fw: 120, fh: 72, cols: 8, frames: 14 },
  vfx_spear_thrust: { fw: 72, fh: 32, cols: 8, frames: 10 },
  vfx_shockwave_ring: { fw: 120, fh: 52, cols: 8, frames: 16 },
  vfx_air_burst: { fw: 112, fh: 74, cols: 8, frames: 17 },
  vfx_wind_blade: { fw: 96, fh: 44, cols: 8, frames: 16 },
  vfx_bloom_heal: { fw: 56, fh: 64, cols: 8, frames: 22 },
  vfx_arrow_flight: { fw: 51, fh: 15, cols: 8, frames: 8 },
  vfx_arrow_impact: { fw: 64, fh: 32, cols: 8, frames: 17 },
  vfx_divine_beam: { fw: 48, fh: 96, cols: 8, frames: 19 },
  vfx_holy_nova: { fw: 128, fh: 108, cols: 8, frames: 25 },
  vfx_rapier_flurry: { fw: 64, fh: 48, cols: 8, frames: 16 },
  vfx_regen_aura: { fw: 48, fh: 64, cols: 8, frames: 16 },
  vfx_power_up_aura: { fw: 56, fh: 56, cols: 8, frames: 14 },
  vfx_poisoned_aura: { fw: 64, fh: 80, cols: 8, frames: 18 },
  vfx_piercing_lance: { fw: 72, fh: 28, cols: 8, frames: 8 },
  vfx_poison_dart: { fw: 96, fh: 40, cols: 8, frames: 18 },
  vfx_electrified_aura: { fw: 48, fh: 56, cols: 8, frames: 14 },
  vfx_magic_motes: { fw: 64, fh: 64, cols: 8, frames: 24 },
  ambient_crystal_glow: { fw: 32, fh: 40, cols: 8, frames: 24 },
  ambient_rising_embers: { fw: 64, fh: 96, cols: 8, frames: 30 },
  ambient_dust_motes: { fw: 96, fh: 96, cols: 8, frames: 32 },
  vfx_reaver_sanguine_reap: { fw: 128, fh: 128, cols: 4, frames: 4 },
  vfx_reaver_blood_lance: { fw: 128, fh: 128, cols: 4, frames: 4 },
  vfx_reaver_crimson_vortex: { fw: 48, fh: 80, cols: 8, frames: 16 },
  vfx_reaver_sanguine_chains: { fw: 128, fh: 128, cols: 4, frames: 4 },
  vfx_reaver_pact_chalice: { fw: 40, fh: 48, cols: 8, frames: 13 },
  vfx_reaver_hematic_shroud: { fw: 128, fh: 128, cols: 32, frames: 32 },
  vfx_reaver_shroud_ground: { fw: 128, fh: 128, cols: 32, frames: 32 },
  vfx_reaver_shroud_behind: { fw: 128, fh: 128, cols: 32, frames: 32 },
  vfx_reaver_shroud_front: { fw: 128, fh: 128, cols: 32, frames: 32 },
  vfx_reaver_shroud_glow: { fw: 128, fh: 128, cols: 32, frames: 32 },
  vfx_blood_splat: { fw: 128, fh: 120, cols: 8, frames: 16 },
  vfx_bleeding: { fw: 40, fh: 56, cols: 8, frames: 20 },
  vfx_reaver_crimson_eclipse: { fw: 128, fh: 128, cols: 16, frames: 36 },
  vfx_blood_ritual_circle: { fw: 128, fh: 128, cols: 32, frames: 32 },
  vfx_bat_swarm: { fw: 128, fh: 128, cols: 28, frames: 28 },
  vfx_reaver_feast_warlock: { fw: 128, fh: 128, cols: 4, frames: 4 },
  vfx_dark_1: { fw: 40, fh: 32, cols: 10, frames: 20 },
  vfx_dark_2: { fw: 48, fh: 64, cols: 16, frames: 16 },
  vfx_reaver_slash_1: { fw: 96, fh: 92, cols: 8, frames: 16 },
  vfx_reaver_slash_2: { fw: 120, fh: 72, cols: 8, frames: 14 },
  vfx_reaver_slash_3: { fw: 96, fh: 92, cols: 8, frames: 16 },
  vfx_reaver_wave: { fw: 128, fh: 128, cols: 5, frames: 9 },
  vfx_reaver_chain_lash: { fw: 96, fh: 40, cols: 8, frames: 8 },
  vfx_reaver_chain_bind: { fw: 64, fh: 56, cols: 8, frames: 21 },
  vfx_doom_mark: { fw: 44, fh: 67, cols: 8, frames: 20 },
  vfx_reaver_blood_vfx1: { fw: 128, fh: 128, cols: 5, frames: 10 },
  vfx_reaver_blood_vfx2: { fw: 128, fh: 128, cols: 12, frames: 12 },
  vfx_reaver_blood_vfx3: { fw: 128, fh: 128, cols: 4, frames: 4 },
  vfx_reaver_blood_vfx4: { fw: 128, fh: 128, cols: 5, frames: 10 },
  vfx_reaver_blood_loop: { fw: 128, fh: 128, cols: 5, frames: 5 },
  vfx_reaver_new_vfx1_start: { fw: 128, fh: 128, cols: 8, frames: 8 },
  vfx_reaver_new_vfx1_end: { fw: 128, fh: 128, cols: 6, frames: 6 },
  vfx_reaver_hw_1: { fw: 128, fh: 128, cols: 5, frames: 7 },
  vfx_reaver_hw_2: { fw: 256, fh: 128, cols: 6, frames: 27 },
  vfx_reaver_hw_3: { fw: 256, fh: 128, cols: 4, frames: 8 },
  vfx_reaver_hw_4: { fw: 256, fh: 128, cols: 5, frames: 5 },
  vfx_reaver_hw_5: { fw: 256, fh: 128, cols: 5, frames: 5 },
  vfx_reaver_hw_6: { fw: 256, fh: 128, cols: 4, frames: 9 },
  vfx_reaver_hw_7: { fw: 128, fh: 128, cols: 6, frames: 6 },
};

const PROJ_SHEET_MAP = {
  magic_missile: { key: "vfx_magic_missile", dw: 44, dh: 20 },
  fireball: { key: "vfx_fireball_flight", dw: 40, dh: 18 },
  ice_shard: { key: "vfx_ice_shard", dw: 44, dh: 20 },
  frost_orb: { key: "vfx_ice_shard", dw: 44, dh: 20 },
  lightning_bolt: { key: "vfx_lightning_bolt", dw: 42, dh: 18 },
  holy_lance: { key: "vfx_holy_lance", dw: 44, dh: 18 },
  sun_orb: { key: "vfx_holy_lance", dw: 44, dh: 18 },
  water_bolt: { key: "vfx_water_bolt", dw: 38, dh: 18 },
  arcane_orb: { key: "vfx_arcane_orb", dw: 48, dh: 22 },
  void_orb: { key: "vfx_arcane_orb", dw: 48, dh: 22 },
  thorn_shot: { key: "vfx_poison_dart", dw: 46, dh: 19 },
  arrow_volley: { key: "vfx_arrow_flight", dw: 36, dh: 12 },
  piercing_shot: { key: "vfx_piercing_lance", dw: 54, dh: 21 },
  blood_wave: { key: "vfx_reaver_wave", dw: 74, dh: 74, filter: "sepia(1) saturate(8) hue-rotate(-48deg) brightness(0.95) contrast(1.25)" },
  blood_wraith: { key: "vfx_doom_mark", dw: 36, dh: 54, filter: "sepia(1) saturate(8) hue-rotate(-48deg) brightness(1.0) contrast(1.2)" },
};

let cachedTorchGlow = null;
function getTorchGlowCanvas() {
  if (cachedTorchGlow) return cachedTorchGlow;
  const c = document.createElement("canvas");
  c.width = 92;
  c.height = 92;
  const gctx = c.getContext("2d");
  const grad = gctx.createRadialGradient(46, 46, 2, 46, 46, 46);
  grad.addColorStop(0, "rgba(251, 146, 60, 1)");
  grad.addColorStop(1, "rgba(251, 146, 60, 0)");
  gctx.fillStyle = grad;
  gctx.fillRect(0, 0, 92, 92);
  cachedTorchGlow = c;
  return c;
}

let cachedStormGlow = null;
function getStormGlowCanvas() {
  if (cachedStormGlow) return cachedStormGlow;
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 128;
  const gctx = c.getContext("2d");
  const grad = gctx.createRadialGradient(64, 64, 6, 64, 64, 64);
  grad.addColorStop(0, "rgba(250, 204, 21, 0.16)");
  grad.addColorStop(0.75, "rgba(250, 204, 21, 0.08)");
  grad.addColorStop(1, "rgba(250, 204, 21, 0.02)");
  gctx.fillStyle = grad;
  gctx.fillRect(0, 0, 128, 128);
  cachedStormGlow = c;
  return c;
}

function drawGridVfxFrame(targetCtx, sheet, meta, frameIdx, dx, dy, dw, dh) {
  if (!sheet || !meta) return;
  const f = ((frameIdx % meta.frames) + meta.frames) % meta.frames;
  const col = f % meta.cols;
  const row = Math.floor(f / meta.cols);
  targetCtx.drawImage(sheet, col * meta.fw, row * meta.fh, meta.fw, meta.fh, dx, dy, dw, dh);
}

export function render(ts) {
  requestAnimationFrame(render);
  if (document.hidden) {
    runtime.lastFrameTime = 0;
    return;
  }
  if (!runtime.state || !runtime.state.level || !runtime.state.player) return;
  try {
    renderFrame(ts);
  } catch (err) {
    console.error("Frame error:", err);
  }
}

let perfFrames = 0;
let perfAccum = 0;
let lastCooldownUiTs = 0;
let lastMenuBgRenderTs = 0;

export function renderFrame(ts) {
  const s = runtime.state;
  const assets = runtime.assets;
  if (!runtime.lastFrameTime) runtime.lastFrameTime = ts;
  const rawDt = (ts - runtime.lastFrameTime) / 1000;
  runtime.lastFrameTime = ts;
  const dt = Math.min(0.05, Math.max(0, rawDt));

  if (rawDt > 0 && rawDt < 0.5) {
    perfFrames += 1;
    perfAccum += rawDt;
    if (perfAccum >= 0.45) {
      runtime.perfFps = Math.round(perfFrames / perfAccum);
      perfFrames = 0;
      perfAccum = 0;
      if (renderHooks.updatePerfHUD) renderHooks.updatePerfHUD();
    }
  }

  if (s.isPvp && (s.pvpIntroTimer || 0) > 0) {
    syncPvpIntroTimer(s);
  }
  const menuOpen = !document.getElementById("main-menu").hidden || !document.getElementById("loading-screen").hidden;
  const modalOpen = Boolean(document.querySelector("dialog[open]")) || menuOpen;
  const canSimulate = s.isPvp ? (!menuOpen && (!s.runEnded || s.pvpRoundEnded)) : (!modalOpen && runtime.isCanvasVisible && !document.hidden);
  if (canSimulate) {
    runtime.animTimer += dt;
    if (runtime.animTimer >= 0.095) {
      runtime.animFrame = (runtime.animFrame + 1) % 24;
      runtime.animTimer -= 0.095;
    }
    updateSimulation(dt);
    if (renderHooks.updateCooldownUI && (runtime.uiDirty || ts - lastCooldownUiTs >= 75)) {
      lastCooldownUiTs = ts;
      renderHooks.updateCooldownUI();
    }
    if (runtime.uiDirty && renderHooks.updateUI) renderHooks.updateUI();
  }

  // Skip heavy 60fps canvas redraws while Main Menu or Loading Screen covers the viewport
  if (menuOpen && !s.isPvp) {
    if (ts - lastMenuBgRenderTs < 500) return;
    lastMenuBgRenderTs = ts;
  }

  if (isMobileLayout()) {
    const vw = window.innerWidth || 800;
    const vh = window.innerHeight || 360;
    const targetH = 340;
    const targetW = Math.max(420, Math.round(targetH * (vw / vh)));
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }
    let focusX = s.player.x * TILE_SIZE;
    let focusY = s.player.y * TILE_SIZE;
    if (s.camReveal) {
      const cr = s.camReveal;
      const elapsed = cr.duration - cr.timer;
      let blend = 1;
      if (elapsed < 0.5) blend = elapsed / 0.5;
      else if (cr.timer < 0.5) blend = Math.max(0, cr.timer / 0.5);
      focusX = focusX + (cr.targetX * TILE_SIZE - focusX) * blend;
      focusY = focusY + (cr.targetY * TILE_SIZE - focusY) * blend;
    }
    camera.x = focusX - canvas.width / 2;
    camera.y = focusY - canvas.height / 2;
  } else {
    const fullW = MAP_W * TILE_SIZE;
    const fullH = MAP_H * TILE_SIZE;
    if (canvas.width !== fullW || canvas.height !== fullH) {
      canvas.width = fullW;
      canvas.height = fullH;
    }
    camera.x = 0;
    camera.y = 0;
  }

  ctx.imageSmoothingEnabled = false;
  ctx.fillStyle = "#06080d";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.save();
  ctx.translate(-Math.round(camera.x), -Math.round(camera.y));
  const shakeEnabled = runtime.meta.settings?.screenShake !== false;
  if (shakeEnabled && s.shake > 0.2) {
    ctx.translate((Math.random() - 0.5) * s.shake * 2, (Math.random() - 0.5) * s.shake * 2);
  }

  const lvl = s.level;
  let actTileKey = lvl.act?.tileSheet;
  if (lvl.act?.id === 4 || actTileKey === "act4_tiles") {
    const hc = s.player?.heroClass;
    actTileKey = hc === "mage" ? "act4_purple_arcane" : hc === "ranger" ? "act4_green_sylvan" : "act4_fire_knight";
  }
  const tilesImg = (actTileKey && assets[actTileKey]) || (lvl.act?.tileSheet && assets[lvl.act.tileSheet]) || assets.dungeon_tiles;
  const animFrame = runtime.animFrame;

  const minTX = Math.max(0, Math.floor(camera.x / TILE_SIZE) - 1);
  const maxTX = Math.min(MAP_W - 1, Math.ceil((camera.x + canvas.width) / TILE_SIZE) + 1);
  const minTY = Math.max(0, Math.floor(camera.y / TILE_SIZE) - 1);
  const maxTY = Math.min(MAP_H - 1, Math.ceil((camera.y + canvas.height) / TILE_SIZE) + 1);
  const viewMinX = camera.x - 64;
  const viewMaxX = camera.x + canvas.width + 64;
  const viewMinY = camera.y - 64;
  const viewMaxY = camera.y + canvas.height + 64;

  const pvpMapId = lvl.isPvp ? (lvl.pvpMap?.id ?? 0) : -1;
  const PVP_TILE_THEMES = [
    { floorTint: "rgba(22, 101, 52, 0.34)", wallTint: "rgba(20, 83, 45, 0.44)", detailA: "rgba(74, 222, 128, 0.38)", detailB: "rgba(21, 128, 61, 0.52)", wallEdge: "rgba(74, 222, 128, 0.28)", ambient: "rgba(16, 185, 129, 0.07)" },
    { floorTint: "rgba(154, 52, 18, 0.36)", wallTint: "rgba(124, 45, 18, 0.48)", detailA: "rgba(251, 146, 60, 0.42)", detailB: "rgba(250, 204, 21, 0.32)", wallEdge: "rgba(251, 146, 60, 0.32)", ambient: "rgba(249, 115, 22, 0.08)" },
    { floorTint: "rgba(29, 78, 216, 0.32)", wallTint: "rgba(30, 58, 138, 0.48)", detailA: "rgba(56, 189, 248, 0.42)", detailB: "rgba(129, 140, 248, 0.38)", wallEdge: "rgba(56, 189, 248, 0.34)", ambient: "rgba(56, 189, 248, 0.08)" },
    { floorTint: "rgba(127, 29, 29, 0.36)", wallTint: "rgba(127, 29, 29, 0.5)", detailA: "rgba(248, 113, 113, 0.36)", detailB: "rgba(185, 28, 28, 0.5)", wallEdge: "rgba(248, 113, 113, 0.3)", ambient: "rgba(220, 38, 38, 0.08)" },
  ];
  const pvpTheme = pvpMapId >= 0 ? (PVP_TILE_THEMES[pvpMapId] || PVP_TILE_THEMES[0]) : null;

  for (let y = minTY; y <= maxTY; y++) {
    for (let x = minTX; x <= maxTX; x++) {
      if (!lvl.explored[y]?.[x]) continue;
      const isVis = lvl.visible[y][x];
      const tile = lvl.grid[y][x];
      const dx = x * TILE_SIZE;
      const dy = y * TILE_SIZE;

      if (tilesImg) {
        const quad = tile === TILE.WALL ? 2 : (lvl.mirrorFloorTileIdx ?? lvl.act.floorTileIdx);
        const sx = (quad % 2) * 128;
        const sy = Math.floor(quad / 2) * 128;
        ctx.drawImage(tilesImg, sx, sy, 128, 128, dx, dy, TILE_SIZE, TILE_SIZE);
        if (tile === TILE.WALL) {
          ctx.fillStyle = lvl.act?.id === 4 ? "rgba(4, 6, 12, 0.68)" : "rgba(4, 6, 12, 0.54)";
          ctx.fillRect(dx, dy, TILE_SIZE, TILE_SIZE);
          ctx.fillStyle = "rgba(0, 0, 0, 0.42)";
          ctx.fillRect(dx, dy + TILE_SIZE - 3, TILE_SIZE, 3);
        } else if (lvl.act?.id === 4) {
          ctx.fillStyle = "rgba(8, 10, 18, 0.56)";
          ctx.fillRect(dx, dy, TILE_SIZE, TILE_SIZE);
        } else if (quad === 3) {
          ctx.fillStyle = "rgba(8, 10, 18, 0.16)";
          ctx.fillRect(dx, dy, TILE_SIZE, TILE_SIZE);
        }
      } else {
        ctx.fillStyle = tile === TILE.WALL ? "#121622" : "#2e3548";
        ctx.fillRect(dx, dy, TILE_SIZE, TILE_SIZE);
      }

      if (pvpTheme) {
        ctx.fillStyle = tile === TILE.WALL ? pvpTheme.wallTint : pvpTheme.floorTint;
        ctx.fillRect(dx, dy, TILE_SIZE, TILE_SIZE);
        const h = (x * 37 + y * 73) & 15;
        if (tile === TILE.WALL) {
          ctx.fillStyle = pvpTheme.wallEdge;
          ctx.fillRect(dx + 1, dy + 1, TILE_SIZE - 2, 2);
          if (h < 5) {
            ctx.fillStyle = pvpTheme.detailA;
            ctx.fillRect(dx + 6 + h * 3, dy + 8, 3, 2);
          }
        } else {
          if (pvpMapId === 0) {
            // Goblin Catacombs: mossy stone specks & acid-green cracks
            if (h < 6) {
              ctx.fillStyle = pvpTheme.detailB;
              ctx.fillRect(dx + 4 + (h * 4) % 20, dy + 6 + (h * 5) % 18, 4, 3);
            }
            if (h === 1 || h === 7 || h === 12) {
              ctx.fillStyle = pvpTheme.detailA;
              ctx.fillRect(dx + 8 + h, dy + 14, 2, 2);
              ctx.fillRect(dx + 14, dy + 22, 3, 2);
            }
          } else if (pvpMapId === 1) {
            // Sunken Foundry: iron grate rivets & warm ember seams
            if (h % 3 === 0) {
              ctx.fillStyle = pvpTheme.detailA;
              ctx.fillRect(dx + 3, dy + 3, 2, 2);
              ctx.fillRect(dx + TILE_SIZE - 5, dy + TILE_SIZE - 5, 2, 2);
            }
            if (h === 2 || h === 9) {
              ctx.fillStyle = pvpTheme.detailB;
              ctx.fillRect(dx + 7, dy + 15, 10, 2);
            }
          } else if (pvpMapId === 2) {
            // Abyssal Sanctum: blueish arcane runes & starlight flecks
            if (h === 0 || h === 5 || h === 11) {
              ctx.fillStyle = pvpTheme.detailA;
              ctx.fillRect(dx + 12, dy + 12, 8, 1);
              ctx.fillRect(dx + 15, dy + 9, 2, 7);
            } else if (h < 8) {
              ctx.fillStyle = pvpTheme.detailB;
              ctx.fillRect(dx + 5 + h * 3, dy + 7 + (h * 3) % 16, 2, 2);
            }
          } else {
            // Crimson Courtyard: blood-stone cracks & crimson tile trim
            if (h % 4 === 0) {
              ctx.fillStyle = pvpTheme.detailB;
              ctx.fillRect(dx + 2, dy + TILE_SIZE - 2, TILE_SIZE - 4, 1);
            }
            if (h === 3 || h === 8 || h === 14) {
              ctx.fillStyle = pvpTheme.detailA;
              ctx.fillRect(dx + 9, dy + 10, 3, 2);
              ctx.fillRect(dx + 18, dy + 20, 2, 3);
            }
          }
        }
      }

      if (tile === TILE.STAIRS) {
        const stairsImg = lvl.act?.id === 4 ? (assets.exit_stairs_act4 || assets.exit_stairs) : (assets.exit_stairs || assets.exit_stairs_act4);
        if (stairsImg) {
          ctx.drawImage(stairsImg, dx, dy, TILE_SIZE, TILE_SIZE);
        } else {
          ctx.fillStyle = "#11151e";
          ctx.fillRect(dx + 2, dy + 2, TILE_SIZE - 4, TILE_SIZE - 4);
          ctx.strokeStyle = "#475569";
          ctx.lineWidth = 2;
          ctx.strokeRect(dx + 2, dy + 2, TILE_SIZE - 4, TILE_SIZE - 4);
          for (let st = 0; st < 5; st++) {
            const sy = dy + 4 + st * 5;
            const v = 148 - st * 22;
            ctx.fillStyle = `rgb(${v}, ${v + 4}, ${v + 10})`;
            ctx.fillRect(dx + 4, sy, TILE_SIZE - 8, 4);
            ctx.fillStyle = `rgb(${v + 24}, ${v + 28}, ${v + 34})`;
            ctx.fillRect(dx + 4, sy, TILE_SIZE - 8, 1);
          }
        }
        const stPulse = 0.55 + 0.45 * Math.sin(ts * 0.005);
        ctx.save();
        ctx.strokeStyle = `rgba(56, 189, 248, ${0.5 + 0.45 * stPulse})`;
        ctx.lineWidth = 2;
        ctx.strokeRect(dx + 1.5, dy + 1.5, TILE_SIZE - 3, TILE_SIZE - 3);
        ctx.restore();
      }

      if (!isVis) {
        ctx.fillStyle = "rgba(6, 8, 13, 0.65)";
        ctx.fillRect(dx, dy, TILE_SIZE, TILE_SIZE);
      }
    }
  }

  // PvP Arena Hazard Tiles (e.g., Sunken Foundry molten lava grates)
  if (Array.isArray(lvl.pvpHazards) && lvl.pvpHazards.length) {
    const pulse = 0.65 + 0.35 * Math.sin(ts * 0.005);
    for (const hz of lvl.pvpHazards) {
      if (!lvl.explored[hz.y]?.[hz.x]) continue;
      const hx = hz.x * TILE_SIZE;
      const hy = hz.y * TILE_SIZE;
      ctx.save();
      if (hz.kind === "lava_tile") {
        ctx.fillStyle = `rgba(194, 65, 12, ${0.42 + 0.18 * pulse})`;
        ctx.fillRect(hx + 2, hy + 2, TILE_SIZE - 4, TILE_SIZE - 4);
        ctx.fillStyle = `rgba(251, 146, 60, ${0.55 * pulse})`;
        ctx.fillRect(hx + 6, hy + 6, TILE_SIZE - 12, TILE_SIZE - 12);
        ctx.fillStyle = `rgba(253, 224, 71, ${0.55 * pulse})`;
        ctx.fillRect(hx + 9, hy + 12, 5, 3);
        ctx.fillRect(hx + 18, hy + 19, 6, 3);
        ctx.strokeStyle = "rgba(249, 115, 22, 0.78)";
        ctx.lineWidth = 1.5;
        ctx.strokeRect(hx + 2.5, hy + 2.5, TILE_SIZE - 5, TILE_SIZE - 5);
      }
      ctx.restore();
    }
  }

  // Floor Traps (invisible until stepped on; reveals on contact then fades away)
  if (Array.isArray(lvl.traps)) {
    for (const tr of lvl.traps) {
      if (!lvl.explored[tr.y]?.[tr.x]) continue;
      if ((tr.animTimer || 0) <= 0) continue;
      const tx = tr.x * TILE_SIZE;
      const ty = tr.y * TILE_SIZE;
      const dur = tr.animDur || 1.15;
      const prog = Math.max(0, Math.min(1, 1 - tr.animTimer / dur));
      const warning = prog < 0.14;
      const extended = prog >= 0.14 && prog < 0.80;
      const retracting = prog >= 0.80;
      ctx.save();
      if (tr.isPvpTrap) {
        ctx.globalAlpha = Math.max(0, Math.min(1, tr.animTimer / 0.4));
      }
      if (tr.kind === "poison_trap" || tr.kind === "fire_trap" || tr.kind === "lightning_trap") {
        const baseBg = tr.kind === "poison_trap" ? "#14532d" : tr.kind === "fire_trap" ? "#7c2d12" : "#1e1b4b";
        const glowCol = tr.kind === "poison_trap" ? "#4ade80" : tr.kind === "fire_trap" ? "#fb923c" : "#38bdf8";
        ctx.fillStyle = baseBg;
        ctx.fillRect(tx + 4, ty + 4, TILE_SIZE - 8, TILE_SIZE - 8);
        ctx.strokeStyle = glowCol;
        ctx.lineWidth = extended ? 2 : 1.2;
        ctx.strokeRect(tx + 4, ty + 4, TILE_SIZE - 8, TILE_SIZE - 8);
        if (tr.kind === "lightning_trap" && !warning) {
          ctx.beginPath();
          ctx.moveTo(tx + 8, ty + 7);
          ctx.lineTo(tx + 17, ty + 14);
          ctx.lineTo(tx + 13, ty + 17);
          ctx.lineTo(tx + 24, ty + 25);
          ctx.stroke();
        } else if (!warning) {
          ctx.fillStyle = glowCol;
          ctx.globalAlpha = extended ? 0.88 : 0.42;
          for (const [ox, oy] of [[10, 10], [21, 11], [11, 21], [20, 20]]) {
            ctx.beginPath();
            ctx.arc(tx + ox, ty + oy, extended ? 3.2 : 1.8, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      } else if (tr.kind === "void_vent") {
        ctx.fillStyle = "#2e1065";
        ctx.fillRect(tx + 4, ty + 4, TILE_SIZE - 8, TILE_SIZE - 8);
        if (warning) {
          ctx.strokeStyle = "#c084fc";
          ctx.lineWidth = 1.5;
          ctx.strokeRect(tx + 4, ty + 4, TILE_SIZE - 8, TILE_SIZE - 8);
        } else {
          ctx.fillStyle = extended ? "rgba(192, 132, 252, 0.9)" : "rgba(192, 132, 252, 0.45)";
          const tipH = extended ? 5 : 2;
          for (const [ox, oy] of [[9, 9], [20, 9], [9, 20], [20, 20]]) {
            ctx.beginPath();
            ctx.moveTo(tx + ox, ty + oy - tipH);
            ctx.lineTo(tx + ox + 3, ty + oy + 3);
            ctx.lineTo(tx + ox - 3, ty + oy + 3);
            ctx.closePath();
            ctx.fill();
          }
        }
      } else {
        const spriteKey = extended
          ? "spike_trap_extended"
          : retracting
            ? "spike_trap_retracting"
            : "spike_trap_warning";
        const trapImg = assets[spriteKey];
        if (trapImg) {
          ctx.imageSmoothingEnabled = false;
          ctx.drawImage(trapImg, tx, ty, TILE_SIZE, TILE_SIZE);
          if (extended && tr.bloodied) {
            ctx.globalAlpha = 0.85;
            ctx.fillStyle = "#dc2626";
            for (const [bx, by] of [[10, 4], [21, 4], [10, 15], [21, 15]]) {
              ctx.fillRect(tx + bx - 1, ty + by, 2, 3);
            }
          }
        } else {
          ctx.fillStyle = "#1e293b";
          ctx.fillRect(tx + 4, ty + 4, TILE_SIZE - 8, TILE_SIZE - 8);
        }
      }
      ctx.restore();
    }
  }

  // Props (Chests, Trial Chests, Shrines, Anvils, Doors, Breakables, Torches, Wells)
  const gfxQuality = runtime.meta.settings?.graphicsQuality || "high";
  if (gfxQuality !== "low" && Array.isArray(lvl.ambientProps) && lvl.ambientProps.length) {
    for (const ap of lvl.ambientProps) {
      const apx = ap.x * TILE_SIZE;
      const apy = ap.y * TILE_SIZE;
      if (apx < viewMinX || apx > viewMaxX || apy < viewMinY || apy > viewMaxY) continue;
      const tx = Math.floor(ap.x);
      const ty = Math.floor(ap.y);
      if (!lvl.visible[ty]?.[tx]) continue;
      const sheet = assets[ap.sheetKey];
      const meta = VFX_SHEET_META[ap.sheetKey];
      if (!sheet || !meta) continue;
      const frameIdx = (Math.floor(ts * (ap.fps || 12) / 1000) + (ap.offset || 0)) % meta.frames;
      const dw = ap.sizePx || 44;
      const dh = dw * (meta.fh / meta.fw);
      ctx.save();
      ctx.globalAlpha = ap.alpha ?? 0.65;
      drawGridVfxFrame(ctx, sheet, meta, frameIdx, ap.x * TILE_SIZE - dw / 2, ap.y * TILE_SIZE - dh * 0.72, dw, dh);
      ctx.restore();
    }
  }

  for (const pr of lvl.props) {
    if (!lvl.explored[pr.y]?.[pr.x]) continue;
    const px = pr.x * TILE_SIZE;
    const py = pr.y * TILE_SIZE;

    if (pr.kind === "shrine") {
      const col = pr.shrineId === "blood" ? "#ef4444" : pr.shrineId === "aegis" ? "#facc15" : "#38bdf8";
      const spriteKey = pr.used
        ? "shrine_depleted"
        : pr.shrineId === "blood"
          ? "shrine_blood"
          : pr.shrineId === "aegis"
            ? "shrine_aegis"
            : "shrine_magic";
      const img = assets[spriteKey];
      ctx.save();
      if (!pr.used) {
        ctx.fillStyle = col;
        ctx.globalAlpha = 0.24 + Math.sin(ts * 0.006) * 0.1;
        ctx.beginPath();
        ctx.arc(px + 16, py + 16, 17, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = pr.used ? 0.88 : 1;
      if (img) {
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(img, px - 2, py - 5, 36, 36);
      } else {
        ctx.fillStyle = "#475569";
        ctx.fillRect(px + 8, py + 12, 16, 14);
        ctx.fillStyle = pr.used ? "#64748b" : col;
        ctx.beginPath();
        ctx.arc(px + 16, py + 10, 5, 0, Math.PI * 2);
        ctx.fill();
      }
      if (!pr.used) {
        ctx.globalAlpha = 1;
        ctx.font = "bold 8px sans-serif";
        ctx.textAlign = "center";
        ctx.fillStyle = col;
        ctx.fillText("SHRINE", px + 16, py - 4);
      }
      ctx.restore();
      continue;
    }

    if (pr.kind === "anvil") {
      ctx.save();
      const pulse = 0.18 + Math.sin(ts * 0.005) * 0.07;
      ctx.fillStyle = `rgba(251, 146, 60, ${pulse})`;
      ctx.beginPath();
      ctx.arc(px + 16, py + 18, 16, 0, Math.PI * 2);
      ctx.fill();
      if (assets.anvil_forge) {
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(assets.anvil_forge, px - 2, py - 4, 36, 36);
      } else {
        ctx.fillStyle = "#334155";
        ctx.fillRect(px + 7, py + 16, 18, 9);
        ctx.fillStyle = "#94a3b8";
        ctx.fillRect(px + 4, py + 11, 24, 6);
      }
      ctx.fillStyle = "#fb923c";
      ctx.font = "bold 8px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("FORGE", px + 16, py - 4);
      ctx.restore();
      continue;
    }

    let img = null;
    if (pr.kind === "chest" || pr.kind === "trial_chest") img = pr.opened ? assets.chest_open : assets.chest_closed;
    else if (pr.kind === "door") img = pr.locked ? assets.door_locked : pr.opened ? assets.door_open : assets.door_closed;
    else if (pr.kind === "crate") img = pr.broken ? assets.crate_damaged : assets.crate_intact;
    else if (pr.kind === "barrel") img = pr.broken ? null : assets.barrel;
    else if (pr.kind === "urn") img = pr.broken ? null : assets.urn;
    else if (pr.kind === "torch") img = assets.torch_stand;
    else if (pr.kind === "well") img = assets.stone_well;

    if (img) {
      if (pr.kind === "well") {
        ctx.save();
        if (!pr.used) {
          const pulse = 0.22 + Math.sin(ts * 0.006 + pr.x) * 0.1;
          ctx.fillStyle = `rgba(56, 189, 248, ${pulse})`;
          ctx.beginPath();
          ctx.arc(px + 16, py + 18, 15, 0, Math.PI * 2);
          ctx.fill();
          ctx.drawImage(img, px + 2, py + 2, TILE_SIZE - 4, TILE_SIZE - 4);
          ctx.fillStyle = "#7dd3fc";
          ctx.font = "bold 8px sans-serif";
          ctx.textAlign = "center";
          ctx.fillText("WELL", px + 16, py - 2 + Math.sin(ts * 0.005) * 1.2);
        } else {
          ctx.globalAlpha = 0.52;
          ctx.drawImage(img, px + 2, py + 2, TILE_SIZE - 4, TILE_SIZE - 4);
        }
        ctx.restore();
      } else if (pr.kind === "door") ctx.drawImage(img, px, py, TILE_SIZE, TILE_SIZE);
      else ctx.drawImage(img, px + 2, py + 2, TILE_SIZE - 4, TILE_SIZE - 4);
      if (pr.kind === "torch" && lvl.visible[pr.y][pr.x]) {
        const flicker = 0.14 + Math.sin(ts * 0.012 + pr.x) * 0.045;
        ctx.save();
        ctx.globalAlpha = flicker;
        ctx.drawImage(getTorchGlowCanvas(), px - 30, py - 36);
        ctx.restore();
      }
    }
  }

  // PvP Arena Power-Up Vials (color-coded glass flasks with floating buff label)
  if (s.isPvp && Array.isArray(s.pvpPowerups)) {
    for (const pu of s.pvpPowerups) {
      const vx = (pu.x + 0.5) * TILE_SIZE;
      const vy = (pu.y + 0.5) * TILE_SIZE;
      const bob = Math.sin(ts * 0.0055 + pu.id) * 2.5;
      const inSight = Boolean(lvl.visible[pu.y]?.[pu.x]);
      ctx.save();
      ctx.globalAlpha = inSight ? 1 : 0.58;
      ctx.fillStyle = pu.glow || "rgba(250, 204, 21, 0.32)";
      ctx.beginPath();
      ctx.ellipse(vx, vy + 8, 13, 6, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = pu.color;
      ctx.lineWidth = 1.5;
      ctx.globalAlpha = (inSight ? 1 : 0.58) * (0.65 + Math.sin(ts * 0.008 + pu.id) * 0.25);
      ctx.beginPath();
      ctx.arc(vx, vy + bob, 14, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = inSight ? 1 : 0.58;

      // Pixel-style potion vial silhouette with dynamic color
      const fy = vy + bob;
      ctx.fillStyle = "#b45309";
      ctx.fillRect(vx - 2.5, fy - 11, 5, 3);
      ctx.fillStyle = "rgba(226, 232, 240, 0.9)";
      ctx.fillRect(vx - 3.5, fy - 8, 7, 3);
      ctx.fillStyle = "rgba(15, 23, 42, 0.85)";
      ctx.strokeStyle = "#cbd5e1";
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(vx, fy + 2, 7.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = pu.color;
      ctx.beginPath();
      ctx.arc(vx, fy + 2.5, 5.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillRect(vx - 2, fy - 5, 4, 4);

      ctx.fillStyle = "rgba(255, 255, 255, 0.72)";
      ctx.fillRect(vx - 4, fy - 1, 2, 4);

      ctx.font = "bold 9px sans-serif";
      ctx.textAlign = "center";
      ctx.lineWidth = 3;
      ctx.strokeStyle = "#090b10";
      const lbl = pu.label || pu.name || "BUFF";
      ctx.strokeText(lbl, vx, fy - 15);
      ctx.fillStyle = pu.color;
      ctx.fillText(lbl, vx, fy - 15);
      ctx.restore();
    }
  }

  // Shops
  if (Array.isArray(lvl.shops)) {
    const nonBossLeft = lvl.enemies.filter((e) => !e.isBoss && !e.isClone).length;
    const isShopOpen = nonBossLeft === 0;
    for (const shop of lvl.shops) {
      if (!lvl.explored[shop.y]?.[shop.x]) continue;
      const isVis = Boolean(lvl.visible[shop.y]?.[shop.x]);
      const sx = shop.x * TILE_SIZE;
      const sy = shop.y * TILE_SIZE;
      ctx.save();
      ctx.globalAlpha = isVis ? 1 : 0.6;
      ctx.fillStyle = "rgba(250, 204, 21, 0.18)";
      ctx.beginPath();
      ctx.arc(sx + TILE_SIZE / 2, sy + TILE_SIZE / 2, 16, 0, Math.PI * 2);
      ctx.fill();
      if (assets.pirate_idle) drawSheetFrame(ctx, assets.pirate_idle, animFrame, sx - 2, sy - 6, TILE_SIZE + 4, TILE_SIZE + 4);
      ctx.fillStyle = "#78350f";
      ctx.fillRect(sx + 3, sy + TILE_SIZE - 8, TILE_SIZE - 6, 6);
      ctx.strokeStyle = "#facc15";
      ctx.lineWidth = 1;
      ctx.strokeRect(sx + 3, sy + TILE_SIZE - 8, TILE_SIZE - 6, 6);
      const bob = Math.sin(ts * 0.005) * 1.5;
      ctx.fillStyle = isShopOpen ? "#facc15" : "#fca5a5";
      ctx.font = "bold 9px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(isShopOpen ? "SHOP" : "LOCKED", sx + TILE_SIZE / 2, sy - 3 + bob);
      ctx.restore();
    }
  }

  // NPCs
  for (const npc of lvl.npcs) {
    if (!lvl.visible[npc.y][npc.x]) continue;
    const tpl = NPC_ENCOUNTERS[npc.id];
    drawSheetFrame(ctx, assets[tpl.sprite], animFrame, npc.x * TILE_SIZE - 2, npc.y * TILE_SIZE - 4, TILE_SIZE + 4, TILE_SIZE + 4);
    const bob = Math.sin(ts * 0.006) * 2;
    ctx.fillStyle = "#c4b5fd";
    ctx.font = "bold 11px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("!", npc.x * TILE_SIZE + TILE_SIZE / 2, npc.y * TILE_SIZE - 3 + bob);
  }

  // Shockwave rings
  for (const rg of s.rings) {
    if ((rg.delay || 0) > 0) continue;
    ctx.save();
    ctx.globalAlpha = Math.max(0, rg.life / rg.maxLife);
    ctx.strokeStyle = rg.color;
    ctx.lineWidth = rg.lineWidth || 2.5;
    ctx.beginPath();
    ctx.arc(rg.x, rg.y, rg.radius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // Pixel-art Ground Impact Decals & Timed Shockwave Sprites
  if (Array.isArray(s.groundDecals)) {
    for (const dc of s.groundDecals) {
      const img = assets[dc.spriteKey];
      if (!img) continue;
      const frac = Math.max(0, dc.life / (dc.maxLife || 0.6));
      const prog = 1 - frac;
      const scale = (dc.scaleStart ?? 1) + ((dc.scaleEnd ?? 1) - (dc.scaleStart ?? 1)) * prog;
      const drawSize = dc.sizePx * scale;
      ctx.save();
      ctx.globalAlpha = Math.min(1, frac * 1.25);
      ctx.imageSmoothingEnabled = false;
      ctx.translate(dc.x, dc.y);
      if (dc.angle) ctx.rotate(dc.angle);
      ctx.drawImage(img, -drawSize / 2, -drawSize / 2, drawSize, drawSize);
      ctx.restore();
    }
  }

  // Enemy Delayed Hazards (Void Acolyte sigils, Boss Phase 2 hazards)
  if (Array.isArray(s.enemyHazards)) {
    for (const hz of s.enemyHazards) {
      const prog = Math.min(1, 1 - Math.max(0, hz.timer) / hz.maxTimer);
      const hx = hz.x * TILE_SIZE;
      const hy = hz.y * TILE_SIZE;
      const radPx = hz.radius * TILE_SIZE;
      ctx.save();
      ctx.strokeStyle = hz.color;
      ctx.lineWidth = 2;
      ctx.globalAlpha = 0.8;
      ctx.beginPath();
      ctx.arc(hx, hy, radPx, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = hz.color;
      ctx.globalAlpha = 0.14 + prog * 0.25;
      ctx.beginPath();
      ctx.arc(hx, hy, radPx * prog, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  // Boss telegraphs
  for (const e of lvl.enemies) {
    if (!e.isBoss || !e.bossAction || !s.bossFightStarted) continue;
    const act = e.bossAction;
    const progress = Math.min(1, 1 - Math.max(0, act.timer) / act.duration);
    const ax = act.tx * TILE_SIZE;
    const ay = act.ty * TILE_SIZE;
    const radPx = act.radius * TILE_SIZE;
    ctx.save();
    ctx.strokeStyle = act.color;
    ctx.lineWidth = 2;
    ctx.globalAlpha = 0.75;
    ctx.beginPath();
    ctx.arc(ax, ay, radPx, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = act.color;
    ctx.globalAlpha = 0.14 + progress * 0.24;
    ctx.beginPath();
    ctx.arc(ax, ay, radPx * progress, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Ground items
  if (Array.isArray(lvl.groundItems)) {
    for (const gItem of lvl.groundItems) {
      const gx = Math.floor(gItem.x);
      const gy = Math.floor(gItem.y);
      if (!lvl.explored[gy]?.[gx]) continue;
      const isVis = Boolean(lvl.visible[gy]?.[gx]);
      const px = gItem.x * TILE_SIZE;
      const py = gItem.y * TILE_SIZE + Math.sin(ts * 0.006 + (gItem.bobPhase || 0)) * 2.5;
      const rInfo = getRarityInfo(gItem.item);
      ctx.save();
      ctx.globalAlpha = isVis ? 1 : 0.55;
      ctx.fillStyle = rInfo.bg;
      ctx.beginPath();
      ctx.arc(px, py, 11, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = rInfo.color;
      ctx.lineWidth = 1.5;
      ctx.stroke();
      let iconImg = assets[gItem.item?.icon];
      if (!iconImg && gItem.item?.icon) {
        if (!assets._pendingIcons) assets._pendingIcons = new Set();
        if (!assets._pendingIcons.has(gItem.item.icon)) {
          assets._pendingIcons.add(gItem.item.icon);
          const lazyImg = new Image();
          lazyImg.onload = () => {
            assets[gItem.item.icon] = lazyImg;
          };
          lazyImg.src = gItem.item.icon;
        }
      }
      if (iconImg) {
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(iconImg, px - 10, py - 10, 20, 20);
      }
      ctx.restore();
    }
  }

  // Boss Key drop
  if (s.bossKeyDrop) {
    const kx = s.bossKeyDrop.x * TILE_SIZE;
    const ky = s.bossKeyDrop.y * TILE_SIZE + Math.sin(ts * 0.007) * 3;
    ctx.save();
    ctx.fillStyle = "rgba(250, 204, 21, 0.25)";
    ctx.beginPath();
    ctx.arc(kx, ky, 13, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#facc15";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(kx - 4, ky, 4, 0, Math.PI * 2);
    ctx.moveTo(kx, ky);
    ctx.lineTo(kx + 8, ky);
    ctx.moveTo(kx + 5, ky);
    ctx.lineTo(kx + 5, ky + 4);
    ctx.moveTo(kx + 8, ky);
    ctx.lineTo(kx + 8, ky + 4);
    ctx.stroke();
    ctx.restore();
  }

  // Tempest Field lingering electric ground marks (thunderclap VFX)
  if (s.electricMarks?.length) {
    const tcSheet = assets.vfx_thunderclap;
    const tcMeta = VFX_SHEET_META.vfx_thunderclap;
    for (const em of s.electricMarks) {
      const maxL = em.maxLife || 2.4;
      const alpha = Math.max(0, Math.min(1, em.life / maxL));
      const ex = em.x * TILE_SIZE;
      const ey = em.y * TILE_SIZE;
      const rPx = (em.radius || 0.45) * TILE_SIZE;
      ctx.save();
      if (tcSheet && tcMeta) {
        const age = Math.max(0, maxL - em.life);
        const frameIdx = Math.floor((age * 14 + (em.seed || 0) * 3) % tcMeta.frames);
        const dw = Math.max(52, rPx * 3.1);
        const dh = dw * (tcMeta.fh / tcMeta.fw);
        ctx.globalAlpha = Math.min(1, alpha * 1.15);
        drawGridVfxFrame(ctx, tcSheet, tcMeta, frameIdx, ex - dw * 0.5, ey - dh * (72 / 112), dw, dh);
      } else {
        ctx.globalAlpha = alpha * 0.72;
        ctx.strokeStyle = "#38bdf8";
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(ex, ey, rPx, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  // Skill VFX animations (drawn behind enemies and characters)
  if (s.vfxAnims?.length) {
    for (const va of s.vfxAnims) {
      const sheet = assets[va.sheetKey];
      const meta = VFX_SHEET_META[va.sheetKey];
      if (!sheet || !meta) continue;
      const maxL = Math.max(0.01, va.maxLife || 0.5);
      const t = Math.max(0, Math.min(0.999, 1 - va.life / maxL));
      const tLoop = (va.loops && va.loops > 1) ? ((t * va.loops) % 1) : t;
      const frameIdx = Math.min(meta.frames - 1, Math.floor(tLoop * meta.frames));
      const sc = (va.scaleStart || 1) + ((va.scaleEnd || 1) - (va.scaleStart || 1)) * t;
      const dw = (va.sizePx || 64) * sc;
      const dh = meta.fw === meta.fh ? dw : dw * (meta.fh / meta.fw);
      const fade = va.life < 0.08 ? va.life / 0.08 : 1;
      const liveAng = va.followAim && va.followTarget
        ? (va.followTarget === s.player ? getAimAngle() : (va.followTarget.aimAngle || 0))
        : va.angle;
      const vx = va.followTarget
        ? va.followTarget.x * TILE_SIZE + (va.followAim ? Math.cos(liveAng) * 0.3 * TILE_SIZE : (va.offsetX || 0))
        : va.x;
      const vy = va.followTarget
        ? va.followTarget.y * TILE_SIZE + (va.followAim ? Math.sin(liveAng) * 0.3 * TILE_SIZE - 10 : (va.offsetY || 0))
        : va.y;
      if (vx < viewMinX - 120 || vx > viewMaxX + 120 || vy < viewMinY - 120 || vy > viewMaxY + 120) continue;
      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, (va.alpha ?? 1) * fade));
      const vfxFilter = va.filter || ((va.sheetKey === "vfx_reaver_crimson_vortex" || va.sheetKey === "vfx_reaver_pact_chalice" || va.sheetKey === "vfx_doom_mark" || va.sheetKey === "vfx_reaver_chain_lash" || va.sheetKey === "vfx_reaver_chain_bind") ? "sepia(1) saturate(8) hue-rotate(-48deg) brightness(0.95) contrast(1.25)" : null);
      if (vfxFilter) ctx.filter = vfxFilter;
      ctx.translate(vx, vy);
      if (liveAng) ctx.rotate(liveAng);
      if (va.flipX) ctx.scale(-1, 1);
      drawGridVfxFrame(
        ctx,
        sheet,
        meta,
        frameIdx,
        -dw * (va.anchorX ?? 0.5),
        -dh * (va.anchorY ?? 0.5),
        dw,
        dh
      );
      ctx.restore();
    }
  }

  // Enemies
  for (const e of lvl.enemies) {
    if (e.isBoss && (!s.bossFightStarted || s.bossIntroTimer > 0)) continue;
    const ex = Math.floor(e.x);
    const ey = Math.floor(e.y);
    if (!lvl.visible[ey]?.[ex] && !e.falling) continue;

    const cx = e.x * TILE_SIZE;
    const cy = e.y * TILE_SIZE;
    if (!e.isBoss && (cx < viewMinX || cx > viewMaxX || cy < viewMinY || cy > viewMaxY)) continue;
    const ez = e.z || 0;
    const size = e.isPvpPlayer ? 40 : e.isBoss ? TILE_SIZE + 22 : e.isElite ? TILE_SIZE + 5 : TILE_SIZE;
    const speedAnim = e.id === "bat" ? 0.014 : 0.008;
    const bob = e.isSheet || ez > 0 ? 0 : Math.sin(ts * speedAnim + e.bobPhase) * (e.id === "bat" ? 4 : 2.2);
    const squash = e.id === "slime" ? 1 + Math.sin(ts * 0.01 + e.bobPhase) * 0.1 : 1;

    if (e.isPvpPlayer) {
      ctx.save();
      ctx.strokeStyle = "rgba(239, 68, 68, 0.78)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(cx, cy + 12, 13, 6, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    if (e.isElite && e.eliteColor) {
      ctx.save();
      ctx.strokeStyle = e.eliteColor;
      ctx.globalAlpha = 0.6 + Math.sin(ts * 0.01) * 0.25;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(cx, cy, size * 0.56, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    if (ez > 0) {
      ctx.save();
      ctx.fillStyle = "rgba(0, 0, 0, 0.45)";
      const sc = Math.max(0.4, 1 - ez / 150);
      ctx.beginPath();
      ctx.ellipse(cx, cy + 14, 15 * sc, 6 * sc, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    const sheetAspect = e.sheetFw && e.sheetFh ? e.sheetFw / e.sheetFh : 1;
    const drawW = size * sheetAspect * squash * (e.drawScale || 1);
    const drawH = (size / squash) * (e.drawScale || 1);
    const dx = cx - drawW / 2;
    const dy = cy - drawH / 2 + bob - ez - (e.isBoss ? 3 : 0) - (e.sheetYOffset || 0);

    ctx.save();
    if (e.isClone) ctx.globalAlpha = 0.72;
    else if (e.isPvpPlayer && (e.iFrames || 0) > 0 && !e.leap && Math.floor(ts / 60) % 2 === 0) ctx.globalAlpha = 0.55;
    if (e.isMirrorBoss) {
      ctx.fillStyle = "rgba(168, 85, 247, 0.22)";
      ctx.beginPath();
      ctx.ellipse(cx, cy + 8, size * 0.52, size * 0.24, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    if (e.isSheet) {
      let spriteKey = e.sprite;
      if (e.anim === "combo" && e.comboSprite) spriteKey = e.comboSprite;
      else if (e.anim === "channel" && e.channelSprite) spriteKey = e.channelSprite;
      else if (e.anim === "dash" && e.dashSprite) spriteKey = e.dashSprite;
      else if (e.anim === "attack" && e.attackSprite) spriteKey = e.attackSprite;
      else if (e.anim === "walk" && e.walkSprite) spriteKey = e.walkSprite;
      drawSheetFrame(ctx, assets[spriteKey] || assets[e.sprite], animFrame, dx, dy, drawW, drawH, e.facingLeft, e.sheetFw || null);
    } else if (assets[e.sprite]) {
      if (e.facingLeft && e.id !== "slime") {
        ctx.translate(dx + drawW, dy);
        ctx.scale(-1, 1);
        ctx.drawImage(assets[e.sprite], 0, 0, drawW, drawH);
      } else {
        ctx.drawImage(assets[e.sprite], dx, dy, drawW, drawH);
      }
    }
    ctx.restore();

    if (e.role === "shielded" && (e.stunTimer || 0) <= 0 && (e.frozenTimer || 0) <= 0 && (e.sunderTimer || 0) <= 0) {
      ctx.save();
      ctx.strokeStyle = "#38bdf8";
      ctx.lineWidth = 2.5;
      const startA = e.facingLeft ? Math.PI * 0.65 : -Math.PI * 0.35;
      ctx.beginPath();
      ctx.arc(cx, cy, size * 0.52, startA, startA + Math.PI * 0.7);
      ctx.stroke();
      ctx.restore();
    }

    if ((e.reflectTimer || 0) > 0) {
      ctx.save();
      ctx.strokeStyle = `rgba(253, 224, 71, ${0.65 + Math.sin(ts * 0.014) * 0.25})`;
      ctx.fillStyle = "rgba(250, 204, 21, 0.14)";
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(cx, cy, size * 0.62, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    if (e.isPvpPlayer && (e.manaShieldTimer || 0) > 0 && assets.vfx_mana_shield) {
      const meta = VFX_SHEET_META.vfx_mana_shield;
      const mFrame = Math.floor(ts / 55) % meta.frames;
      ctx.save();
      ctx.globalAlpha = 0.78;
      drawGridVfxFrame(ctx, assets.vfx_mana_shield, meta, mFrame, cx - 28, cy - 28 - ez, 56, 54);
      ctx.restore();
    }
    if (e.isPvpPlayer) {
      drawEntityChargesAndAuras(ctx, assets, ts, e);
    }

    if ((e.frozenTimer || 0) > 0) {
      ctx.save();
      if (assets.vfx_freeze_encase) {
        const fMeta = VFX_SHEET_META.vfx_freeze_encase;
        const fMax = Math.max(e.frozenMaxTimer || e.frozenTimer || 1.6, e.frozenTimer);
        const fProg = Math.max(0, Math.min(0.999, 1 - e.frozenTimer / fMax));
        let fIdx = 8;
        if (fProg < 0.18) {
          fIdx = Math.min(5, Math.floor((fProg / 0.18) * 6));
        } else if (fProg < 0.72) {
          fIdx = 6 + (Math.floor(ts * 0.008) % 6);
        } else {
          fIdx = Math.min(fMeta.frames - 1, 12 + Math.floor(((fProg - 0.72) / 0.28) * 8));
        }
        ctx.imageSmoothingEnabled = false;
        ctx.globalAlpha = e.frozenTimer < 0.18 ? Math.max(0.5, e.frozenTimer / 0.18) : 0.94;
        const fW = size * 1.25;
        const fH = fW * (fMeta.fh / fMeta.fw);
        drawGridVfxFrame(ctx, assets.vfx_freeze_encase, fMeta, fIdx, cx - fW / 2, cy - fH * 0.62 - ez, fW, fH);
      } else if (assets.vfx_frozen_crystal) {
        ctx.imageSmoothingEnabled = false;
        ctx.globalAlpha = e.frozenTimer < 0.3 ? Math.max(0.45, e.frozenTimer / 0.3) : 0.92;
        const fz = size * 1.18;
        ctx.drawImage(assets.vfx_frozen_crystal, cx - fz / 2, cy - fz / 2 - ez, fz, fz);
      } else {
        ctx.fillStyle = "rgba(125, 211, 252, 0.42)";
        ctx.strokeStyle = "#e0f2fe";
        ctx.lineWidth = 2;
        const r = size * 0.44;
        ctx.beginPath();
        ctx.moveTo(cx, cy - r * 1.15);
        ctx.lineTo(cx + r * 0.85, cy - r * 0.25);
        ctx.lineTo(cx + r * 0.65, cy + r * 0.9);
        ctx.lineTo(cx - r * 0.65, cy + r * 0.9);
        ctx.lineTo(cx - r * 0.85, cy - r * 0.25);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    } else if (e.hurtTimer > 0) {
      ctx.save();
      ctx.fillStyle = "rgba(255, 255, 255, 0.36)";
      ctx.beginPath();
      ctx.ellipse(cx, cy - ez, size * 0.32, size * 0.38, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    } else if (e.chilled > 0) {
      ctx.save();
      ctx.strokeStyle = "rgba(125, 211, 252, 0.85)";
      ctx.fillStyle = "rgba(56, 189, 248, 0.18)";
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.ellipse(cx, cy + size * 0.36, size * 0.38, size * 0.16, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      for (let k = 0; k < 3; k++) {
        const a = ts * 0.005 + (k * Math.PI * 2) / 3;
        ctx.fillStyle = "#e0f2fe";
        ctx.beginPath();
        ctx.arc(cx + Math.cos(a) * size * 0.34, cy - ez + Math.sin(a) * size * 0.16, 2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    if (e.poisonTimer > 0 && assets.vfx_poisoned_aura) {
      const pMeta = VFX_SHEET_META.vfx_poisoned_aura;
      const pFrame = Math.floor((ts * 0.015) % pMeta.frames);
      const pdw = size * 1.15;
      const pdh = pdw * (pMeta.fh / pMeta.fw);
      ctx.save();
      ctx.globalAlpha = 0.82;
      drawGridVfxFrame(ctx, assets.vfx_poisoned_aura, pMeta, pFrame, cx - pdw * 0.5, cy + 10 - ez - pdh * 0.88, pdw, pdh);
      ctx.restore();
    }

    if (e.windupTimer > 0) {
      ctx.strokeStyle = "#ef4444";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(cx, cy, size * 0.45, 0, Math.PI * 2);
      ctx.stroke();
    }

    if (e.stunTimer > 0) {
      const spin = ts * 0.008;
      ctx.save();
      ctx.strokeStyle = "#facc15";
      ctx.fillStyle = "#fef08a";
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.ellipse(cx, cy - size * 0.52, 10, 4, 0, 0, Math.PI * 2);
      ctx.stroke();
      for (let st = 0; st < 3; st++) {
        const a = spin + (st * Math.PI * 2) / 3;
        ctx.beginPath();
        ctx.arc(cx + Math.cos(a) * 10, cy - size * 0.52 + Math.sin(a) * 4, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    if (!e.isBoss || e.isPvpPlayer) {
      const hpPct = Math.max(0, e.hp / e.maxHp);
      const barW = e.isPvpPlayer ? 36 : e.isElite ? 30 : 26;
      ctx.fillStyle = "#111";
      ctx.fillRect(cx - barW / 2, cy - size / 2 - 6, barW, 4);
      ctx.fillStyle = e.isPvpPlayer ? "#f87171" : e.isElite ? e.eliteColor : "#ef4444";
      ctx.fillRect(cx - barW / 2, cy - size / 2 - 6, barW * hpPct, 4);
    }
    if (e.isPvpPlayer) {
      ctx.save();
      ctx.font = "bold 9px sans-serif";
      ctx.textAlign = "center";
      ctx.fillStyle = "#000";
      ctx.fillText(e.name || "Rival", cx + 1, cy - size / 2 - 9);
      ctx.fillStyle = "#fca5a5";
      ctx.fillText(e.name || "Rival", cx, cy - size / 2 - 10);
      ctx.restore();
    }
  }

  // Hero Rendering (Arcane Archmage, Gilded Knight, and Sylvan Ranger all matched at heroDrawSize = 40)
  const p = s.player;
  const heroPrefix =
    p.heroClass === "mage"
      ? "mage"
      : p.heroClass === "ranger" || p.heroClass === "soldier"
        ? "ranger"
        : p.heroClass === "reaver"
          ? "reaver"
          : "gilded";
  const heroDrawSize = 40;

  for (const aft of s.afterimages) {
    const aftPrefix = aft.heroClass
      ? (aft.heroClass === "mage" ? "mage" : aft.heroClass === "ranger" || aft.heroClass === "soldier" ? "ranger" : aft.heroClass === "reaver" ? "reaver" : "gilded")
      : heroPrefix;
    ctx.save();
    ctx.globalAlpha = (aft.life / aft.maxLife) * 0.45;
    drawSheetFrame(
      ctx,
      assets[`${aftPrefix}_walk`] || assets[`${aftPrefix}_idle`] || assets.gilded_idle,
      aft.frame,
      aft.x * TILE_SIZE - heroDrawSize / 2,
      aft.y * TILE_SIZE - heroDrawSize / 2 - 2,
      heroDrawSize,
      heroDrawSize,
      aft.facingLeft
    );
    ctx.restore();
  }

  const pz = p.z || 0;
  ctx.save();
  ctx.fillStyle = "rgba(0, 0, 0, 0.42)";
  const shadowScale = Math.max(0.45, 1 - pz / 90);
  ctx.beginPath();
  ctx.ellipse(p.x * TILE_SIZE, p.y * TILE_SIZE + 12, 11 * shadowScale, 5 * shadowScale, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  if ((p.tempAtkTimer || 0) > 0) {
    drawPowerUpAura(ctx, assets, ts, p, pz);
  }
  if ((p.hasteTimer || 0) > 0) {
    drawHasteRegenAura(ctx, assets, ts, p, pz);
  }
  if (p.heroClass === "reaver" && (p.retributionTimer || 0) > 0) {
    const sMeta = VFX_SHEET_META.vfx_reaver_shroud_behind;
    if (sMeta && (assets.vfx_reaver_shroud_ground || assets.vfx_reaver_shroud_behind)) {
      const fIdx = Math.floor((ts * 0.022) % sMeta.frames);
      const dw = 92;
      const dh = 92;
      const sx = p.x * TILE_SIZE - dw * 0.5;
      const sy = p.y * TILE_SIZE + 14 - pz * 0.5 - dh * 0.82;
      ctx.save();
      ctx.globalAlpha = 0.92;
      if (assets.vfx_reaver_shroud_ground) drawGridVfxFrame(ctx, assets.vfx_reaver_shroud_ground, sMeta, fIdx, sx, sy, dw, dh);
      if (assets.vfx_reaver_shroud_behind) drawGridVfxFrame(ctx, assets.vfx_reaver_shroud_behind, sMeta, fIdx, sx, sy, dw, dh);
      ctx.restore();
    }
  }
  if (p.ultCharge?.isEclipse) {
    const uc = p.ultCharge;
    const prog = Math.min(1, 1 - uc.timer / uc.duration);
    const radTiles = uc.radius ?? uc.spell?.radii?.[uc.rankIdx] ?? 3.6;
    const radPx = radTiles * TILE_SIZE;
    const pxCenter = p.x * TILE_SIZE;
    const pyCenter = p.y * TILE_SIZE;
    // Circling Blood Ritual Star centered directly under the character's feet (behind hero)
    const rcSheet = assets.vfx_blood_ritual_circle;
    const rcMeta = VFX_SHEET_META.vfx_blood_ritual_circle;
    if (rcSheet && rcMeta) {
      const rcFrame = Math.floor((ts * 0.022) % rcMeta.frames);
      const rcSz = radPx * 2.15;
      ctx.save();
      ctx.globalAlpha = 0.92;
      drawGridVfxFrame(ctx, rcSheet, rcMeta, rcFrame, pxCenter - rcSz * 0.5, pyCenter + 14 - rcSz * 0.84, rcSz, rcSz);
      ctx.restore();
    }
    // Blood Moon Eclipse rising behind the character so the hero stays fully visible
    const ecSheet = assets.vfx_reaver_crimson_eclipse;
    const ecMeta = VFX_SHEET_META.vfx_reaver_crimson_eclipse;
    if (ecSheet && ecMeta) {
      const ecFrame = Math.min(ecMeta.frames - 1, Math.floor(prog * ecMeta.frames));
      const ecSz = Math.min(220, radPx * 1.4);
      ctx.save();
      ctx.globalAlpha = 0.96;
      drawGridVfxFrame(ctx, ecSheet, ecMeta, ecFrame, pxCenter - ecSz * 0.5, pyCenter - 28 - ecSz * 0.86 - pz, ecSz, ecSz);
      ctx.restore();
    }
  }

  const pSheet = assets[`${heroPrefix}_${p.anim}`] || assets[`${heroPrefix}_idle`] || assets.gilded_idle;
  ctx.save();
  if (p.iFrames > 0 && !p.leap && Math.floor(ts / 60) % 2 === 0) ctx.globalAlpha = 0.55;
  if (p.heroClass === "reaver" && ((p.tempAtkTimer || 0) > 0 || (p.retributionTimer || 0) > 0 || (p.crimsonFlashTimer || 0) > 0 || Boolean(p.ultCharge?.isEclipse))) {
    const glowPulse = 0.5 + 0.5 * Math.sin(ts * 0.01);
    const cf = (p.crimsonFlashTimer || 0) > 0 ? Math.min(1, p.crimsonFlashTimer / (p.crimsonFlashMax || 0.65)) : 0;
    const outlineAlpha = (0.75 + glowPulse * 0.25).toFixed(2);
    const glowBlur = (6 + glowPulse * 7 + cf * 8).toFixed(1);
    const outlineRgb = (p.tempAtkTimer || 0) > 0 ? "255,42,85" : "244,63,94";
    const flashFilter = cf > 0
      ? ` sepia(${cf.toFixed(2)}) saturate(${(1 + cf * 9).toFixed(2)}) hue-rotate(${(-48 * cf).toFixed(1)}deg) brightness(${(1.06 + glowPulse * 0.1 + cf * 0.32).toFixed(2)})`
      : ` brightness(${(1.06 + glowPulse * 0.1).toFixed(2)})`;
    ctx.filter = `drop-shadow(1px 0 0 rgba(${outlineRgb},${outlineAlpha})) drop-shadow(-1px 0 0 rgba(${outlineRgb},${outlineAlpha})) drop-shadow(0 1px 0 rgba(${outlineRgb},${outlineAlpha})) drop-shadow(0 -1px 0 rgba(${outlineRgb},${outlineAlpha})) drop-shadow(0 0 ${glowBlur}px rgba(255,20,60,0.95))${flashFilter}`;
  } else if (!isMobileLayout()) {
    ctx.shadowColor = "rgba(0, 0, 0, 0.85)";
    ctx.shadowBlur = 6;
  }
  drawSheetFrame(
    ctx,
    pSheet,
    animFrame,
    p.x * TILE_SIZE - heroDrawSize / 2,
    p.y * TILE_SIZE - heroDrawSize / 2 - 2 - pz,
    heroDrawSize,
    heroDrawSize,
    p.facingLeft
  );
  ctx.restore();

  if ((p.manaShieldTimer || 0) > 0) {
    const fade = p.manaShieldTimer < 0.8 ? p.manaShieldTimer / 0.8 : 1;
    const sx = p.x * TILE_SIZE;
    const sy = p.y * TILE_SIZE + 10 - pz * 0.5;
    ctx.save();
    ctx.globalAlpha = fade * (0.7 + Math.sin(ts * 0.012) * 0.15);
    ctx.strokeStyle = "#818cf8";
    ctx.fillStyle = "rgba(99, 102, 241, 0.12)";
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.ellipse(sx, sy, 18, 8, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    if (assets.vfx_magic_motes) {
      const mMeta = VFX_SHEET_META.vfx_magic_motes;
      const mFrame = Math.floor((ts * 0.016) % mMeta.frames);
      ctx.globalAlpha = fade * 0.9;
      drawGridVfxFrame(ctx, assets.vfx_magic_motes, mMeta, mFrame, p.x * TILE_SIZE - 32, p.y * TILE_SIZE - 34 - pz, 64, 64);
    }
    ctx.restore();
  }

  if ((p.frozenTimer || 0) > 0 && (assets.vfx_freeze_encase || assets.vfx_frozen_crystal)) {
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    ctx.globalAlpha = 0.92;
    if (assets.vfx_freeze_encase) {
      const fMeta = VFX_SHEET_META.vfx_freeze_encase;
      const fMax = Math.max(p.frozenMaxTimer || p.frozenTimer || 1.6, p.frozenTimer);
      const fProg = Math.max(0, Math.min(0.999, 1 - p.frozenTimer / fMax));
      const fIdx = fProg < 0.18
        ? Math.min(5, Math.floor((fProg / 0.18) * 6))
        : fProg < 0.72
          ? 6 + (Math.floor(ts * 0.008) % 6)
          : Math.min(fMeta.frames - 1, 12 + Math.floor(((fProg - 0.72) / 0.28) * 8));
      drawGridVfxFrame(ctx, assets.vfx_freeze_encase, fMeta, fIdx, p.x * TILE_SIZE - 22, p.y * TILE_SIZE - 30 - pz, 44, 50);
    } else {
      ctx.drawImage(assets.vfx_frozen_crystal, p.x * TILE_SIZE - 22, p.y * TILE_SIZE - 22 - pz, 44, 44);
    }
    ctx.restore();
  }

  if ((p.stunTimer || 0) > 0) {
    const spin = ts * 0.01;
    const pcx = p.x * TILE_SIZE;
    const pcy = p.y * TILE_SIZE - 22 - pz;
    ctx.save();
    ctx.strokeStyle = "#facc15";
    ctx.fillStyle = "#fef08a";
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.ellipse(pcx, pcy, 10, 4, 0, 0, Math.PI * 2);
    ctx.stroke();
    for (let st = 0; st < 3; st++) {
      const a = spin + (st * Math.PI * 2) / 3;
      ctx.beginPath();
      ctx.arc(pcx + Math.cos(a) * 10, pcy + Math.sin(a) * 4, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  if (!s.runEnded && s.dyingTimer <= 0) {
    const ang = getAimAngle();
    const orbit = 21;
    const ax = p.x * TILE_SIZE + Math.cos(ang) * orbit;
    const ay = p.y * TILE_SIZE + Math.sin(ang) * orbit - pz * 0.5;
    if (touchAim.active) {
      const wCat = getWeaponCategory(p.equipment?.weapon);
      const sightTiles = wCat === "melee" ? 1.7 : 5.5;
      const sightColor = wCat === "wand" ? "rgba(96, 165, 250, 0.55)" : wCat === "bow" ? "rgba(74, 222, 128, 0.55)" : "rgba(248, 113, 113, 0.55)";
      ctx.save();
      ctx.strokeStyle = sightColor;
      ctx.lineWidth = 2;
      ctx.setLineDash([5, 5]);
      ctx.beginPath();
      ctx.moveTo(p.x * TILE_SIZE, p.y * TILE_SIZE);
      ctx.lineTo((p.x + Math.cos(ang) * sightTiles) * TILE_SIZE, (p.y + Math.sin(ang) * sightTiles) * TILE_SIZE);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.arc((p.x + Math.cos(ang) * sightTiles) * TILE_SIZE, (p.y + Math.sin(ang) * sightTiles) * TILE_SIZE, 5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
    ctx.save();
    ctx.translate(ax, ay);
    ctx.rotate(ang);
    ctx.fillStyle = heroPrefix === "mage" ? "#c084fc" : heroPrefix === "ranger" ? "#4ade80" : heroPrefix === "reaver" ? "#ef4444" : "#38bdf8";
    ctx.strokeStyle = "#0c0e14";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(7, 0);
    ctx.lineTo(-4, -5);
    ctx.lineTo(-2, 0);
    ctx.lineTo(-4, 5);
    ctx.closePath();
    ctx.stroke();
    ctx.fill();
    ctx.restore();

    if (!lvl.isPvp && lvl.enemies.length === 0 && lvl.stairsPos) {
      const ex = lvl.stairsPos.x + 0.5;
      const ey = lvl.stairsPos.y + 0.5;
      const distToExit = Math.hypot(ex - p.x, ey - p.y);
      if (distToExit > 1.2) {
        const eAng = Math.atan2(ey - p.y, ex - p.x);
        const pulse = 0.5 + 0.5 * Math.sin(ts * 0.007);
        const eOrbit = 34 + pulse * 4;
        const eax = p.x * TILE_SIZE + Math.cos(eAng) * eOrbit;
        const eay = p.y * TILE_SIZE + Math.sin(eAng) * eOrbit - pz * 0.5;
        ctx.save();
        ctx.translate(eax, eay);
        ctx.rotate(eAng);
        ctx.fillStyle = pulse > 0.45 ? "#fde047" : "#38bdf8";
        ctx.strokeStyle = "#090d16";
        ctx.lineWidth = 2.4;
        if (!isMobileLayout()) {
          ctx.shadowColor = "rgba(250, 204, 21, 0.85)";
          ctx.shadowBlur = 8;
        }
        ctx.beginPath();
        ctx.moveTo(12, 0);
        ctx.lineTo(-6, -8);
        ctx.lineTo(-2, 0);
        ctx.lineTo(-6, 8);
        ctx.closePath();
        ctx.stroke();
        ctx.fill();
        ctx.restore();
      }
    }
  }

  // Slashes (Animated VFX Sheets + 3-Frame Holy Gold & Steel/Cyan Pixel-Art Sprites)
  for (const sl of s.slashes) {
    const maxL = Math.max(0.01, sl.maxLife || 0.21);
    const t = Math.max(0, Math.min(1, 1 - sl.life / maxL));
    if (sl.sheetKey && assets[sl.sheetKey] && VFX_SHEET_META[sl.sheetKey]) {
      const meta = VFX_SHEET_META[sl.sheetKey];
      const frameIdx = Math.min(meta.frames - 1, Math.floor(t * meta.frames));
      const dw = (sl.radius || 38) * 2.55;
      const dh = dw * (meta.fh / meta.fw);
      ctx.save();
      ctx.translate(sl.x + Math.cos(sl.angle) * 14, sl.y + Math.sin(sl.angle) * 14);
      ctx.rotate(sl.angle);
      if (sl.flipY) ctx.scale(1, -1);
      ctx.globalAlpha = t > 0.8 ? Math.max(0.15, (1 - t) / 0.2) : 1;
      const slashFilter = sl.filter || (sl.sheetKey.startsWith("vfx_reaver_slash_") ? "sepia(1) saturate(8) hue-rotate(-48deg) brightness(0.95) contrast(1.25)" : null);
      if (slashFilter) ctx.filter = slashFilter;
      drawGridVfxFrame(ctx, assets[sl.sheetKey], meta, frameIdx, -dw * 0.45, -dh * 0.5, dw, dh);
      ctx.restore();
      continue;
    }
    const variant = sl.variant || (sl.color === "#38bdf8" ? "steel_cyan" : "gold");
    const baseSize = (sl.radius || 38) * 2.55;
    let img = null;
    let scale = 1;
    let alpha = 1;
    let angOffset = 0;

    if (variant === "steel_cyan") {
      img = assets.melee_slash_steel_cyan;
      if (t < 0.22) {
        scale = 0.88 + (t / 0.22) * 0.14;
        angOffset = -0.16 * (1 - t / 0.22);
        alpha = 0.95;
      } else if (t < 0.72) {
        scale = 1.04;
        alpha = 1;
      } else {
        const ft = (t - 0.72) / 0.28;
        scale = 1.04 + ft * 0.08;
        angOffset = ft * 0.1;
        alpha = Math.max(0.08, 1 - ft * 0.9);
      }
    } else {
      if (t < 0.26) {
        img = assets.melee_slash_frame1;
        scale = 0.95 + (t / 0.26) * 0.08;
        angOffset = -0.14 * (1 - t / 0.26);
        alpha = 0.96;
      } else if (t < 0.72) {
        img = assets.melee_slash_gold;
        scale = 1.05;
        alpha = 1;
      } else {
        img = assets.melee_slash_frame3;
        const ft = (t - 0.72) / 0.28;
        scale = 1.05 + ft * 0.06;
        angOffset = ft * 0.08;
        alpha = Math.max(0.12, 1 - ft * 0.85);
      }
    }

    ctx.save();
    if (img) {
      ctx.translate(sl.x, sl.y);
      ctx.rotate(sl.angle + angOffset);
      if (sl.flipY) ctx.scale(1, -1);
      ctx.globalAlpha = alpha;
      ctx.imageSmoothingEnabled = false;
      const sz = baseSize * scale;
      ctx.drawImage(img, -sz / 2, -sz / 2, sz, sz);
    } else {
      const sweepStart = sl.angle - 1.15 + t * 0.75;
      const sweepEnd = sl.angle - 0.35 + t * 1.55;
      const rad = 26 + t * 14;
      ctx.globalAlpha = Math.max(0, (1 - t) * 0.95);
      ctx.strokeStyle = sl.color;
      ctx.lineWidth = 7 * (1 - t * 0.45);
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.arc(sl.x, sl.y, rad, sweepStart, sweepEnd);
      ctx.stroke();
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 2.5 * (1 - t * 0.5);
      ctx.beginPath();
      ctx.arc(sl.x, sl.y, rad + 2, sweepStart + 0.15, sweepEnd);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Projectiles
  for (const pr of s.projectiles) {
    ctx.save();
    ctx.translate(pr.x * TILE_SIZE, pr.y * TILE_SIZE);
    if (!pr.isEnemy || pr.isPvpVisual) {
      const ang = Math.atan2(pr.vy, pr.vx);
      ctx.rotate(ang);
      const sheetSpec = pr.projKind ? PROJ_SHEET_MAP[pr.projKind] : null;
      const sheetImg = sheetSpec ? assets[sheetSpec.key] : null;
      const sheetMeta = sheetSpec ? VFX_SHEET_META[sheetSpec.key] : null;
      if (sheetImg && sheetMeta) {
        const elapsed = Math.max(0, (pr.maxLife || 0.7) - pr.life);
        const fIdx = Math.floor(elapsed * 24) % sheetMeta.frames;
        const boost = pr.projKind === "arcane_orb" && pr.pierce ? 1.2 : 1;
        const dw = sheetSpec.dw * boost;
        const dh = sheetSpec.dh * boost;
        if (sheetSpec.filter) ctx.filter = sheetSpec.filter;
        drawGridVfxFrame(ctx, sheetImg, sheetMeta, fIdx, -dw * 0.55, -dh / 2, dw, dh);
      } else if (pr.isArrow && assets.arrow_proj) {
        if (pr.fireTrail || pr.pierce) {
          ctx.fillStyle = pr.pierce ? "rgba(74, 222, 128, 0.35)" : "rgba(250, 204, 21, 0.35)";
          ctx.beginPath();
          ctx.arc(0, 0, 9, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.drawImage(assets.arrow_proj, -12, -12, 24, 24);
      } else if (pr.isSlashWave) {
        const lifeFrac = Math.max(0.25, pr.life / (pr.maxLife || 0.6));
        const rad = Math.max(24, pr.radius * TILE_SIZE);
        ctx.globalAlpha = Math.min(1, lifeFrac + 0.25);
        if (assets.vfx_radiant_wave) {
          ctx.imageSmoothingEnabled = false;
          ctx.scale(-1, 1);
          const sz = rad * 2.2;
          ctx.drawImage(assets.vfx_radiant_wave, -sz * 0.45, -sz / 2, sz, sz);
        } else {
          ctx.strokeStyle = "#f97316";
          ctx.lineWidth = 11;
          ctx.lineCap = "round";
          ctx.beginPath();
          ctx.arc(-10, 0, rad, -1.08, 1.08);
          ctx.stroke();
          ctx.strokeStyle = "#facc15";
          ctx.lineWidth = 6;
          ctx.beginPath();
          ctx.arc(-6, 0, rad, -1.0, 1.0);
          ctx.stroke();
          ctx.strokeStyle = "#ffffff";
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.arc(-3, 0, rad, -0.92, 0.92);
          ctx.stroke();
        }
      } else if (pr.isMagicOrb) {
        const rad = pr.radius * TILE_SIZE;
        ctx.globalAlpha = 0.32;
        ctx.fillStyle = pr.color;
        ctx.beginPath();
        ctx.arc(0, 0, rad * 1.65, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
        ctx.fillStyle = pr.color;
        ctx.beginPath();
        ctx.arc(0, 0, rad, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#ffffff";
        ctx.beginPath();
        ctx.arc(1.5, -1, rad * 0.45, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillStyle = pr.color;
        ctx.beginPath();
        ctx.moveTo(12, 0);
        ctx.lineTo(-8, -4);
        ctx.lineTo(-4, 0);
        ctx.lineTo(-8, 4);
        ctx.closePath();
        ctx.fill();
      }
    } else {
      ctx.fillStyle = pr.color;
      ctx.beginPath();
      ctx.arc(0, 0, pr.radius * TILE_SIZE, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // Frost zones
  if (s.frostZones?.length) {
    for (const z of s.frostZones) {
      const fade = Math.min(1, z.timer / 0.6);
      const zx = z.x * TILE_SIZE;
      const zy = z.y * TILE_SIZE;
      const radPx = z.radius * TILE_SIZE;
      ctx.save();
      ctx.globalAlpha = fade * 0.92;
      ctx.fillStyle = "rgba(56, 189, 248, 0.14)";
      ctx.beginPath();
      ctx.arc(zx, zy, radPx, 0, Math.PI * 2);
      ctx.fill();
      if (assets.vfx_frost_zone) {
        ctx.imageSmoothingEnabled = false;
        ctx.translate(zx, zy);
        ctx.rotate(ts * 0.00055);
        const sz = radPx * 2.08;
        ctx.drawImage(assets.vfx_frost_zone, -sz / 2, -sz / 2, sz, sz);
      } else {
        ctx.strokeStyle = `rgba(186, 230, 253, ${0.55 + Math.sin(ts * 0.012) * 0.2})`;
        ctx.lineWidth = 2;
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  // Siege Barrage (Rain Storm) zones & falling volley
  if (s.arrowStorms?.length) {
    for (const st of s.arrowStorms) {
      const sx = st.x * TILE_SIZE;
      const sy = st.y * TILE_SIZE;
      const radPx = st.radius * TILE_SIZE;
      const fadeIn = Math.min(1, ((st.duration || 3) - st.timer) / 0.15);
      const fadeOut = Math.min(1, Math.max(0, st.timer / 0.25));
      const zoneAlpha = Math.min(fadeIn, fadeOut);
      ctx.save();
      ctx.globalAlpha = zoneAlpha;

      ctx.drawImage(getStormGlowCanvas(), sx - radPx, sy - radPx, radPx * 2, radPx * 2);

      ctx.save();
      ctx.translate(sx, sy);
      ctx.rotate(ts * 0.0005);
      ctx.strokeStyle = `rgba(250, 204, 21, ${0.55 + Math.sin(ts * 0.01) * 0.15})`;
      ctx.lineWidth = 1.6;
      ctx.setLineDash([7, 5]);
      ctx.beginPath();
      ctx.arc(0, 0, radPx, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      ctx.strokeStyle = "rgba(253, 224, 71, 0.28)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(sx, sy, radPx * 0.55, 0, Math.PI * 2);
      ctx.stroke();

      ctx.restore();
    }
  }
  if (s.fallingArrows?.length) {
    for (const fa of s.fallingArrows) {
      const t = 1 - Math.max(0, fa.life / fa.maxLife);
      const cx = fa.x + (fa.targetX - fa.x) * t;
      const cy = fa.y + (fa.targetY - fa.y) * t;
      const ang = Math.atan2(fa.targetY - fa.y, fa.targetX - fa.x);

      // Ground target shadow growing as the arrow approaches
      ctx.save();
      ctx.globalAlpha = 0.15 + t * 0.3;
      ctx.fillStyle = "#000000";
      ctx.beginPath();
      ctx.ellipse(fa.targetX, fa.targetY, 3 + t * 4, 1.8 + t * 2, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Clean falling arrow + subtle wind trail
      ctx.save();
      ctx.globalAlpha = Math.min(1, 0.35 + t * 0.65);
      ctx.strokeStyle = "rgba(253, 224, 71, 0.55)";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(cx - Math.cos(ang) * 20, cy - Math.sin(ang) * 20);
      ctx.lineTo(cx, cy);
      ctx.stroke();

      if (assets.vfx_arrow_flight) {
        const meta = VFX_SHEET_META.vfx_arrow_flight;
        const frameIdx = Math.floor((ts * 0.024 + fa.targetX) % meta.frames);
        const dw = 38;
        const dh = dw * (meta.fh / meta.fw);
        ctx.translate(cx, cy);
        ctx.rotate(ang);
        drawGridVfxFrame(ctx, assets.vfx_arrow_flight, meta, frameIdx, -dw * 0.85, -dh * 0.5, dw, dh);
      } else if (assets.arrow_proj) {
        ctx.imageSmoothingEnabled = false;
        const sz = fa.sizePx || 24;
        ctx.translate(cx, cy);
        ctx.rotate(ang);
        ctx.drawImage(assets.arrow_proj, -sz / 2, -sz / 2, sz, sz);
      }
      ctx.restore();
    }
  }

  for (const bm of s.beams) {
    const alpha = Math.max(0, bm.life / bm.maxLife);
    ctx.save();
    ctx.globalAlpha = Math.min(1, alpha * 1.15);
    if (assets.vfx_holy_beam) {
      ctx.imageSmoothingEnabled = false;
      const bw = 42 * alpha + 18;
      const bh = 176;
      ctx.drawImage(assets.vfx_holy_beam, bm.x - bw / 2, bm.y - bh + 6, bw, bh);
    } else {
      const w = 18 * alpha + 6;
      const grad = ctx.createLinearGradient(bm.x - w / 2, bm.y - 160, bm.x + w / 2, bm.y);
      grad.addColorStop(0, "rgba(253, 224, 71, 0)");
      grad.addColorStop(0.5, bm.color);
      grad.addColorStop(1, "#ffffff");
      ctx.fillStyle = grad;
      ctx.fillRect(bm.x - w / 2, bm.y - 160, w, 160);
    }
    ctx.restore();
  }

  if (s.pendingMeteors?.length) {
    for (const pm of s.pendingMeteors) {
      const prog = Math.max(0, Math.min(1, 1 - pm.timer / (pm.maxTimer || 0.26)));
      const radPx = pm.rad * TILE_SIZE;
      const mx = pm.x * TILE_SIZE;
      const my = pm.y * TILE_SIZE;
      ctx.save();
      ctx.strokeStyle = `rgba(251, 146, 60, ${0.45 + prog * 0.5})`;
      ctx.fillStyle = `rgba(249, 115, 22, ${0.1 + prog * 0.18})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(mx, my, radPx, radPx * 0.65, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = "#fde047";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.ellipse(mx, my, radPx * Math.max(0.12, 1 - prog), radPx * 0.65 * Math.max(0.12, 1 - prog), 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  drawEntityChargesAndAuras(ctx, assets, ts, p);

  let lastPtColor = "";
  for (const pt of s.particles) {
    if (pt.x < viewMinX || pt.x > viewMaxX || pt.y < viewMinY || pt.y > viewMaxY) continue;
    if (pt.color !== lastPtColor) {
      lastPtColor = pt.color;
      ctx.fillStyle = lastPtColor;
    }
    ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
    ctx.fillRect(pt.x, pt.y, pt.size, pt.size);
  }
  ctx.globalAlpha = 1;

  ctx.save();
  ctx.textAlign = "center";
  ctx.lineJoin = "round";
  ctx.lineWidth = 3;
  ctx.strokeStyle = "rgba(6, 8, 14, 0.92)";
  let lastFtFont = "";
  for (const ft of s.floatingTexts) {
    if (ft.x < viewMinX || ft.x > viewMaxX || ft.y < viewMinY || ft.y > viewMaxY) continue;
    const fnt = ft.kind === "skill" ? "800 11px sans-serif" : "bold 12px sans-serif";
    if (fnt !== lastFtFont) {
      lastFtFont = fnt;
      ctx.font = fnt;
    }
    ctx.globalAlpha = Math.min(1, (ft.life / ft.maxLife) * 1.45);
    ctx.strokeText(ft.text, ft.x, ft.y);
    ctx.fillStyle = ft.color;
    ctx.fillText(ft.text, ft.x, ft.y);
  }
  ctx.restore();

  const ni = runtime.nearbyInteractable;
  if (ni && !modalOpen && !s.runEnded) {
    ctx.save();
    ctx.strokeStyle = ni.color || "#facc15";
    ctx.globalAlpha = 0.65 + Math.sin(ts * 0.009) * 0.25;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(ni.x * TILE_SIZE, ni.y * TILE_SIZE, 16 + Math.sin(ts * 0.009) * 2, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  if (mouse.inside && mouse.x !== null && !modalOpen && !s.runEnded) {
    ctx.save();
    ctx.strokeStyle = "rgba(250, 204, 21, 0.7)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(mouse.x * TILE_SIZE, mouse.y * TILE_SIZE, 7, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  ctx.restore();

  if (pvpTheme) {
    ctx.save();
    ctx.fillStyle = pvpTheme.ambient;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.restore();
  }

  if (s.isPvp && (s.pvpIntroTimer || 0) > 0) {
    const showThreshold = (s.pvpRound || 1) > 1 ? 3.05 : 1.55;
    if (s.pvpIntroTimer <= showThreshold) {
      const num = (s.pvpRound || 1) > 1
        ? Math.max(1, Math.min(3, Math.ceil(s.pvpIntroTimer)))
        : Math.max(1, Math.min(3, Math.ceil(s.pvpIntroTimer * 2)));
      const label = String(num);
      ctx.save();
      ctx.fillStyle = "rgba(6, 8, 15, 0.35)";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      const pulse = 1 + Math.sin(ts * 0.02) * 0.08;
      ctx.translate(canvas.width / 2, canvas.height / 2);
      ctx.scale(pulse, pulse);
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.strokeStyle = "#090b10";
      ctx.lineWidth = 8;
      ctx.font = "900 18px system-ui, sans-serif";
      const roundHeader = `ROUND ${s.pvpRound || 1}`;
      ctx.strokeText(roundHeader, 0, -56);
      ctx.fillStyle = "#38bdf8";
      ctx.fillText(roundHeader, 0, -56);

      ctx.font = "900 72px system-ui, sans-serif";
      ctx.strokeText(label, 0, -4);
      ctx.fillStyle = "#fde047";
      ctx.fillText(label, 0, -4);

      ctx.font = "800 18px system-ui, sans-serif";
      ctx.strokeText("GET READY!", 0, 48);
      ctx.fillStyle = "#e2e8f0";
      ctx.fillText("GET READY!", 0, 48);
      ctx.restore();
    }
  } else if (s.isPvp && s.pvpRoundEnded && s.pvpRoundBanner) {
    ctx.save();
    ctx.fillStyle = "rgba(6, 8, 15, 0.45)";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.translate(canvas.width / 2, canvas.height / 2);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.strokeStyle = "#090b10";
    ctx.lineWidth = 8;
    ctx.font = "900 34px system-ui, sans-serif";
    ctx.strokeText(s.pvpRoundBanner.title, 0, -14);
    ctx.fillStyle = s.pvpRoundBanner.color || "#fde047";
    ctx.fillText(s.pvpRoundBanner.title, 0, -14);

    ctx.font = "700 16px system-ui, sans-serif";
    ctx.lineWidth = 4;
    ctx.strokeText(s.pvpRoundBanner.sub, 0, 24);
    ctx.fillStyle = "#e2e8f0";
    ctx.fillText(s.pvpRoundBanner.sub, 0, 24);
    ctx.restore();
  }

  // Rectangular Skill Icon Buff & Charging Indicators below the Bag button (border progress + small secs below)
  const hudSkillsEl = document.getElementById("hud-active-skills");
  if (hudSkillsEl) {
    const skillBuffs = [];
    if (p.ultCharge) {
      const dur = Math.max(0.05, p.ultCharge.duration || 1.0);
      const rem = Math.max(0, p.ultCharge.timer);
      const isEc = Boolean(p.ultCharge.isEclipse);
      skillBuffs.push({
        id: isEc ? "charge_eclipse" : "charge_skyfall",
        icon: p.ultCharge.spell?.icon || (isEc ? "assets/generated/reaver/reaver-skill-icons/128x128/reaver_ult_a_crimson_eclipse.png" : "assets/generated/skill_skyfall_judgment.jpg"),
        rem,
        pct: Math.max(0, Math.min(1, 1 - rem / dur)),
        color: isEc ? "#f43f5e" : "#facc15",
        glow: isEc ? "rgba(244, 63, 94, 0.65)" : "rgba(250, 204, 21, 0.65)",
        isCharge: true,
      });
    }
    if (p.radiantCharge) {
      const dur = Math.max(0.05, p.radiantCharge.duration || 0.55);
      const rem = Math.max(0, p.radiantCharge.timer);
      skillBuffs.push({
        id: "charge_radiant",
        icon: p.radiantCharge.spell?.icon || "assets/generated/skill_radiant_cleave.png",
        rem,
        pct: Math.max(0, Math.min(1, 1 - rem / dur)),
        color: "#facc15",
        glow: "rgba(250, 204, 21, 0.65)",
        isCharge: true,
      });
    }
    if (p.valiantCharge && p.valiantCharge.phase === "charge") {
      const dur = Math.max(0.05, p.valiantCharge.duration || 0.45);
      const rem = Math.max(0, p.valiantCharge.timer);
      skillBuffs.push({
        id: "charge_valiant",
        icon: p.valiantCharge.spell?.icon || "assets/generated/skill_valiant_charge.png",
        rem,
        pct: Math.max(0, Math.min(1, 1 - rem / dur)),
        color: "#fbbf24",
        glow: "rgba(251, 191, 36, 0.65)",
        isCharge: true,
      });
    }
    if (p.feastWarlock && p.feastWarlock.timer > 0) {
      const dur = Math.max(0.05, p.feastWarlock.spell?.duration || 2.0);
      skillBuffs.push({
        id: "buff_feast",
        icon: p.feastWarlock.spell?.icon || "assets/generated/reaver/reaver-skill-icons/128x128/reaver_ult_b_feast_of_the_warlock.png",
        rem: p.feastWarlock.timer,
        pct: Math.min(1, p.feastWarlock.timer / dur),
        color: "#f43f5e",
        glow: "rgba(244, 63, 94, 0.55)",
      });
    }
    if (p.pyroBeam && p.pyroBeam.timer > 0) {
      const dur = Math.max(0.05, p.pyroBeam.duration || 2.0);
      skillBuffs.push({
        id: "buff_pyro",
        icon: "assets/generated/skill_pyro_beam.png",
        rem: p.pyroBeam.timer,
        pct: Math.min(1, p.pyroBeam.timer / dur),
        color: "#f97316",
        glow: "rgba(249, 115, 22, 0.55)",
      });
    }
    if (p.rapidSlash && p.rapidSlash.timer > 0) {
      const dur = Math.max(0.05, p.rapidSlash.duration || 1.6);
      skillBuffs.push({
        id: "buff_tempest",
        icon: "assets/generated/skill_radiant_cleave.png",
        rem: p.rapidSlash.timer,
        pct: Math.min(1, p.rapidSlash.timer / dur),
        color: "#fde047",
        glow: "rgba(253, 224, 71, 0.55)",
      });
    }
    if (p.leafTempest && p.leafTempest.timer > 0) {
      const dur = Math.max(0.05, p.leafTempest.duration || 3.5);
      skillBuffs.push({
        id: "buff_leaf",
        icon: "assets/generated/skill_leaf_tempest.png",
        rem: p.leafTempest.timer,
        pct: Math.min(1, p.leafTempest.timer / dur),
        color: "#4ade80",
        glow: "rgba(74, 222, 128, 0.55)",
      });
    }
    if (p.stormField && p.stormField.timer > 0) {
      const dur = Math.max(0.05, p.stormField.duration || 4.0);
      skillBuffs.push({
        id: "buff_storm",
        icon: "assets/generated/skill_tempest_field.png",
        rem: p.stormField.timer,
        pct: Math.min(1, p.stormField.timer / dur),
        color: "#38bdf8",
        glow: "rgba(56, 189, 248, 0.55)",
      });
    }
    if ((p.manaShieldTimer || 0) > 0) {
      skillBuffs.push({
        id: "buff_manashield",
        icon: "assets/generated/skill_mana_shield.png",
        rem: p.manaShieldTimer,
        pct: Math.min(1, p.manaShieldTimer / 5.0),
        color: "#38bdf8",
        glow: "rgba(56, 189, 248, 0.55)",
      });
    }
    if ((p.retributionTimer || 0) > 0) {
      const isReaver = p.heroClass === "reaver";
      skillBuffs.push({
        id: "buff_retribution",
        icon: isReaver ? "assets/generated/reaver/reaver-skill-icons/128x128/reaver_3b_hematic_shroud.png" : "assets/generated/skill_seal_retribution.png",
        rem: p.retributionTimer,
        pct: Math.min(1, p.retributionTimer / (isReaver ? 4.5 : 5.0)),
        color: isReaver ? "#e11d48" : "#facc15",
        glow: isReaver ? "rgba(225, 29, 72, 0.55)" : "rgba(250, 204, 21, 0.55)",
      });
    }
    if ((p.tempAtkTimer || 0) > 0) {
      const isReaver = p.heroClass === "reaver";
      skillBuffs.push({
        id: "buff_tempatk",
        icon: isReaver ? "assets/generated/reaver/reaver-skill-icons/128x128/reaver_3a_pact_of_the_chalice.png" : "assets/generated/skill_battle_rally.jpg",
        rem: p.tempAtkTimer,
        pct: Math.min(1, p.tempAtkTimer / 5.0),
        color: isReaver ? "#fb7185" : "#fb923c",
        glow: isReaver ? "rgba(251, 113, 133, 0.55)" : "rgba(251, 146, 60, 0.55)",
      });
    } else if ((p.hasteTimer || 0) > 0 && !p.feastWarlock && !p.stormField) {
      skillBuffs.push({
        id: "buff_haste",
        icon: "assets/generated/skill_sovereign_grace.png",
        rem: p.hasteTimer,
        pct: Math.min(1, p.hasteTimer / 4.0),
        color: "#34d399",
        glow: "rgba(52, 211, 153, 0.55)",
      });
    }

    const activeIds = new Set(skillBuffs.map((b) => b.id));
    for (const child of [...hudSkillsEl.children]) {
      if (!activeIds.has(child.dataset.buffId)) child.remove();
    }
    for (const sb of skillBuffs) {
      let wrap = hudSkillsEl.querySelector(`[data-buff-id="${sb.id}"]`);
      if (!wrap) {
        wrap = document.createElement("div");
        wrap.className = "hud-skill-buff-wrap";
        wrap.dataset.buffId = sb.id;
        const tile = document.createElement("div");
        tile.className = "hud-skill-buff" + (sb.isCharge ? " is-charge" : "");
        const img = document.createElement("img");
        img.className = "hud-skill-buff-icon";
        img.src = sb.icon;
        img.alt = "";
        tile.appendChild(img);
        const timeEl = document.createElement("span");
        timeEl.className = "hud-skill-buff-time";
        wrap.appendChild(tile);
        wrap.appendChild(timeEl);
        hudSkillsEl.appendChild(wrap);
      }
      const tile = wrap.firstElementChild;
      const timeEl = wrap.lastElementChild;
      if (tile) {
        tile.style.setProperty("--buff-pct", sb.pct.toFixed(3));
        tile.style.setProperty("--buff-color", sb.color);
        tile.style.setProperty("--buff-glow", sb.glow);
      }
      if (timeEl) {
        timeEl.textContent = `${sb.rem.toFixed(1)}s`;
      }
    }
  }

  const pAnimSheet = assets[`${heroPrefix}_${p.anim}`] || assets[`${heroPrefix}_idle`] || assets.gilded_idle;
  portraitCtx.clearRect(0, 0, 64, 64);
  portraitCtx.imageSmoothingEnabled = false;
  drawSheetFrame(portraitCtx, pAnimSheet, animFrame, 4, 4, 56, 56);
  if (mobilePortraitCtx) {
    mobilePortraitCtx.clearRect(0, 0, 44, 44);
    mobilePortraitCtx.imageSmoothingEnabled = false;
    drawSheetFrame(mobilePortraitCtx, pAnimSheet, animFrame, 2, 2, 40, 40);
  }
  const bagHeroCvs = document.getElementById("bag-hero-canvas");
  if (bagHeroCvs && document.getElementById("panel-bag")?.classList.contains("mobile-open")) {
    const bCtx = bagHeroCvs.getContext("2d");
    bCtx.clearRect(0, 0, 144, 144);
    bCtx.imageSmoothingEnabled = false;
    drawSheetFrame(bCtx, pAnimSheet, animFrame, 4, 4, 136, 136);
  }
  if (s.isPvp) {
    const p1HudCvs = document.getElementById("pvp-hud-p1-portrait");
    const p2HudCvs = document.getElementById("pvp-hud-p2-portrait");
    const opp = s.pvpOpponent;
    const oppPrefix = opp?.heroClass === "mage" ? "mage" : opp?.heroClass === "ranger" ? "ranger" : opp?.heroClass === "reaver" ? "reaver" : "gilded";
    const oppSheet = opp ? (assets[`${oppPrefix}_${opp.anim || "idle"}`] || assets[`${oppPrefix}_idle`] || assets.gilded_idle) : null;
    const leftSheet = s.pvpMySlot === 1 ? oppSheet : pAnimSheet;
    const rightSheet = s.pvpMySlot === 1 ? pAnimSheet : oppSheet;
    if (p1HudCvs && leftSheet) {
      const c1 = p1HudCvs.getContext("2d");
      c1.clearRect(0, 0, 44, 44);
      c1.imageSmoothingEnabled = false;
      drawSheetFrame(c1, leftSheet, animFrame, 2, 2, 40, 40, false);
    }
    if (p2HudCvs && rightSheet) {
      const c2 = p2HudCvs.getContext("2d");
      c2.clearRect(0, 0, 44, 44);
      c2.imageSmoothingEnabled = false;
      drawSheetFrame(c2, rightSheet, animFrame, 2, 2, 40, 40, true);
    }
  }
  if ((s.screenFlash || 0) > 0.01) {
    ctx.save();
    ctx.fillStyle = `rgba(248, 244, 255, ${Math.min(0.95, s.screenFlash)})`;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.restore();
  }
  if (!renderMinimap._lastTs || ts - renderMinimap._lastTs >= 150) {
    renderMinimap._lastTs = ts;
    renderMinimap();
  }
}

/** Render active skill charges, telegraphs, and buffs for either the local hero or a PvP rival. */
function drawPowerUpAura(ctx, assets, ts, entity, ez = 0) {
  ctx.save();
  const isReaver = entity.heroClass === "reaver";
  if (isReaver) {
    const pulse = 0.5 + 0.5 * Math.sin(ts * 0.01);
    const gx = entity.x * TILE_SIZE;
    const gy = entity.y * TILE_SIZE - 2 - ez * 0.5;
    const grad = ctx.createRadialGradient(gx, gy, 4, gx, gy, 24 + pulse * 8);
    grad.addColorStop(0, `rgba(244, 63, 94, ${0.32 + pulse * 0.16})`);
    grad.addColorStop(0.6, `rgba(190, 18, 60, ${0.18 + pulse * 0.1})`);
    grad.addColorStop(1, "rgba(190, 18, 60, 0)");
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(gx, gy, 24 + pulse * 8, 0, Math.PI * 2);
    ctx.fill();
  }
  const sheet = isReaver ? (assets.vfx_reaver_pact_chalice || assets.vfx_power_up_aura) : assets.vfx_power_up_aura;
  const meta = isReaver && assets.vfx_reaver_pact_chalice ? VFX_SHEET_META.vfx_reaver_pact_chalice : VFX_SHEET_META.vfx_power_up_aura;
  if (sheet && meta) {
    const prog = isReaver ? ((ts * 0.0014) % 1) : 0;
    const frameIdx = isReaver
      ? 2 + Math.min(9, Math.floor(prog * 10))
      : Math.floor((ts * 0.015) % meta.frames);
    const dw = isReaver ? 44 : 64;
    const dh = dw * (meta.fh / meta.fw);
    const riseY = isReaver ? prog * 12 : 0;
    ctx.globalAlpha = isReaver ? Math.sin(prog * Math.PI) * 0.92 : 0.88;
    if (isReaver) ctx.filter = "sepia(1) saturate(8) hue-rotate(-48deg) brightness(1.05) contrast(1.2)";
    drawGridVfxFrame(
      ctx,
      sheet,
      meta,
      frameIdx,
      entity.x * TILE_SIZE - dw * 0.5,
      entity.y * TILE_SIZE + (isReaver ? -4 - riseY : 14) - ez * 0.5 - dh * (isReaver ? 0.85 : 0.89),
      dw,
      dh
    );
  } else {
    ctx.strokeStyle = isReaver
      ? `rgba(239, 68, 68, ${0.55 + Math.sin(ts * 0.014) * 0.25})`
      : `rgba(251, 146, 60, ${0.55 + Math.sin(ts * 0.014) * 0.25})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(entity.x * TILE_SIZE, entity.y * TILE_SIZE - ez * 0.5, 22, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
}

function drawHasteRegenAura(ctx, assets, ts, entity, ez = 0) {
  const isReaver = entity.heroClass === "reaver";
  const useElectric = Boolean(entity.stormField);
  if (isReaver && !useElectric && (entity.tempAtkTimer || 0) > 0) return;
  ctx.save();
  const sheet = useElectric ? assets.vfx_electrified_aura : assets.vfx_regen_aura;
  const meta = useElectric ? VFX_SHEET_META.vfx_electrified_aura : VFX_SHEET_META.vfx_regen_aura;
  if (sheet && meta) {
    const frameIdx = Math.floor((ts * 0.016) % meta.frames);
    const dw = 64;
    const dh = dw * (meta.fh / meta.fw);
    ctx.globalAlpha = 0.88;
    if (isReaver && !useElectric) ctx.filter = "sepia(1) saturate(8) hue-rotate(-48deg) brightness(0.95) contrast(1.25)";
    drawGridVfxFrame(
      ctx,
      sheet,
      meta,
      frameIdx,
      entity.x * TILE_SIZE - dw * 0.5,
      entity.y * TILE_SIZE + 14 - ez * 0.5 - dh * (useElectric ? 0.84 : 0.89),
      dw,
      dh
    );
  } else {
    ctx.strokeStyle = isReaver
      ? `rgba(244, 63, 94, ${0.55 + Math.sin(ts * 0.014) * 0.25})`
      : `rgba(52, 211, 153, ${0.55 + Math.sin(ts * 0.014) * 0.25})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(entity.x * TILE_SIZE, entity.y * TILE_SIZE - ez * 0.5, 22, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
}

function drawEntityChargesAndAuras(ctx, assets, ts, entity) {
  const ez = entity.z || 0;
  if (entity.radiantCharge) {
    const rc = entity.radiantCharge;
    const prog = Math.min(1, 1 - rc.timer / rc.duration);
    const pxCenter = entity.x * TILE_SIZE;
    const pyCenter = entity.y * TILE_SIZE;
    ctx.save();
    ctx.strokeStyle = `rgba(251, 146, 60, ${0.4 + prog * 0.45})`;
    ctx.fillStyle = `rgba(250, 204, 21, ${0.08 + prog * 0.14})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(pxCenter, pyCenter, 28 - prog * 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.translate(pxCenter, pyCenter);
    if (assets.vfx_ground_slam_shockwave) {
      ctx.imageSmoothingEnabled = false;
      ctx.rotate(rc.angle - Math.PI / 2);
      const sz = 44 + prog * 36;
      ctx.globalAlpha = 0.55 + prog * 0.45;
      ctx.drawImage(assets.vfx_ground_slam_shockwave, -sz / 2, -sz * 0.15, sz, sz);
    } else {
      const arcRad = 22 + prog * 14;
      ctx.rotate(rc.angle);
      ctx.strokeStyle = `rgba(249, 115, 22, ${0.5 + prog * 0.5})`;
      ctx.lineWidth = 5 + prog * 5;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.arc(6, 0, arcRad, -1.05, 1.05);
      ctx.stroke();
    }
    ctx.restore();
  }

  if (entity.ultCharge) {
    const uc = entity.ultCharge;
    const prog = Math.min(1, 1 - uc.timer / uc.duration);
    const radTiles = uc.radius ?? uc.spell?.radii?.[uc.rankIdx] ?? 2.8;
    const radPx = radTiles * TILE_SIZE;
    const pxCenter = entity.x * TILE_SIZE;
    const pyCenter = entity.y * TILE_SIZE;
    ctx.save();
    if (uc.isEclipse) {
      // For PvP rival, also draw ground star & eclipse since rival doesn't run the local pre-sprite pass
      if (entity !== runtime.state?.player) {
        const rcSheet = assets.vfx_blood_ritual_circle;
        const rcMeta = VFX_SHEET_META.vfx_blood_ritual_circle;
        if (rcSheet && rcMeta) {
          const rcFrame = Math.floor((ts * 0.022) % rcMeta.frames);
          const rcSz = radPx * 2.15;
          ctx.save();
          ctx.globalAlpha = 0.92;
          drawGridVfxFrame(ctx, rcSheet, rcMeta, rcFrame, pxCenter - rcSz * 0.5, pyCenter + 14 - rcSz * 0.84, rcSz, rcSz);
          ctx.restore();
        }
        const ecSheet = assets.vfx_reaver_crimson_eclipse;
        const ecMeta = VFX_SHEET_META.vfx_reaver_crimson_eclipse;
        if (ecSheet && ecMeta) {
          const ecFrame = Math.min(ecMeta.frames - 1, Math.floor(prog * ecMeta.frames));
          const ecSz = Math.min(220, radPx * 1.4);
          ctx.save();
          ctx.globalAlpha = 0.96;
          drawGridVfxFrame(ctx, ecSheet, ecMeta, ecFrame, pxCenter - ecSz * 0.5, pyCenter - 28 - ecSz * 0.86 - ez, ecSz, ecSz);
          ctx.restore();
        }
      }
      // Subtle crimson expanding charge ring
      ctx.strokeStyle = `rgba(244, 63, 94, ${0.55 + prog * 0.4})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(pxCenter, pyCenter, radPx * prog, 0, Math.PI * 2);
      ctx.stroke();

      // Bats swirling in front around the ritual circle
      const batSheet = assets.vfx_bat_swarm;
      const batMeta = VFX_SHEET_META.vfx_bat_swarm;
      if (batSheet && batMeta) {
        const batFrame = Math.floor((ts * 0.024) % batMeta.frames);
        const batSz = radPx * 1.55;
        ctx.save();
        ctx.globalAlpha = 0.92;
        drawGridVfxFrame(ctx, batSheet, batMeta, batFrame, pxCenter - batSz * 0.5, pyCenter + 10 - batSz * 0.8 - ez, batSz, batSz);
        ctx.restore();
      }
      ctx.restore();
    } else {
    const grad = ctx.createRadialGradient(pxCenter, pyCenter, 6, pxCenter, pyCenter, radPx);
    grad.addColorStop(0, `rgba(254, 249, 195, ${0.18 + prog * 0.16})`);
    grad.addColorStop(0.65, `rgba(251, 191, 36, ${0.08 + prog * 0.1})`);
    grad.addColorStop(1, "rgba(251, 191, 36, 0.02)");
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(pxCenter, pyCenter, radPx, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.translate(pxCenter, pyCenter);
    ctx.rotate(ts * 0.0006);
    ctx.strokeStyle = `rgba(251, 191, 36, ${0.48 + Math.sin(ts * 0.015) * 0.18})`;
    ctx.lineWidth = 1.6;
    ctx.setLineDash([7, 5]);
    ctx.beginPath();
    ctx.arc(0, 0, radPx, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    ctx.strokeStyle = `rgba(254, 240, 138, ${0.65 + prog * 0.3})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(pxCenter, pyCenter, radPx * prog, 0, Math.PI * 2);
    ctx.stroke();

    const lift = 28 + Math.sin(prog * Math.PI * 0.5) * 10;
    const sy = pyCenter - lift - ez;
    const swordKey = prog < 0.4 ? "charging_sword_stage1" : prog < 0.8 ? "charging_sword_stage2" : "charging_sword_max";
    const swordImg = assets[swordKey];
    if (swordImg) {
      ctx.imageSmoothingEnabled = false;
      const pulse = prog >= 0.8 ? 1 + Math.sin(ts * 0.025) * 0.08 : 1;
      const sz = 52 * pulse;
      ctx.drawImage(swordImg, pxCenter + (entity.facingLeft ? -4 : 4) - sz / 2, sy - sz * 0.62, sz, sz);
    } else {
      ctx.translate(pxCenter + (entity.facingLeft ? -4 : 4), sy);
      ctx.fillStyle = "#fef9c3";
      ctx.strokeStyle = "#f59e0b";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(0, -28);
      ctx.lineTo(4, -6);
      ctx.lineTo(-4, -6);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
    }
  }

  if (entity.valiantCharge) {
    const vc = entity.valiantCharge;
    const ang = Math.atan2(vc.dirY, vc.dirX);
    const sx = vc.startX * TILE_SIZE;
    const sy = vc.startY * TILE_SIZE;
    const spearMaxPx = (vc.spearDistMax || 1.65) * TILE_SIZE;
    const spearEx = sx + Math.cos(ang) * spearMaxPx;
    const spearEy = sy + Math.sin(ang) * spearMaxPx;
    const markX = vc.travelDist > 0.5 ? vc.targetX * TILE_SIZE : spearEx;
    const markY = vc.travelDist > 0.5 ? vc.targetY * TILE_SIZE : spearEy;

    if (vc.phase === "windup") {
      const prog = Math.min(1, 1 - vc.timer / vc.windupDur);
      const eased = 1 - Math.pow(1 - prog, 2.2);
      const spearLen = (0.65 + ((vc.spearDistMax || 1.65) - 0.65) * eased) * TILE_SIZE;
      const tipX = sx + Math.cos(ang) * spearLen;
      const tipY = sy + Math.sin(ang) * spearLen;

      ctx.save();
      ctx.strokeStyle = `rgba(56, 189, 248, ${0.35 + prog * 0.3})`;
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 6]);
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(markX, markY);
      ctx.stroke();

      ctx.setLineDash([]);
      ctx.strokeStyle = `rgba(56, 189, 248, ${0.45 + prog * 0.45})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(markX, markY, 10 + (1 - eased) * 10, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = `rgba(250, 204, 21, ${0.35 + prog * 0.45})`;
      ctx.beginPath();
      ctx.arc(markX, markY, 3.5, 0, Math.PI * 2);
      ctx.fill();

      if (assets.vfx_spear_thrust) {
        const meta = VFX_SHEET_META.vfx_spear_thrust;
        const frameIdx = Math.min(meta.frames - 1, Math.floor(prog * meta.frames));
        const dw = Math.max(48, spearLen + 14);
        const dh = dw * (meta.fh / meta.fw);
        ctx.translate(sx, sy);
        ctx.rotate(ang);
        drawGridVfxFrame(ctx, assets.vfx_spear_thrust, meta, frameIdx, -dw * 0.15, -dh * 0.5, dw, dh);
      } else {
        const grad = ctx.createLinearGradient(sx, sy, tipX, tipY);
        grad.addColorStop(0, "rgba(56, 189, 248, 0.25)");
        grad.addColorStop(0.55, "rgba(250, 204, 21, 0.85)");
        grad.addColorStop(1, "#ffffff");
        ctx.strokeStyle = grad;
        ctx.lineWidth = 7;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(tipX, tipY);
        ctx.stroke();
      }
      ctx.restore();
    } else {
      const hx = entity.x * TILE_SIZE;
      const hy = entity.y * TILE_SIZE;
      const wakeGrad = ctx.createLinearGradient(sx, sy, hx, hy);
      wakeGrad.addColorStop(0, "rgba(56, 189, 248, 0.15)");
      wakeGrad.addColorStop(0.5, "rgba(56, 189, 248, 0.65)");
      wakeGrad.addColorStop(1, "rgba(250, 204, 21, 0.95)");

      ctx.save();
      ctx.strokeStyle = "rgba(56, 189, 248, 0.55)";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(markX, markY, 12, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = wakeGrad;
      ctx.lineWidth = 12;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(hx, hy);
      ctx.stroke();

      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(hx, hy);
      ctx.stroke();

      if (assets.vfx_spear_thrust) {
        const meta = VFX_SHEET_META.vfx_spear_thrust;
        const frameIdx = Math.floor((ts * 0.03) % meta.frames);
        const dw = 68;
        const dh = dw * (meta.fh / meta.fw);
        ctx.translate(hx, hy - ez * 0.5);
        ctx.rotate(ang);
        drawGridVfxFrame(ctx, assets.vfx_spear_thrust, meta, frameIdx, -dw * 0.25, -dh * 0.5, dw, dh);
      } else {
        ctx.translate(hx, hy - ez * 0.5);
        ctx.rotate(ang);
        ctx.fillStyle = "#fde047";
        ctx.beginPath();
        ctx.moveTo(28, 0);
        ctx.lineTo(4, -9);
        ctx.lineTo(4, 9);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }
  }

  if (entity.leap) {
    const radTiles = entity.leap.radius ?? entity.leap.spell?.radii?.[entity.leap.rankIdx] ?? 2.8;
    const radPx = radTiles * TILE_SIZE;
    const lx = entity.x * TILE_SIZE;
    const ly = entity.y * TILE_SIZE;
    const prog = Math.min(1, entity.leap.progress || 0);
    const eased = 1 - Math.pow(1 - prog, 1.75);
    const curRadPx = Math.max(10, radPx * eased);
    ctx.save();
    const grad = ctx.createRadialGradient(lx, ly, 4, lx, ly, curRadPx);
    grad.addColorStop(0, `rgba(254, 249, 195, ${0.18 + eased * 0.14})`);
    grad.addColorStop(0.65, `rgba(250, 204, 21, ${0.08 + eased * 0.1})`);
    grad.addColorStop(1, "rgba(249, 115, 22, 0.02)");
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(lx, ly, curRadPx, 0, Math.PI * 2);
    ctx.fill();

    // Outer max-radius target ring
    ctx.save();
    ctx.translate(lx, ly);
    ctx.rotate(ts * 0.0007);
    ctx.strokeStyle = "rgba(250, 204, 21, 0.52)";
    ctx.lineWidth = 1.5;
    ctx.setLineDash([7, 5]);
    ctx.beginPath();
    ctx.arc(0, 0, radPx, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    // Expanding inner charge ring
    ctx.strokeStyle = `rgba(254, 240, 138, ${0.65 + eased * 0.3})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(lx, ly, curRadPx, 0, Math.PI * 2);
    ctx.stroke();

    // Center focal point for the incoming beam
    ctx.fillStyle = `rgba(255, 255, 255, ${0.45 + eased * 0.45})`;
    ctx.beginPath();
    ctx.arc(lx, ly, 3 + eased * 3.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  if (entity.retributionTimer > 0) {
    if (entity.heroClass === "reaver") {
      const shroudMeta = VFX_SHEET_META.vfx_reaver_shroud_front;
      if (shroudMeta && (assets.vfx_reaver_shroud_front || assets.vfx_reaver_shroud_glow)) {
        const frameIdx = Math.floor((ts * 0.022) % shroudMeta.frames);
        const dw = 92;
        const dh = 92;
        const sx = entity.x * TILE_SIZE - dw * 0.5;
        const sy = entity.y * TILE_SIZE + 14 - ez * 0.5 - dh * 0.82;
        ctx.save();
        if (entity !== runtime.state?.player) {
          ctx.globalAlpha = 0.92;
          if (assets.vfx_reaver_shroud_ground) drawGridVfxFrame(ctx, assets.vfx_reaver_shroud_ground, shroudMeta, frameIdx, sx, sy, dw, dh);
          if (assets.vfx_reaver_shroud_behind) drawGridVfxFrame(ctx, assets.vfx_reaver_shroud_behind, shroudMeta, frameIdx, sx, sy, dw, dh);
        }
        ctx.globalAlpha = 0.95;
        if (assets.vfx_reaver_shroud_front) drawGridVfxFrame(ctx, assets.vfx_reaver_shroud_front, shroudMeta, frameIdx, sx, sy, dw, dh);
        if (assets.vfx_reaver_shroud_glow) {
          ctx.globalCompositeOperation = "lighter";
          ctx.globalAlpha = 0.85;
          drawGridVfxFrame(ctx, assets.vfx_reaver_shroud_glow, shroudMeta, frameIdx, sx, sy, dw, dh);
        }
        ctx.restore();
      }
    } else {
      const radPx = (entity.retributionRadius || 2.1) * TILE_SIZE;
      ctx.save();
      if (assets.vfx_damage_aoe_field) {
        ctx.imageSmoothingEnabled = false;
        ctx.globalAlpha = 0.72 + Math.sin(ts * 0.01) * 0.15;
        ctx.translate(entity.x * TILE_SIZE, entity.y * TILE_SIZE);
        ctx.rotate(ts * 0.001);
        const sz = radPx * 2.12;
        ctx.drawImage(assets.vfx_damage_aoe_field, -sz / 2, -sz / 2, sz, sz);
      } else {
        ctx.strokeStyle = `rgba(239, 68, 68, ${0.55 + Math.sin(ts * 0.012) * 0.25})`;
        ctx.lineWidth = 2.2;
        ctx.setLineDash([6, 4]);
        ctx.beginPath();
        ctx.arc(entity.x * TILE_SIZE, entity.y * TILE_SIZE, radPx, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  if (entity.tempAtkTimer > 0 && entity !== runtime.state?.player) {
    drawPowerUpAura(ctx, assets, ts, entity, ez);
  }
  if (entity.hasteTimer > 0 && entity !== runtime.state?.player) {
    drawHasteRegenAura(ctx, assets, ts, entity, ez);
  }

  if (entity.tempDefTimer > 0 && !(entity.manaShieldTimer > 0) && entity.heroClass !== "reaver") {
    ctx.save();
    if (assets.vfx_aegis_guard) {
      ctx.imageSmoothingEnabled = false;
      ctx.globalAlpha = 0.85 + Math.sin(ts * 0.01) * 0.12;
      ctx.translate(entity.x * TILE_SIZE, entity.y * TILE_SIZE - ez * 0.5);
      ctx.rotate(ts * 0.0022);
      ctx.drawImage(assets.vfx_aegis_guard, -32, -32, 64, 64);
    } else {
      ctx.strokeStyle = `rgba(250, 204, 21, ${0.55 + Math.sin(ts * 0.01) * 0.25})`;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(entity.x * TILE_SIZE, entity.y * TILE_SIZE - ez * 0.5, 19, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  if ((entity.pvpDmgTimer || 0) > 0) {
    ctx.save();
    ctx.strokeStyle = `rgba(250, 204, 21, ${0.65 + Math.sin(ts * 0.014) * 0.25})`;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(entity.x * TILE_SIZE, entity.y * TILE_SIZE - ez * 0.5, 22, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  if ((entity.regenTimer || 0) > 0) {
    ctx.save();
    ctx.strokeStyle = `rgba(34, 197, 94, ${0.65 + Math.sin(ts * 0.012) * 0.25})`;
    ctx.lineWidth = 2;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.arc(entity.x * TILE_SIZE, entity.y * TILE_SIZE - ez * 0.5, 20, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
}

export function renderMinimap() {
  const mmCanvas = document.getElementById("minimap-canvas");
  const s = runtime.state;
  if (!mmCanvas || !s) return;
  const mCtx = mmCanvas.getContext("2d");
  const mw = mmCanvas.width;
  const mh = mmCanvas.height;
  const sx = mw / MAP_W;
  const sy = mh / MAP_H;

  mCtx.fillStyle = "#06080d";
  mCtx.fillRect(0, 0, mw, mh);

  const lvl = s.level;
  const floorCleared = !lvl.isPvp && (lvl.enemies?.length || 0) === 0;
  for (let y = 0; y < MAP_H; y++) {
    for (let x = 0; x < MAP_W; x++) {
      if (!lvl.explored[y][x]) continue;
      const tile = lvl.grid[y][x];
      if (tile === TILE.WALL) mCtx.fillStyle = "#1a2030";
      else if (tile === TILE.STAIRS) {
        if (floorCleared) {
          const blink = Math.sin(performance.now() * 0.009) > 0;
          mCtx.fillStyle = blink ? "#fde047" : "#38bdf8";
        } else {
          mCtx.fillStyle = "#38bdf8";
        }
      }
      else mCtx.fillStyle = lvl.visible[y][x] ? "#4b5b7c" : "#1e2638";
      mCtx.fillRect(Math.floor(x * sx), Math.floor(y * sy), Math.ceil(sx), Math.ceil(sy));
    }
  }

  if (floorCleared && lvl.stairsPos && lvl.explored[lvl.stairsPos.y]?.[lvl.stairsPos.x]) {
    const blink = Math.sin(performance.now() * 0.009) > 0;
    mCtx.save();
    mCtx.strokeStyle = blink ? "#fde047" : "#38bdf8";
    mCtx.lineWidth = 1.4;
    mCtx.strokeRect(
      (lvl.stairsPos.x + 0.5) * sx - (blink ? 3.5 : 2.5),
      (lvl.stairsPos.y + 0.5) * sy - (blink ? 3.5 : 2.5),
      blink ? 7 : 5,
      blink ? 7 : 5
    );
    mCtx.restore();
  }

  if (lvl.isBossFloor && lvl.rooms?.length) {
    const br = lvl.rooms[lvl.rooms.length - 1];
    if (lvl.explored[br.cy]?.[br.cx]) {
      mCtx.strokeStyle = "#ef4444";
      mCtx.lineWidth = 1;
      mCtx.strokeRect(br.x * sx, br.y * sy, br.w * sx, br.h * sy);
    }
  }

  if (Array.isArray(lvl.shops)) {
    for (const shop of lvl.shops) {
      if (!lvl.explored[shop.y]?.[shop.x]) continue;
      mCtx.fillStyle = "#fb923c";
      mCtx.fillRect((shop.x + 0.5) * sx - 2, (shop.y + 0.5) * sy - 2, 4, 4);
    }
  }

  for (const pr of lvl.props || []) {
    if (!lvl.explored[pr.y]?.[pr.x]) continue;
    if (pr.kind === "shrine" && !pr.used) {
      mCtx.fillStyle = "#c084fc";
      mCtx.fillRect((pr.x + 0.5) * sx - 1.5, (pr.y + 0.5) * sy - 1.5, 3, 3);
    } else if (pr.kind === "anvil") {
      mCtx.fillStyle = "#f97316";
      mCtx.fillRect((pr.x + 0.5) * sx - 1.5, (pr.y + 0.5) * sy - 1.5, 3, 3);
    }
  }

  if (Array.isArray(lvl.groundItems)) {
    for (const gItem of lvl.groundItems) {
      const gx = Math.floor(gItem.x);
      const gy = Math.floor(gItem.y);
      if (!lvl.explored[gy]?.[gx]) continue;
      mCtx.fillStyle = getRarityInfo(gItem.item).color;
      mCtx.fillRect(gItem.x * sx - 1.5, gItem.y * sy - 1.5, 3, 3);
    }
  }

  if (s.bossKeyDrop) {
    mCtx.fillStyle = "#facc15";
    mCtx.fillRect(s.bossKeyDrop.x * sx - 1.5, s.bossKeyDrop.y * sy - 1.5, 3, 3);
  }

  mCtx.fillStyle = "#22d3ee";
  mCtx.fillRect(s.player.x * sx - 2, s.player.y * sy - 2, 4, 4);
}
