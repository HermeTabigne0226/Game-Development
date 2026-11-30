import { sfx } from "./audio.js";
import { DIFFICULTIES, HERO_CLASSES, ITEMS, LORE_CODEX, SPELLS, rollEquipmentByFloor } from "./data.js";
import { broadcastPvpAction, notifyLocalPvpDefeat, sendPvpHit } from "./pvp.js";
import { MAP_H, MAP_W, TILE } from "./dungeon.js";
import {
  addFloat,
  addLog,
  canOccupy,
  clearSavedRun,
  distPointToSegment,
  getActiveSpells,
  getDashCooldown,
  getDashMpCost,
  getPlayerStats,
  getRarityInfo,
  getWeaponCategory,
  hasRelic,
  isMobileLayout,
  isTouchOnlyDevice,
  mouse,
  moveWithSlide,
  runtime,
  saveMeta,
  saveRun,
  saveRunToDb,
  spawnBurst,
  spawnGroundDecal,
  spawnGroundItem,
  spawnRing,
  spawnVfxAnim,
  TILE_SIZE,
  touchAim,
  touchMove,
  keys,
} from "./state.js";

export const combatHooks = {
  interactProp: null,
  updateUI: null,
  buildSpellButtons: null,
  openSkillDialog: null,
  endRun: null,
};

export function unlockCodex(id) {
  if (!runtime.meta.unlockedCodex.includes(id)) {
    runtime.meta.unlockedCodex.push(id);
    saveMeta();
    const entry = LORE_CODEX.find((c) => c.id === id);
    if (entry) addLog(`Lore Unlocked: ${entry.title}`, "story");
  }
}

export function recordBestiary(enemy, killed = false) {
  if (!enemy || enemy.isClone) return;
  const id = enemy.id;
  if (!id) return;
  if (!runtime.meta.bestiary) runtime.meta.bestiary = {};
  const rec = runtime.meta.bestiary[id] || { seen: 0, kills: 0 };
  if (!killed) rec.seen += 1;
  else rec.kills += 1;
  runtime.meta.bestiary[id] = rec;
}

export function getAimAngle() {
  const p = runtime.state.player;
  if (touchAim.active) {
    return touchAim.angle;
  }
  if (!isTouchOnlyDevice() && mouse.inside && mouse.x !== null) {
    return Math.atan2(mouse.y - p.y, mouse.x - p.x);
  }
  if (touchMove.active && (Math.abs(touchMove.x) > 0.1 || Math.abs(touchMove.y) > 0.1)) {
    return Math.atan2(touchMove.y, touchMove.x);
  }
  return p.aimAngle;
}

/** Find nearest visible enemy in range (mobile/touch), or aim directly at the mouse cursor (browser). */
function findVisibleTargetPos(p, angle, maxRange, fallbackDist = Math.min(3.8, maxRange * 0.72)) {
  const s = runtime.state;
  const useCursor = !isTouchOnlyDevice() && !touchAim.active && mouse.inside && mouse.x !== null && mouse.y !== null;
  if (useCursor) {
    const mdx = mouse.x - p.x;
    const mdy = mouse.y - p.y;
    const md = Math.hypot(mdx, mdy);
    const targetAng = md > 0.01 ? Math.atan2(mdy, mdx) : angle;
    const cDirX = Math.cos(targetAng);
    const cDirY = Math.sin(targetAng);
    const clampedDist = Math.min(maxRange, md);
    let tx = Math.max(1.5, Math.min(MAP_W - 1.5, p.x + cDirX * clampedDist));
    let ty = Math.max(1.5, Math.min(MAP_H - 1.5, p.y + cDirY * clampedDist));
    if (!canOccupy(tx, ty, 0.2)) {
      let safeDist = 0.6;
      for (let step = 0.3; step <= clampedDist; step += 0.3) {
        if (canOccupy(p.x + cDirX * step, p.y + cDirY * step, 0.25)) safeDist = step;
        else break;
      }
      tx = Math.max(1.5, Math.min(MAP_W - 1.5, p.x + cDirX * safeDist));
      ty = Math.max(1.5, Math.min(MAP_H - 1.5, p.y + cDirY * safeDist));
    }
    p.facingLeft = tx < p.x;
    let hoveredEnemy = null;
    let bestCurDist = 1.05;
    for (const e of s.level.enemies) {
      if (e.isBoss && !s.bossFightStarted) continue;
      if (!s.level.visible[Math.floor(e.y)]?.[Math.floor(e.x)]) continue;
      const cd = Math.hypot(e.x - tx, e.y - ty);
      if (cd < bestCurDist) {
        bestCurDist = cd;
        hoveredEnemy = e;
      }
    }
    return { tx, ty, target: hoveredEnemy };
  }

  const dirX = Math.cos(angle);
  const dirY = Math.sin(angle);
  let bestEnemy = null;
  let bestScore = Infinity;
  for (const e of s.level.enemies) {
    if (e.isBoss && !s.bossFightStarted) continue;
    if (!s.level.visible[Math.floor(e.y)]?.[Math.floor(e.x)]) continue;
    const dx = e.x - p.x;
    const dy = e.y - p.y;
    const d = Math.hypot(dx, dy);
    if (d > maxRange + 0.4) continue;
    let score = d;
    if (d > 0.1) {
      const dot = (dx / d) * dirX + (dy / d) * dirY;
      if (dot < 0.2) score = d + 3.5;
    }
    if (score < bestScore) {
      bestScore = score;
      bestEnemy = e;
    }
  }
  if (bestEnemy) {
    p.facingLeft = bestEnemy.x < p.x;
    return { tx: bestEnemy.x, ty: bestEnemy.y, target: bestEnemy };
  }
  let dist = 0.8;
  for (let step = 0.3; step <= fallbackDist; step += 0.3) {
    if (canOccupy(p.x + dirX * step, p.y + dirY * step, 0.25)) dist = step;
    else break;
  }
  return {
    tx: Math.max(1.5, Math.min(MAP_W - 1.5, p.x + dirX * dist)),
    ty: Math.max(1.5, Math.min(MAP_H - 1.5, p.y + dirY * dist)),
    target: null,
  };
}

export function grantXP(amount) {
  const s = runtime.state;
  const p = s.player;
  const MAX_PLAYER_LEVEL = 30;
  if (p.level >= MAX_PLAYER_LEVEL) {
    p.xp = 0;
    return;
  }
  const scholarRank = runtime.meta.soulForge?.scholar_tome || 0;
  const scaledXp = Math.max(1, Math.round(amount * (1 + scholarRank * 0.12)));
  p.xp += scaledXp;
  while (p.xp >= p.xpNext && p.level < MAX_PLAYER_LEVEL) {
    p.xp -= p.xpNext;
    p.level += 1;
    p.skillPoints = (p.skillPoints || 0) + 1;
    p.xpNext = Math.round(20 + (p.level - 1) * 12 + Math.pow(Math.max(0, p.level - 1), 1.6) * 2);
    const isMage = p.heroClass === "mage";
    const isRanger = p.heroClass === "ranger";
    const isReaver = p.heroClass === "reaver";
    const hpGain = isMage ? 7 : isRanger ? 8 : isReaver ? 14 : 10;
    const mpGain = isMage ? 6 : isRanger ? 4 : isReaver ? 0 : 3;
    const atkGain = isMage ? (p.level % 4 === 0 ? 2 : 1) : isReaver ? (p.level % 3 === 0 ? 0 : 1) : (p.level % 3 === 0 ? 2 : 1);
    const defGain = isMage ? (p.level % 2 === 0 ? 1 : 0) : (isRanger || isReaver) ? (p.level % 3 === 0 ? 0 : 1) : (p.level % 2 === 0 ? 2 : 1);
    const critGain = isRanger && p.level % 3 === 0 ? 1 : 0;
    p.maxHp += hpGain;
    p.maxMp += mpGain;
    p.baseAtk += atkGain;
    p.baseDef += defGain;
    p.baseCrit = (p.baseCrit || 0) + critGain;
    const stats = getPlayerStats();
    p.hp = stats.maxHp;
    p.mp = stats.maxMp;
    sfx.levelUp();
    addFloat(p.x, p.y, "LEVEL UP! +1 SKILL PT", "#facc15");
    spawnBurst(p.x, p.y, "#facc15", 20, 1.3);
    spawnRing(p.x, p.y, 48, "#facc15", 0.45);
    const critMsg = critGain ? `, +${critGain}% CRIT` : "";
    const defMsg = defGain ? `, +${defGain} DEF` : "";
    addLog(`Level ${p.level} reached! +1 Skill Point, +${hpGain} HP, +${mpGain} MP, +${atkGain} ATK${defMsg}${critMsg}.`, "loot");
    if (p.level >= MAX_PLAYER_LEVEL) {
      p.xp = 0;
      addLog("Maximum Level 30 reached!", "story");
      break;
    }
  }
  runtime.uiDirty = true;
  saveRun();
}

export function upgradeSkillById(spellId) {
  const s = runtime.state;
  if (!s || s.runEnded) return false;
  const p = s.player;
  const sp = SPELLS.find((x) => x.id === spellId);
  if (!sp) return false;
  const rank = p.skillRanks[sp.id] || 0;
  if (rank >= sp.maxRank || (p.skillPoints || 0) <= 0) return false;
  const reqHeroLv = sp.reqLevels ? sp.reqLevels[rank] : 1;
  if (p.level < reqHeroLv) return false;

  p.skillPoints -= 1;
  p.skillRanks[sp.id] = rank + 1;
  sfx.levelUp();
  addFloat(p.x, p.y - 0.5, `${sp.name} Lv ${rank + 1}!`, "#facc15");
  spawnVfxAnim(p.x, p.y, "vfx_holy_heal", 74, 0.65, { anchorX: 0.5, anchorY: 0.78 });
  spawnBurst(p.x, p.y, sp.color, 16, 1.2);
  spawnRing(p.x, p.y, 40, "#facc15", 0.35);
  addLog(`${rank === 0 ? "Unlocked" : "Upgraded"} ${sp.name} (Rank ${rank + 1}/${sp.maxRank})!`, "story");

  for (const selector of [`.touch-skill-btn[data-spell-id="${sp.id}"]`, `.spell-btn[data-spell-id="${sp.id}"]`]) {
    const el = document.querySelector(selector);
    if (el) {
      el.classList.remove("skill-upgraded");
      void el.offsetWidth;
      el.classList.add("skill-upgraded");
      setTimeout(() => el.classList.remove("skill-upgraded"), 560);
    }
  }

  runtime.uiDirty = true;
  saveRun();
  return true;
}

export function healPlayer(amount, sourceLabel = null) {
  const s = runtime.state;
  if (!s) return 0;
  const p = s.player;
  const stats = getPlayerStats();
  const finalHeal = Math.max(1, Math.round(amount * (s.isPvp ? 2.2 : 1)));
  const before = p.hp;
  p.hp = Math.min(stats.maxHp, p.hp + finalHeal);
  const gained = Math.max(0, Math.round(p.hp - before));
  if (gained > 0) {
    addFloat(p.x, p.y - 0.35, `+${gained} HP`, "#4ade80");
    if (sourceLabel) addLog(`${sourceLabel} (+${gained} HP).`, "heal");
    const now = performance.now();
    if (!p._lastHealAuraAt || now - p._lastHealAuraAt >= 150) {
      p._lastHealAuraAt = now;
      spawnRing(p.x, p.y, 34, "#ef4444", 0.36);
      spawnBurst(p.x, p.y, "#ef4444", 6, 0.85);
      if (s.isPvp) {
        broadcastPvpAction({ kind: "ring", x: p.x, y: p.y, radPx: 34, color: "#ef4444", dur: 0.36 });
      }
    }
  }
  runtime.uiDirty = true;
  return gained;
}

export function damageEnemy(enemy, rawDmg, isCrit = false, sourceLabel = "strike", knockX = 0, knockY = 0, options = {}) {
  const s = runtime.state;
  if (!s || !enemy || enemy.hp <= 0) return;
  const p = s.player;
  const stats = getPlayerStats();

  if ((enemy.evadeTimer || 0) > 0 && !options.ignoreDodge) {
    addFloat(enemy.x, enemy.y - 0.45, "DODGED!", "#38bdf8");
    spawnBurst(enemy.x, enemy.y, "#38bdf8", 8, 0.9);
    addLog(`${enemy.name} dodged your ${sourceLabel}!`, "info");
    return;
  }

  // Clockwork Sentinel frontal shield check
  let shieldMult = 1.0;
  if (
    enemy.role === "shielded" &&
    !options.bypassShield &&
    !options.isAoe &&
    !options.pierce &&
    (enemy.stunTimer || 0) <= 0 &&
    (enemy.frozenTimer || 0) <= 0 &&
    (enemy.sunderTimer || 0) <= 0
  ) {
    const attackFromFront = enemy.facingLeft ? p.x < enemy.x : p.x > enemy.x;
    if (attackFromFront) {
      shieldMult = 0.4;
      sfx.shieldClang();
      spawnBurst(enemy.x, enemy.y, "#e2e8f0", 12, 1.25);
      spawnBurst(enemy.x, enemy.y, "#94a3b8", 8, 0.9);
      spawnRing(enemy.x, enemy.y, 22, "#e2e8f0", 0.2, { lineWidth: 2.5 });
      spawnRing(enemy.x, enemy.y, 14, "#64748b", 0.16, { lineWidth: 2 });
      spawnVfxAnim(enemy.x, enemy.y, "vfx_shield_bubble", 48, 0.28, { alpha: 0.78 });
      const now = performance.now();
      if (now - (enemy._lastShieldFloatAt || 0) >= 3000) {
        enemy._lastShieldFloatAt = now;
        addFloat(enemy.x, enemy.y - 0.55, "SHIELDED!", "#e2e8f0");
      }
    }
  }

  // Interrupt Malakor's Dark Mending channel on crit or heavy skill
  if (enemy.bossAction?.type === "dark_mend" && (isCrit || options.canInterrupt)) {
    enemy.bossAction = null;
    enemy.stunTimer = Math.max(enemy.stunTimer || 0, 1.2);
    sfx.smite();
    addFloat(enemy.x, enemy.y - 0.65, "INTERRUPTED!", "#38bdf8");
    spawnRing(enemy.x, enemy.y, 40, "#38bdf8", 0.35);
    addLog(`Interrupted ${enemy.name}'s Dark Mending and stunned them!`, "story");
  }

  let modDmg = rawDmg * shieldMult;
  if (hasRelic("frost_core", p) && ((enemy.chilled || 0) > 0 || (enemy.frozenTimer || 0) > 0)) {
    modDmg *= 1.2;
  }
  if (hasRelic("hemorrhage_crest", p) && (enemy.bleedTimer || 0) > 0) {
    modDmg *= 1.18;
  }
  if (options.isSkill && hasRelic("arcane_prism", p) && Math.random() < 0.25) {
    const beforeMp = p.mp || 0;
    p.mp = Math.min(stats.maxMp, beforeMp + 1);
    if (p.mp > beforeMp) addFloat(p.x, p.y - 0.55, "+1 MP · PRISM", "#c084fc");
  }
  if (stats.setPassives.has("voidbreaker_slayer") && (enemy.isBoss || enemy.isElite)) {
    modDmg *= 1.2;
  }
  if (stats.setPassives.has("sovereign_fury") && options.isSkill) {
    modDmg *= 1.2;
  }

  if (enemy.isPvpPlayer) {
    if (options.isSkill) {
      if (p.heroClass === "mage") modDmg *= 0.92;
      else if (p.heroClass === "gilded") modDmg *= 1.15;
      else if (p.heroClass === "ranger") modDmg *= 1.02;
      else if (p.heroClass === "reaver") modDmg *= 1.08;
    } else {
      if (p.heroClass === "ranger") modDmg *= 0.62;
      else if (p.heroClass === "mage") modDmg *= 0.75;
      else if (p.heroClass === "gilded") modDmg *= 1.05;
      else if (p.heroClass === "reaver") modDmg *= 1.0;
    }
    if ((p.chaliceLifestealTimer || 0) > 0 && !options.isReflect) {
      healPlayer(3, "Pact of the Chalice");
    }
    if ((p.pvpDmgTimer || 0) > 0) modDmg *= p.pvpDmgMult || 1.3;
    const outDmg = Math.max(4, Math.round(modDmg * 1.45));
    enemy.hurtTimer = 0.16;
    s.shake = Math.max(s.shake, isCrit ? 5 : 2.5);
    addFloat(enemy.x, enemy.y, `${outDmg}${isCrit ? "!" : ""}`, isCrit ? "#fde047" : "#f87171");
    spawnBurst(enemy.x, enemy.y, isCrit ? "#fde047" : "#ef4444", isCrit ? 12 : 8);
    sendPvpHit({
      dmg: outDmg,
      isCrit,
      source: sourceLabel,
      knockX,
      knockY,
      stunDur: options.stunDur || 0,
      freezeDur: options.freezeDur || 0,
      chillDur: options.chillDur || 0,
      sunderDur: options.sunderDur || 0,
      isSkill: Boolean(options.isSkill),
      isRanged: Boolean(options.isRanged || options.isAoe || p.heroClass !== "gilded"),
    });
    if (isCrit && p.heroClass === "gilded") {
      for (const sp of getActiveSpells(p)) {
        if ((s.spellCooldowns[sp.id] || 0) > 0) {
          s.spellCooldowns[sp.id] = Math.max(0, s.spellCooldowns[sp.id] - 0.5);
        }
      }
    }
    return;
  }

  if (enemy.isBoss && !options.isSkill) {
    modDmg *= 0.82;
  }

  const baseDef = (enemy.def || 0) + (enemy.bonusDef || 0);
  const sunderPenalty = (enemy.sunderTimer || 0) > 0 ? Math.max(3, Math.floor(baseDef * 0.35)) : 0;
  const effectiveDef = Math.max(0, baseDef - sunderPenalty);
  const flatBlock = Math.floor(effectiveDef * 0.32);
  const pctMult = 100 / (100 + effectiveDef * 2.5);
  const dmg = Math.max(1, Math.round(Math.max(1, modDmg - flatBlock) * pctMult));
  enemy.hp -= dmg;
  enemy.hurtTimer = 0.16;
  enemy.kbX += knockX;
  enemy.kbY += knockY;
  if (options.freezeDur && enemy.hp > 0) {
    enemy.frozenTimer = Math.max(enemy.frozenTimer || 0, options.freezeDur);
    enemy.frozenMaxTimer = Math.max(enemy.frozenMaxTimer || 0, enemy.frozenTimer);
    sfx.frozen();
  }
  if (options.stunDur && enemy.hp > 0) {
    enemy.stunTimer = Math.max(enemy.stunTimer || 0, options.stunDur);
  }
  s.shake = Math.max(s.shake, isCrit ? 5 : 2.5);
  if (isCrit) {
    s.hitstop = Math.max(s.hitstop, 0.03);
    sfx.critHit();
  }

  addFloat(enemy.x, enemy.y, `${dmg}${isCrit ? "!" : ""}`, isCrit ? "#fde047" : "#f87171");
  spawnBurst(enemy.x, enemy.y, isCrit ? "#fde047" : "#ef4444", isCrit ? 12 : 8);
  addLog(`Your ${sourceLabel} hits ${enemy.name} for ${dmg} damage${isCrit ? " (CRIT!)" : ""}.`, "combat");
  if ((p.chaliceLifestealTimer || 0) > 0 && !options.isReflect) {
    healPlayer(3, "Pact of the Chalice");
  }

  if (!options.noOnHit) {
    // Sunfire 4pc burn
    if (stats.setPassives.has("sunfire_burn")) {
      enemy.burnTimer = 3.0;
      enemy.burnDmg = Math.max(2, Math.round(stats.atk * 0.18));
    }

    // Weapon / Sub-weapon Rarity Passives (Bleed / Arcane Burn)
    if (Array.isArray(stats.onHitEffects) && enemy.hp > 0) {
      for (const eff of stats.onHitEffects) {
        if (Math.random() < eff.chance) {
          if (eff.kind === "burn") {
            enemy.burnTimer = Math.max(enemy.burnTimer || 0, eff.dur);
            enemy.burnDmg = Math.max(enemy.burnDmg || 0, eff.dmg);
          } else {
            const firstBleed = (enemy.bleedTimer || 0) <= 0;
            enemy.bleedTimer = Math.max(enemy.bleedTimer || 0, eff.dur);
            enemy.bleedDmg = Math.max(enemy.bleedDmg || 0, eff.dmg);
            if (firstBleed) addFloat(enemy.x, enemy.y - 0.35, "BLEED!", "#f87171");
          }
        }
      }
    }

    // Gilded Knight Passive: Crits reduce active skill cooldowns by 0.5s
    if (isCrit && p.heroClass === "gilded") {
      for (const sp of getActiveSpells(p)) {
        if ((s.spellCooldowns[sp.id] || 0) > 0) {
          s.spellCooldowns[sp.id] = Math.max(0, s.spellCooldowns[sp.id] - 0.5);
        }
      }
    }

    // Sylvan Ranger 4pc: Crits grant Windstep Haste
    if (isCrit && stats.setPassives.has("ranger_windstep")) {
      p.hasteTimer = Math.max(p.hasteTimer || 0, 2.0);
    }

    // Crimson Fang Relic: Crits heal 2 HP
    if (isCrit && hasRelic("vampiric_fang", p)) {
      healPlayer(2, "Crimson Fang");
    }

    // Stormcaller Sigil Relic: Every 4th hit arcs lightning to up to 2 nearby enemies (or strikes target in 1v1)
    if (hasRelic("storm_sigil", p)) {
      p.hitCounter = (p.hitCounter || 0) + 1;
      if (p.hitCounter >= 4) {
        p.hitCounter = 0;
        const nearby = s.level.enemies
          .filter((other) => other.uid !== enemy.uid && other.hp > 0 && Math.hypot(other.x - enemy.x, other.y - enemy.y) <= 4.2)
          .sort((a, b) => Math.hypot(a.x - enemy.x, a.y - enemy.y) - Math.hypot(b.x - enemy.x, b.y - enemy.y))
          .slice(0, 2);
        const chainTargets = nearby.length > 0 ? nearby : (enemy.hp > 0 ? [enemy] : []);
        if (chainTargets.length > 0) {
          sfx.smite();
          const arcDmg = Math.max(2, Math.round(stats.atk * 0.65));
          let curX = nearby.length > 0 ? enemy.x : p.x;
          let curY = nearby.length > 0 ? enemy.y : p.y;
          for (const ct of chainTargets) {
            const segDist = Math.hypot(ct.x - curX, ct.y - curY);
            const segPx = Math.max(48, segDist * TILE_SIZE);
            const segAngle = Math.atan2(ct.y - curY, ct.x - curX);
            spawnVfxAnim(curX, curY, "vfx_chain_lightning", segPx, 0.38, { angle: segAngle, anchorX: 0, anchorY: 0.5 });
            spawnVfxAnim(ct.x, ct.y, "vfx_lightning_impact", 56, 0.32);
            spawnRing(ct.x, ct.y, 26, "#38bdf8", 0.25);
            addFloat(ct.x, ct.y - 0.5, "CHAIN LIGHTNING!", "#38bdf8");
            if (s.isPvp) {
              broadcastPvpAction({ kind: "vfx", x: curX, y: curY, sheetKey: "vfx_chain_lightning", sizePx: segPx, duration: 0.38, angle: segAngle, anchorX: 0, anchorY: 0.5 });
            }
            damageEnemy(ct, arcDmg, false, "Stormcaller Sigil", 0, 0, { noOnHit: true, isAoe: true });
            curX = ct.x;
            curY = ct.y;
          }
        }
      }
    }
  }

  if (!options.isReflect && !enemy.isClone && (enemy.reflectTimer || 0) > 0 && enemy.hp > 0) {
    const reflectDmg = Math.max(1, Math.round(dmg * (enemy.reflectPct || 0.35)));
    const dx = p.x - enemy.x;
    const dy = p.y - enemy.y;
    const dist = Math.max(0.01, Math.hypot(dx, dy));
    spawnBurst(enemy.x, enemy.y, "#fde047", 6, 0.8);
    hurtPlayer(reflectDmg, `${enemy.name}'s Golden Reflect`, (dx / dist) * 2.0, (dy / dist) * 2.0, { isReflect: true });
  }

  if (enemy.hp <= 0) {
    if (enemy.isBoss && !enemy.enraged && combatHooks.startBossPhase2Transition) {
      combatHooks.startBossPhase2Transition(enemy);
      return;
    }
    sfx.loot();
    if (!enemy.isClone) {
      s.kills += 1;
      recordBestiary(enemy, true);
      const goldMult = hasRelic("greedy_idol", p) ? 1.35 : 1.0;
      const goldEarned = Math.round((enemy.gold || 0) * goldMult);
      p.gold += goldEarned;

      if (hasRelic("mana_siphon", p)) {
        const beforeMp = p.mp || 0;
        p.mp = Math.min(stats.maxMp, beforeMp + 3);
        const gainedMp = Math.round(p.mp - beforeMp);
        if (gainedMp > 0) addFloat(p.x, p.y - 0.55, `+${gainedMp} MP · SIPHON`, "#60a5fa");
      }
      if (hasRelic("blood_pact_sigil", p)) {
        healPlayer(3, "Blood Pact Sigil");
      }
      if (stats.setPassives.has("crimson_harvest")) {
        healPlayer(5);
      }
    }
    s.hitstop = Math.max(s.hitstop, 0.035);
    spawnBurst(enemy.x, enemy.y, enemy.isBoss ? "#facc15" : enemy.isClone ? "#c084fc" : enemy.isElite ? enemy.eliteColor : "#fb7185", enemy.isBoss ? 28 : 14, 1.25);
    if (enemy.isClone) {
      addLog(`Shattered ${enemy.name}!`, "combat");
    } else {
      addLog(`${enemy.name} defeated! (+${enemy.xp} XP, +${enemy.gold} Gold)`, "loot");
      grantXP(enemy.xp);
    }

    if (enemy.isBoss) {
      handleBossDefeated(enemy);
    } else if (!enemy.isClone) {
      if (enemy.isElite) {
        const drop = Math.random() < 0.8
          ? rollEquipmentByFloor(s.floor, "elite")
          : Math.random() < 0.55 ? ITEMS.health_potion : ITEMS.mana_potion;
        const rInfo = getRarityInfo(drop);
        spawnGroundItem(drop, enemy.x, enemy.y);
        addFloat(enemy.x, enemy.y - 0.35, `Elite Drop: ${drop.name}!`, rInfo.color);
        addLog(`Elite ${enemy.name} dropped [${rInfo.label}] ${drop.name}!`, "loot");
      } else {
        const mobRoll = Math.random();
        if (mobRoll < 0.08) {
          const drop = rollEquipmentByFloor(s.floor, "enemy");
          const rInfo = getRarityInfo(drop);
          spawnGroundItem(drop, enemy.x, enemy.y);
          addFloat(enemy.x, enemy.y - 0.35, `Dropped ${drop.name}`, rInfo.color);
          addLog(`${enemy.name} dropped [${rInfo.label}] ${drop.name}.`, "loot");
        } else if (mobRoll < 0.32) {
          const r = Math.random();
          const drop = r < 0.22
            ? ITEMS.small_health_potion
            : r < 0.38
              ? ITEMS.small_mana_potion
              : r < 0.48
                ? ITEMS.medium_health_potion
                : r < 0.56
                  ? ITEMS.medium_mana_potion
                  : r < 0.61
                    ? ITEMS.health_potion
                    : r < 0.65
                      ? ITEMS.mana_potion
                      : r < 0.75
                        ? ITEMS.green_apple
                        : r < 0.83
                          ? ITEMS.aged_cheese
                          : r < 0.90
                            ? ITEMS.fried_egg
                            : r < 0.94
                              ? ITEMS.hearty_pie
                              : r < 0.97
                                ? ITEMS.wax_candle
                                : Math.random() < 0.60 ? ITEMS.copper_key : (Math.random() < 0.8 ? ITEMS.silver_key : ITEMS.golden_chalice);
          spawnGroundItem(drop, enemy.x, enemy.y);
          addFloat(enemy.x, enemy.y - 0.35, `Dropped ${drop.name}`, drop.grantGold ? "#facc15" : "#fde047");
          addLog(`${enemy.name} dropped ${drop.name} on the ground.`, "loot");
        }
      }
    }

    s.level.enemies = s.level.enemies.filter((e) => e.uid !== enemy.uid);
    if (!enemy.isBoss && !enemy.isClone && !s.level.isBossFloor) {
      const left = s.level.enemies.filter((e) => !e.isBoss && !e.isClone).length;
      if (left === 0 && s.level.stairsPos) {
        const { x, y } = s.level.stairsPos;
        s.level.grid[y][x] = TILE.STAIRS;
        s.level.explored[y][x] = true;
        spawnBurst(x + 0.5, y + 0.5, "#94a3b8", 18, 1.2);
        spawnRing(x + 0.5, y + 0.5, 42, "#cbd5e1", 0.45);
        addFloat(p.x, p.y - 0.6, "STAIRS UNLOCKED!", "#38bdf8");
        addLog("All enemies defeated! The stone stairs to the next floor have appeared.", "story");
      }
    }
    if (!enemy.isBoss && !enemy.isClone && s.level.isBossFloor) {
      const nonBossLeft = s.level.enemies.filter((e) => !e.isBoss && !e.isClone).length;
      if (nonBossLeft === 0 && !s.hasBossKey && !s.bossKeyDrop) {
        s.bossKeyDrop = { x: enemy.x, y: enemy.y };
        addFloat(enemy.x, enemy.y - 0.4, "BOSS KEY DROPPED!", "#facc15");
        spawnBurst(enemy.x, enemy.y, "#facc15", 20, 1.3);
        addLog("The last guardian dropped the Boss Key! Look to the Boss Chamber.", "story");

        const rooms = s.level.rooms || [];
        const bossRoom = rooms[rooms.length - 1];
        if (bossRoom) {
          for (let y = Math.max(0, bossRoom.y - 1); y <= Math.min(MAP_H - 1, bossRoom.y + bossRoom.h); y++) {
            for (let x = Math.max(0, bossRoom.x - 1); x <= Math.min(MAP_W - 1, bossRoom.x + bossRoom.w); x++) {
              s.level.explored[y][x] = true;
            }
          }
          s.camReveal = {
            targetX: bossRoom.cx + 0.5,
            targetY: bossRoom.cy + 0.5,
            timer: 2.3,
            duration: 2.3,
          };
        }
      }
    }
    runtime.uiDirty = true;
  }
}

export function handleBossDefeated(boss) {
  const s = runtime.state;
  for (const cl of s.level.enemies) {
    if (cl.isClone) spawnBurst(cl.x, cl.y, "#c084fc", 12, 0.9);
  }
  s.level.enemies = s.level.enemies.filter((e) => !e.isClone);

  const shardIdx = boss.shardIndex;
  const bonus = DIFFICULTIES[s.difficulty]?.shardBonus || 0;
  if (shardIdx !== undefined && s.floor <= 12) {
    s.shardsCollected[shardIdx] = true;
    runtime.meta.soulShards += 3 + bonus;
    saveMeta();
    addLog(`You reclaimed Crown Shard ${shardIdx + 1}! (+${3 + bonus} Soul Shards)`, "story");
  } else {
    const abyssShards = 2 + bonus;
    runtime.meta.soulShards += abyssShards;
    saveMeta();
    addLog(`Vanquished ${boss.name} in Endless Abyss! (+${abyssShards} Soul Shards)`, "story");
  }

  const bossDrop = rollEquipmentByFloor(s.floor, "boss");
  if (bossDrop) {
    const rInfo = getRarityInfo(bossDrop);
    spawnGroundItem(bossDrop, boss.x, boss.y);
    addFloat(boss.x, boss.y - 0.5, `${rInfo.label}: ${bossDrop.name}!`, rInfo.color);
    addLog(`${boss.name} dropped [${rInfo.label}] ${bossDrop.name}!`, "loot");
  }

  for (const pr of s.level.props) {
    if (pr.kind === "door" && pr.locked) {
      pr.locked = false;
      pr.opened = true;
      pr.solid = false;
    }
  }
  const bossBar = document.getElementById("boss-hud-bar");
  if (bossBar) bossBar.hidden = true;

  if (s.floor === 16 && !s.isEndless) {
    runtime.meta.victories += 1;
    runtime.meta.soulShards += 5 + bonus;
    saveMeta();
    endRun(true);
    return;
  }

  const { x, y } = s.level.stairsPos;
  s.level.grid[y][x] = TILE.STAIRS;
  spawnBurst(x + 0.5, y + 0.5, "#38bdf8", 24, 1.4);
  spawnRing(x + 0.5, y + 0.5, 56, "#38bdf8", 0.6);
  addLog("The sanctum seal breaks! Stairs to the next floor have appeared.", "story");
  runtime.uiDirty = true;
}

export function performMeleeAttack() {
  const s = runtime.state;
  if (!s || s.runEnded || s.dyingTimer > 0 || (s.pvpIntroTimer || 0) > 0) return;
  const p = s.player;
  if (
    (p.stunTimer || 0) > 0 ||
    (p.frozenTimer || 0) > 0 ||
    p.attackCd > 0 ||
    p.pyroBeam ||
    p.ultCharge ||
    p.valiantCharge ||
    p.radiantCharge ||
    p.rapidSlash ||
    p.leap
  ) return;

  const angle = getAimAngle();
  p.aimAngle = angle;
  p.facingLeft = Math.cos(angle) < 0;
  const stats = getPlayerStats();
  const weapon = p.equipment?.weapon;
  const isRanged =
    weapon && (weapon.weaponType === "bow" || weapon.weaponType === "wand" || weapon.weaponType === "staff" || weapon.ranged);

  p.basicShotCount = (p.basicShotCount || 0) + 1;
  const isKeenShot = p.heroClass === "ranger" && p.basicShotCount % 3 === 0;
  const isResonanceShot = p.heroClass === "mage" && p.basicShotCount % 3 === 0;

  if (isRanged) {
    const isBow = weapon.weaponType === "bow" || weapon.projectileKind === "arrow" || weapon.projectileKind === "fire_arrow";
    p.anim = isBow && p.heroClass === "ranger" ? "bow" : "attack";
    p.animTimer = 0.22;
    const rangerPvpCd = (p.pvpAtkSpdTimer || 0) > 0 ? 0.22 : 0.32;
    p.attackCd = s.isPvp
      ? (p.heroClass === "ranger" ? rangerPvpCd : 0.54)
      : (weapon.attackCd || 0.36);

    const isCrit = Math.random() * 100 < stats.crit;
    const critMult = s.isPvp ? 1.5 : 1.4;
    const procMult = s.isPvp ? 1.35 : 1.2;
    const bonusShotMult = (isKeenShot || isResonanceShot) ? procMult : 1;
    const baseDmg = Math.round(stats.atk * (isCrit ? critMult : 1) * bonusShotMult);
    const speed = (weapon.projSpeed || (isBow ? 13.0 : 12.0)) * ((isKeenShot || isResonanceShot) ? 1.18 : 1);
    const projKind = isResonanceShot
      ? "arcane_orb"
      : weapon.projectileKind || (isBow ? "arrow" : "magic_missile");
    const color = isKeenShot
      ? "#4ade80"
      : isResonanceShot
        ? "#c084fc"
        : weapon.projColor || (isBow ? "#fde047" : "#38bdf8");

    if (isBow) sfx.arrow();
    else sfx.magicOrb();

    if (isKeenShot) {
      addFloat(p.x, p.y - 0.5, "KEEN SHOT!", "#4ade80");
    } else if (isResonanceShot) {
      p.mp = Math.min(stats.maxMp, p.mp + 2);
      runtime.uiDirty = true;
      if (!s.isPvp) addFloat(p.x, p.y - 0.5, "RESONANCE +2 MP!", "#c084fc");
    }

    const pushShot = (shotAng, dmgVal, radScale = 1, pierce = false) => {
      s.projectiles.push({
        x: p.x + Math.cos(shotAng) * 0.42,
        y: p.y + Math.sin(shotAng) * 0.42,
        vx: Math.cos(shotAng) * speed,
        vy: Math.sin(shotAng) * speed,
        radius: (isBow ? 0.22 : isResonanceShot ? 0.32 : 0.26) * radScale,
        color,
        dmg: dmgVal,
        isCrit,
        isEnemy: false,
        isArrow: isBow,
        isMagicOrb: !isBow,
        projKind,
        pierce,
        hitIds: pierce ? new Set() : null,
        fireTrail: weapon.projectileKind === "fire_arrow",
        chill: weapon.chill || 0,
        life: 0.92,
        label: isKeenShot ? "Keen Quiver" : isResonanceShot ? "Arcane Resonance" : weapon.name,
      });
      if (s.isPvp) {
        broadcastPvpAction({
          kind: "projectile",
          x: p.x + Math.cos(shotAng) * 0.42,
          y: p.y + Math.sin(shotAng) * 0.42,
          vx: Math.cos(shotAng) * speed,
          vy: Math.sin(shotAng) * speed,
          radius: (isBow ? 0.22 : isResonanceShot ? 0.32 : 0.26) * radScale,
          color,
          isArrow: isBow,
          isMagicOrb: !isBow,
          projKind,
          pierce,
          life: 0.92,
        });
      }
    };

    pushShot(angle, baseDmg, (isKeenShot || isResonanceShot) ? 1.15 : 1, isKeenShot || isResonanceShot);

    if (hasRelic("twin_fletch", p) && Math.random() < 0.35) {
      const side = Math.random() < 0.5 ? 0.14 : -0.14;
      pushShot(angle + side, Math.max(1, Math.round(baseDmg * 0.55)), 0.85, false);
      addFloat(p.x, p.y - 0.55, "TWIN-FLETCH!", "#4ade80");
    }

    spawnBurst(p.x + Math.cos(angle) * 0.4, p.y + Math.sin(angle) * 0.4, color, 4, 0.55);
    return;
  }

  p.anim = "attack";
  p.animTimer = 0.24;
  p.attackCd = s.isPvp ? (p.heroClass === "ranger" ? 0.32 : p.heroClass === "reaver" ? 0.44 : 0.50) : 0.34;
  p._slashFlip = !p._slashFlip;
  p._comboCount = ((p._comboCount || 0) + 1) % 3;
  const isSanguineCleave = p.heroClass === "reaver" && p.basicShotCount % 3 === 0;
  const slashVariant = (weapon?.chill || isKeenShot || (p.heroClass === "gilded" && p._comboCount === 2)) ? "steel_cyan" : "gold";
  const slashColor = isSanguineCleave ? "#ef4444" : (slashVariant === "steel_cyan" ? "#38bdf8" : (isKeenShot ? "#4ade80" : (p.heroClass === "reaver" ? "#f43f5e" : "#fde047")));
  const slashSheetKey = isSanguineCleave
    ? "vfx_reaver_slash_3"
    : p.heroClass === "reaver"
      ? (p._comboCount === 1 ? "vfx_reaver_slash_2" : "vfx_reaver_slash_1")
      : p.heroClass === "gilded"
        ? (p._comboCount === 2 ? "vfx_sword_combo" : "vfx_quickdraw_slash")
        : null;
  const slashLife = slashSheetKey === "vfx_sword_combo" ? 0.25 : 0.21;
  moveWithSlide(p, Math.cos(angle) * 0.18, Math.sin(angle) * 0.18, 0.28);

  s.slashes.push({
    x: p.x * TILE_SIZE,
    y: p.y * TILE_SIZE,
    angle,
    radius: isSanguineCleave ? 46 : 38,
    life: slashLife,
    maxLife: slashLife,
    variant: slashVariant,
    sheetKey: slashSheetKey,
    flipY: p._slashFlip,
    color: slashColor,
  });
  if (s.isPvp) broadcastPvpAction({ kind: "slash", x: p.x, y: p.y, angle, radius: isSanguineCleave ? 46 : 38, variant: slashVariant, sheetKey: slashSheetKey, flipY: p._slashFlip, color: slashColor, life: slashLife });
  sfx.slash();

  const reach = isSanguineCleave ? 1.85 : 1.55;
  let hitAny = false;

  for (const e of [...s.level.enemies]) {
    const dx = e.x - p.x;
    const dy = e.y - p.y;
    const dist = Math.hypot(dx, dy);
    if (dist <= reach) {
      const angToEnemy = Math.atan2(dy, dx);
      let diff = Math.abs(angToEnemy - angle);
      if (diff > Math.PI) diff = Math.PI * 2 - diff;
      if (diff <= (isSanguineCleave ? 1.5 : 1.25) || dist < 0.7) {
        const isCrit = Math.random() * 100 < stats.crit;
        const sanguineMult = isSanguineCleave ? 1.25 : 1;
        const dmg = Math.round(stats.atk * (isCrit ? (s.isPvp ? 1.65 : 1.4) : 1) * sanguineMult);
        const nx = dist > 0.01 ? dx / dist : Math.cos(angle);
        const ny = dist > 0.01 ? dy / dist : Math.sin(angle);
        damageEnemy(e, dmg, isCrit, isSanguineCleave ? "Sanguine Thirst" : "blade", nx * 3.8, ny * 3.8);
        hitAny = true;
      }
    }
  }
  if (isSanguineCleave && hitAny) {
    const leech = Math.max(2, Math.round(stats.maxHp * (s.isPvp ? 0.04 : 0.06)));
    healPlayer(leech, "Sanguine Thirst");
    spawnRing(p.x, p.y, 38, "#ef4444", 0.25);
  }

  if (isSanguineCleave) {
    const waveDmg = Math.max(3, Math.round(stats.atk * 0.85));
    const waveSpeed = 13.5;
    const wx = p.x + Math.cos(angle) * 0.55;
    const wy = p.y + Math.sin(angle) * 0.55;
    s.projectiles.push({
      x: wx,
      y: wy,
      vx: Math.cos(angle) * waveSpeed,
      vy: Math.sin(angle) * waveSpeed,
      radius: 0.45,
      color: "#ef4444",
      dmg: waveDmg,
      isCrit: Math.random() * 100 < stats.crit,
      isEnemy: false,
      isArrow: true,
      projKind: "blood_wave",
      pierce: false,
      hitIds: new Set(),
      bleed: 2.0,
      life: 0.42,
      label: "Sanguine Wave",
    });
    spawnVfxAnim(wx, wy, "vfx_reaver_slash_3", 84, 0.34, {
      angle,
      filter: "sepia(1) saturate(8) hue-rotate(-48deg) brightness(0.95) contrast(1.25)",
    });
    spawnRing(wx, wy, 42, "#ef4444", 0.28);
    spawnBurst(wx, wy, "#ef4444", 12, 1.15);
    if (s.isPvp) {
      broadcastPvpAction({ kind: "vfx_anim", x: wx, y: wy, sheetKey: "vfx_reaver_slash_3", sizePx: 84, duration: 0.34, angle });
      broadcastPvpAction({ kind: "projectile", x: wx, y: wy, vx: Math.cos(angle) * waveSpeed, vy: Math.sin(angle) * waveSpeed, radius: 0.45, color: "#ef4444", isArrow: true, projKind: "blood_wave", pierce: false, life: 0.42 });
    }
  }

  for (const pr of s.level.props) {
    if (!pr.solid || !["crate", "barrel", "urn"].includes(pr.kind)) continue;
    const dx = pr.x + 0.5 - p.x;
    const dy = pr.y + 0.5 - p.y;
    if (Math.hypot(dx, dy) <= reach && combatHooks.interactProp) {
      combatHooks.interactProp(pr);
      hitAny = true;
    }
  }

  if (hitAny) s.shake = Math.max(s.shake, 2);
}

export function performDash() {
  const s = runtime.state;
  if (!s || s.runEnded || s.dyingTimer > 0 || (s.pvpIntroTimer || 0) > 0) return;
  const p = s.player;
  if ((p.stunTimer || 0) > 0 || p.dashCd > 0 || p.dashTimer > 0) return;
  runtime.uiDirty = true;

  let dx = 0;
  let dy = 0;
  if (keys.has("w") || keys.has("arrowup")) dy -= 1;
  if (keys.has("s") || keys.has("arrowdown")) dy += 1;
  if (keys.has("a") || keys.has("arrowleft")) dx -= 1;
  if (keys.has("d") || keys.has("arrowright")) dx += 1;

  if (dx === 0 && dy === 0) {
    if (touchMove.active && (Math.abs(touchMove.x) > 0.1 || Math.abs(touchMove.y) > 0.1)) {
      dx = touchMove.x;
      dy = touchMove.y;
    } else {
      const ang = getAimAngle();
      dx = Math.cos(ang);
      dy = Math.sin(ang);
    }
  }
  const len = Math.hypot(dx, dy) || 1;
  dx /= len;
  dy /= len;

  p.dashDirX = dx;
  p.dashDirY = dy;
  p.dashTimer = 0.16;
  p.dashCd = s.isPvp ? 6.0 : getDashCooldown(p);
  p.iFrames = Math.max(p.iFrames, 0.24);
  p.facingLeft = dx < 0;
  if (p.heroClass === "mage" || p.heroClass === "gilded" || p.heroClass === "reaver") {
    p.anim = "dash";
    p.animTimer = Math.max(p.animTimer || 0, 0.36);
  }
  sfx.dash();

  const stats = getPlayerStats();
  const subType = p.equipment?.subweapon?.subType || null;
  p.shieldDashHitIds = null;
  p.gildedDashHitIds = null;
  p.reaverDashHitIds = null;

  if (p.heroClass === "reaver") {
    p.reaverDashHitIds = new Set();
    p.dashTimer = 0.18;
    p.iFrames = Math.max(p.iFrames, 0.28);
    spawnVfxAnim(p.x, p.y, "vfx_reaver_new_vfx1_start", 72, 0.36, { alpha: 0.9 });
    spawnVfxAnim(p.x, p.y, "vfx_dark_1", 68, 0.42, { filter: "sepia(1) saturate(6) hue-rotate(-38deg) brightness(0.98) contrast(1.12)", alpha: 0.92 });
    spawnBurst(p.x, p.y, "#ef4444", 12, 1.05);
    spawnRing(p.x, p.y, 44, "#f43f5e", 0.26);
    if (s.isPvp) broadcastPvpAction({ kind: "ring", x: p.x, y: p.y, radPx: 44, color: "#f43f5e", dur: 0.26 });
  } else if (subType === "book") {
    const startX = p.x;
    const startY = p.y;
    spawnVfxAnim(startX, startY, "vfx_blink_dash", 84, 0.48, { angle: Math.atan2(dy, dx) });
    spawnBurst(startX, startY, "#a855f7", 10, 0.95);
    const blinkDist = 3.2;
    let bx = p.x;
    let by = p.y;
    for (let step = 0.2; step <= blinkDist; step += 0.2) {
      const nx = p.x + dx * step;
      const ny = p.y + dy * step;
      if (canOccupy(nx, ny, 0.28)) {
        bx = nx;
        by = ny;
      } else {
        break;
      }
    }
    p.x = bx;
    p.y = by;
    p.dashTimer = 0.04;
    spawnVfxAnim(bx, by, "vfx_shockwave_ring", 96, 0.34, { alpha: 0.7 });
    spawnRing(bx, by, 54, "#c084fc", 0.28, { lineWidth: 1.8 });
    spawnBurst(bx, by, "#38bdf8", 8, 0.95);
    if (s.isPvp) {
      broadcastPvpAction({ kind: "vfx", x: startX, y: startY, sheetKey: "vfx_blink_dash", sizePx: 84, duration: 0.48, angle: Math.atan2(dy, dx) });
      broadcastPvpAction({ kind: "vfx", x: bx, y: by, sheetKey: "vfx_shockwave_ring", sizePx: 96, duration: 0.34 });
    }
    const dmg = Math.max(2, Math.round(stats.atk * 0.75));
    for (const e of [...s.level.enemies]) {
      const ex = e.x - bx;
      const ey = e.y - by;
      const dist = Math.hypot(ex, ey);
      if (dist <= 1.95) {
        const nx = dist > 0.01 ? ex / dist : dx;
        const ny = dist > 0.01 ? ey / dist : dy;
        damageEnemy(e, dmg, false, "Blink Step", nx * 4.2, ny * 4.2, { isAoe: true });
      }
    }
  } else if (subType === "shield") {
    p.shieldDashHitIds = new Set();
    p.dashTimer = 0.18;
    p.iFrames = Math.max(p.iFrames, 0.28);
    spawnBurst(p.x, p.y, "#38bdf8", 12, 1.05);
    spawnRing(p.x, p.y, 44, "#facc15", 0.26);
    if (s.isPvp) broadcastPvpAction({ kind: "ring", x: p.x, y: p.y, radPx: 44, color: "#facc15", dur: 0.26 });
  } else if (subType === "arrows") {
    spawnBurst(p.x, p.y, "#4ade80", 12, 0.95);
    if (s.isPvp) {
      p.pvpAtkSpdTimer = Math.max(p.pvpAtkSpdTimer || 0, 2.0);
      runtime.uiDirty = true;
      addFloat(p.x, p.y - 0.5, "+ATK SPD (2s)!", "#4ade80");
      spawnRing(p.x, p.y, 34, "#4ade80", 0.28);
      broadcastPvpAction({ kind: "ring", x: p.x, y: p.y, radPx: 34, color: "#4ade80", dur: 0.28 });
    }
    const aimAng = getAimAngle();
    sfx.arrow();
    const arrowDmg = Math.max(2, Math.round(stats.atk * 0.65));
    for (const offset of [-0.24, 0, 0.24]) {
      const ang = aimAng + offset;
      const vx = Math.cos(ang) * 13.5;
      const vy = Math.sin(ang) * 13.5;
      s.projectiles.push({
        x: p.x,
        y: p.y,
        vx,
        vy,
        radius: 0.24,
        color: "#4ade80",
        dmg: arrowDmg,
        isEnemy: false,
        isArrow: true,
        bouncesLeft: 3,
        rehitCd: 0,
        lastHitUid: null,
        life: 1.85,
        maxLife: 1.85,
        label: "Ricochet Arrow",
      });
      if (s.isPvp) {
        broadcastPvpAction({
          kind: "projectile",
          x: p.x,
          y: p.y,
          vx,
          vy,
          radius: 0.24,
          color: "#4ade80",
          isArrow: true,
          bouncesLeft: 3,
          life: 1.85,
        });
      }
    }
  } else if (p.heroClass === "gilded") {
    p.gildedDashHitIds = new Set();
    spawnBurst(p.x, p.y, "#facc15", 10, 0.95);
  } else {
    spawnBurst(p.x, p.y, "#38bdf8", 8, 0.9);
  }

  if (hasRelic("ember_spur", p)) {
    const emberDmg = Math.max(2, Math.round(stats.atk * 0.7));
    spawnVfxAnim(p.x, p.y, "vfx_fireball_impact", 72, 0.38, { alpha: 0.9 });
    spawnBurst(p.x, p.y, "#fb923c", 12, 1.1);
    spawnRing(p.x, p.y, 48, "#fb923c", 0.3);
    addFloat(p.x, p.y - 0.5, "EMBER SPUR!", "#fb923c");
    for (const e of [...s.level.enemies]) {
      if (Math.hypot(e.x - p.x, e.y - p.y) <= 1.75) {
        damageEnemy(e, emberDmg, false, "Emberweave Spur", 0, 0, { isAoe: true });
      }
    }
  }
}

export function castSpell(spellId) {
  const s = runtime.state;
  if (!s || s.runEnded || s.dyingTimer > 0 || (s.pvpIntroTimer || 0) > 0) return;
  const spell = SPELLS.find((x) => x.id === spellId);
  if (!spell) return;
  const p = s.player;
  if ((p.stunTimer || 0) > 0 || (p.frozenTimer || 0) > 0 || p.leap || p.ultCharge || p.rapidSlash || p.valiantCharge || p.radiantCharge) return;
  const stats = getPlayerStats();

  const rank = p.skillRanks[spell.id] || 0;
  if (rank <= 0) {
    addLog(`${spell.name} is locked! Level up to earn Skill Points.`, "info");
    return;
  }
  if (s.spellCooldowns[spell.id] > 0) return;

  const mpCost = s.isPvp
    ? 0
    : stats.setPassives.has("astral_efficiency")
      ? Math.max(1, Math.round(spell.mpCost * 0.75))
      : spell.mpCost;
  const rIdx = Math.min(rank - 1, spell.cooldowns.length - 1);
  if (mpCost > 0) {
    if (p.mp >= mpCost) {
      p.mp -= mpCost;
    } else if (p.heroClass === "reaver") {
      const mpSpent = Math.max(0, Math.floor(p.mp));
      const hpCost = mpCost - mpSpent;
      if (p.hp <= hpCost) {
        addLog("Not enough MP or HP!", "info");
        return;
      }
      p.mp = Math.max(0, p.mp - mpSpent);
      p.hp = Math.max(1, p.hp - hpCost);
      addFloat(p.x, p.y - 0.85, `-${hpCost} HP (BLOOD)`, "#fb7185");
      spawnBurst(p.x, p.y, "#e11d48", 8, 0.85);
      addLog(`${spell.name}: Blood Magic spent ${mpSpent} MP + ${hpCost} HP!`, "combat");
    } else {
      addLog("Not enough MP!", "info");
      return;
    }
  }
  s.spellCooldowns[spell.id] = spell.cooldowns[rIdx];
  if (p.heroClass === "mage") {
    p.basicShotCount = (p.basicShotCount || 0) + 1;
    if (p.basicShotCount % 3 === 0) {
      p.mp = Math.min(stats.maxMp, p.mp + 2);
      if (!s.isPvp) addFloat(p.x, p.y - 0.55, "RESONANCE +2 MP!", "#c084fc");
    }
  }
  runtime.uiDirty = true;
  addFloat(p.x, p.y - 0.65, spell.name.toUpperCase(), spell.color || "#fde047", "skill");

  const angle = getAimAngle();
  p.aimAngle = angle;
  p.facingLeft = Math.cos(angle) < 0;
  if (p.heroClass === "mage") {
    p.anim = "cast";
    p.animTimer = Math.max(p.animTimer || 0, 0.34);
  }

  if (spell.type === "arcane_beam") {
    sfx.smite();
    p.anim = p.heroClass === "mage" ? "cast" : "attack";
    p.animTimer = 0.32;
    const maxRange = spell.range || 6.5;
    const dirX = Math.cos(angle);
    const dirY = Math.sin(angle);
    let endDist = maxRange;
    for (let d = 0.25; d <= maxRange; d += 0.25) {
      const tx = Math.floor(p.x + dirX * d);
      const ty = Math.floor(p.y + dirY * d);
      if (tx < 0 || ty < 0 || tx >= MAP_W || ty >= MAP_H || s.level.grid[ty][tx] === TILE.WALL) {
        endDist = Math.max(1.0, d - 0.1);
        break;
      }
    }
    const endX = p.x + dirX * endDist;
    const endY = p.y + dirY * endDist;
    const beamPx = Math.max(96, Math.round(endDist * TILE_SIZE));
    spawnVfxAnim(p.x + dirX * 0.35, p.y + dirY * 0.35, "vfx_arcane_beam", beamPx, 0.45, { angle, anchorX: 0, anchorY: 0.5 });
    spawnBurst(endX, endY, "#38bdf8", 14, 1.1);
    if (s.isPvp) broadcastPvpAction({ kind: "vfx", x: p.x + dirX * 0.35, y: p.y + dirY * 0.35, sheetKey: "vfx_arcane_beam", sizePx: beamPx, duration: 0.45, angle, anchorX: 0, anchorY: 0.5 });
    s.shake = Math.max(s.shake, 4.5);

    const dmg = Math.round(stats.atk * spell.mults[rIdx]) + spell.flats[rIdx];
    for (const e of [...s.level.enemies]) {
      if (distPointToSegment(e.x, e.y, p.x, p.y, endX, endY) <= 0.72) {
        damageEnemy(e, dmg, false, spell.name, dirX * 3.0, dirY * 3.0, { isSkill: true, pierce: true, canInterrupt: true });
        spawnBurst(e.x, e.y, "#c084fc", 10, 0.9);
      }
    }
    return;
  }

  if (spell.type === "pyro_beam") {
    sfx.smite();
    p.anim = p.heroClass === "mage" ? "cast" : "attack";
    p.animTimer = 0.34;
    const maxRange = spell.range || 6.8;
    const dirX = Math.cos(angle);
    const dirY = Math.sin(angle);
    let endDist = maxRange;
    for (let d = 0.25; d <= maxRange; d += 0.25) {
      const tx = Math.floor(p.x + dirX * d);
      const ty = Math.floor(p.y + dirY * d);
      if (tx < 0 || ty < 0 || tx >= MAP_W || ty >= MAP_H || s.level.grid[ty][tx] === TILE.WALL) {
        endDist = Math.max(1.0, d - 0.1);
        break;
      }
    }
    const endX = p.x + dirX * endDist;
    const endY = p.y + dirY * endDist;
    const beamPx = Math.max(128, Math.round(endDist * TILE_SIZE));
    const handOffsetY = -10;
    spawnVfxAnim(p.x + dirX * 0.3, p.y + dirY * 0.3, "vfx_pyro_beam", beamPx, 2.0, {
      angle,
      anchorX: 0.05,
      anchorY: 0.67,
      loops: 2,
      followTarget: p,
      followAim: true,
      offsetX: dirX * 0.3 * TILE_SIZE,
      offsetY: dirY * 0.3 * TILE_SIZE + handOffsetY,
    });
    const beamVfx = s.vfxAnims[s.vfxAnims.length - 1];
    spawnBurst(endX, endY, "#fb923c", 16, 1.2);
    if (s.isPvp) broadcastPvpAction({ kind: "pyro_beam", sizePx: beamPx, duration: 2.0 });
    s.shake = Math.max(s.shake, 5.0);

    const dmg = Math.round(stats.atk * spell.mults[rIdx]) + (spell.flats?.[rIdx] || 0);
    // Sustained flamethrower: re-aims with live direction for 2s (ticks every 0.25s), ramping damage per consecutive hit
    p.pyroBeam = {
      timer: 2.0,
      tickInterval: 0.25,
      tickTimer: 0,
      range: maxRange,
      tickDmg: Math.max(1, Math.round(dmg * 0.11)),
      hitStacks: new Map(),
      name: spell.name,
      vfx: beamVfx,
    };
    return;
  }

  if (spell.type === "inferno_pillar") {
    sfx.nova();
    p.anim = p.heroClass === "mage" ? "cast" : "attack";
    p.animTimer = 0.34;
    const { tx, ty } = findVisibleTargetPos(p, angle, spell.range || 5.5, 3.8);
    const maxRad = Math.min(2.3, spell.radius || 2.3);
    const zoneDur = 3.2;
    const dmg = Math.round(stats.atk * spell.mults[rIdx]) + (spell.flats?.[rIdx] || 0);
    const vfxW = Math.round(maxRad * TILE_SIZE * 1.35);
    spawnVfxAnim(tx, ty + 0.25, "vfx_inferno_pillar", vfxW, zoneDur, { anchorX: 0.5, anchorY: 0.88, loops: 3, scaleStart: 0.78, scaleEnd: 1.0 });
    spawnRing(tx, ty, maxRad * 0.72 * TILE_SIZE, "#ef4444", 0.35);
    spawnBurst(tx, ty, "#fb923c", 14, 1.1);
    s.shake = Math.max(s.shake, 4.0);
    if (!s.infernoZones) s.infernoZones = [];
    s.infernoZones.push({
      x: tx,
      y: ty,
      timer: zoneDur,
      duration: zoneDur,
      baseRadius: maxRad * 0.72,
      maxRadius: maxRad,
      radius: maxRad * 0.72,
      tickTimer: 0.2,
      tickInterval: 0.4,
      tickDmg: Math.max(2, Math.round(dmg * 0.22)),
      burnCap: Math.max(2, Math.round(dmg * 0.12)),
      spell,
    });
    if (s.isPvp) {
      broadcastPvpAction({ kind: "vfx", x: tx, y: ty + 0.25, sheetKey: "vfx_inferno_pillar", sizePx: vfxW, duration: zoneDur, anchorX: 0.5, anchorY: 0.88, loops: 3, scaleStart: 0.78, scaleEnd: 1.0 });
      broadcastPvpAction({ kind: "ring", x: tx, y: ty, radPx: maxRad * TILE_SIZE, color: "#ef4444", dur: 0.42 });
    }
    for (const e of [...s.level.enemies]) {
      const d = Math.hypot(e.x - tx, e.y - ty);
      if (d <= maxRad * 0.8 + 0.35) {
        e.chilled = Math.max(e.chilled || 0, 0.8);
        e.infernoBurnTimer = Math.max(e.infernoBurnTimer || 0, 2.5);
        e.infernoBurnTick = e.infernoBurnTick || 0.5;
        e.infernoBurnCap = Math.max(2, Math.round(dmg * 0.12));
        spawnBurst(e.x, e.y, "#f97316", 6, 0.7);
      }
    }
    return;
  }

  if (spell.type === "glacial_blizzard") {
    sfx.blizzard();
    p.anim = p.heroClass === "mage" ? "cast" : "attack";
    p.animTimer = 0.34;
    const { tx, ty } = findVisibleTargetPos(p, angle, spell.range || 5.8, 3.8);
    const rad = spell.radii?.[rIdx] || 2.8;
    const dmg = Math.round(stats.atk * spell.mults[rIdx]) + (spell.flats?.[rIdx] || 0);
    const dotDmg = Math.max(1, Math.round(stats.atk * (spell.dotMults?.[rIdx] || 0.16)));
    const freezeDur = spell.freezes?.[rIdx] || 1.8;
    const chillDur = spell.chills?.[rIdx] || 3.0;
    const zoneDur = spell.duration || 3.5;
    const vfxSize = Math.round(rad * TILE_SIZE * 2.1);
    spawnVfxAnim(tx, ty, "vfx_glacial_blizzard", vfxSize, zoneDur, { anchorX: 0.5, anchorY: 0.72, loops: 3 });
    spawnRing(tx, ty, rad * TILE_SIZE, "#38bdf8", 0.45);
    spawnBurst(tx, ty, "#bae6fd", 18, 1.25);
    s.shake = Math.max(s.shake, 4.5);
    if (s.isPvp) {
      broadcastPvpAction({ kind: "vfx", x: tx, y: ty, sheetKey: "vfx_glacial_blizzard", sizePx: vfxSize, duration: zoneDur, anchorX: 0.5, anchorY: 0.72, loops: 3 });
      broadcastPvpAction({ kind: "ring", x: tx, y: ty, radPx: rad * TILE_SIZE, color: "#38bdf8", dur: 0.45 });
    }
    // Persistent zone: enemies staying inside > freezeAfter seconds get frozen, hit once, then slowed
    if (!Array.isArray(s.blizzardZones)) s.blizzardZones = [];
    s.blizzardZones.push({
      x: tx,
      y: ty,
      rad,
      timer: zoneDur,
      dmg,
      dotDmg,
      dotTimer: 0.7,
      sfxTimer: 0.75,
      freezeDur,
      chillDur,
      freezeAfter: spell.freezeAfter || 1.0,
      name: spell.name,
      exposure: new Map(),
      done: new Set(),
    });
    return;
  }

  if (spell.type === "chain_lightning") {
    sfx.nova();
    p.anim = p.heroClass === "mage" ? "cast" : "attack";
    p.animTimer = 0.32;
    const maxBounces = spell.bounces?.[rIdx] || 3;
    const dmg = Math.round(stats.atk * spell.mults[rIdx]) + spell.flats[rIdx];
    const hitUids = new Set();
    let curX = p.x;
    let curY = p.y;
    let hitCount = 0;

    for (let b = 0; b < maxBounces; b++) {
      let best = null;
      let bestDist = b === 0 ? (spell.range || 7.5) : 3.8;
      for (const e of s.level.enemies) {
        if (hitUids.has(e.uid) || e.hp <= 0) continue;
        if (e.isBoss && !s.bossFightStarted) continue;
        if (b === 0 && !s.level.visible[Math.floor(e.y)]?.[Math.floor(e.x)]) continue;
        const d = Math.hypot(e.x - curX, e.y - curY);
        if (d <= bestDist) {
          bestDist = d;
          best = e;
        }
      }
      if (!best) break;
      hitUids.add(best.uid);
      hitCount += 1;
      const dx = best.x - curX;
      const dy = best.y - curY;
      const segAngle = Math.atan2(dy, dx);
      const segPx = Math.max(76, Math.round(Math.hypot(dx, dy) * TILE_SIZE * 1.15));
      spawnVfxAnim(curX, curY, "vfx_chain_lightning", segPx, 0.42, { angle: segAngle, anchorX: 0, anchorY: 0.5 });
      if (s.isPvp) broadcastPvpAction({ kind: "vfx", x: curX, y: curY, sheetKey: "vfx_chain_lightning", sizePx: segPx, duration: 0.42, angle: segAngle, anchorX: 0, anchorY: 0.5 });
      spawnBurst(best.x, best.y, "#7dd3fc", 10, 1.0);
      damageEnemy(best, dmg, false, spell.name, 0, 0, { isSkill: true, isAoe: true, canInterrupt: true });
      curX = best.x;
      curY = best.y;
    }
    if (hitCount === 0) {
      const tx = p.x + Math.cos(angle) * 4.0;
      const ty = p.y + Math.sin(angle) * 4.0;
      spawnVfxAnim(p.x, p.y, "vfx_chain_lightning", 128, 0.38, { angle, anchorX: 0, anchorY: 0.5 });
      if (s.isPvp) broadcastPvpAction({ kind: "vfx", x: p.x, y: p.y, sheetKey: "vfx_chain_lightning", sizePx: 128, duration: 0.38, angle, anchorX: 0, anchorY: 0.5 });
      spawnBurst(tx, ty, "#7dd3fc", 8, 0.8);
      addLog(`${spell.name} fizzled with no nearby targets.`, "info");
    }
    return;
  }

  if (spell.type === "mana_shield") {
    sfx.heal();
    const bonus = s.isPvp ? Math.max(4, Math.round(spell.defBonuses[rIdx] * 0.5)) : spell.defBonuses[rIdx];
    const hpPerSec = spell.hpRegens?.[rIdx] || 1.5;
    const mpPerSec = spell.mpRegens?.[rIdx] || 1.5;
    p.tempDef = bonus;
    p.tempDefTimer = spell.duration;
    p.manaShieldTimer = spell.duration;
    p.manaShieldMpPerSec = mpPerSec;
    p.manaShieldMpTickTimer = 1.0;
    p.manaShieldMpAccum = 0;
    p.skillHpRegen = { timer: spell.duration, tickTimer: 1.0, perSec: hpPerSec, accum: 0, color: "#4ade80" };
    spawnVfxAnim(p.x, p.y, "vfx_mana_shield", 96, 0.72, { anchorX: 0.5, anchorY: 0.54 });
    if (s.isPvp) {
      broadcastPvpAction({ kind: "vfx", x: p.x, y: p.y, sheetKey: "vfx_mana_shield", sizePx: 96, duration: 0.72, anchorX: 0.5, anchorY: 0.54, sfx: "heal" });
      broadcastPvpAction({ kind: "ring", x: p.x, y: p.y, radPx: 40, color: "#818cf8", dur: 0.38 });
    }
    spawnRing(p.x, p.y, 40, "#818cf8", 0.38);
    addFloat(p.x, p.y - 0.4, `SHIELD +${bonus} DEF`, "#818cf8");
    addLog(`${spell.name}: Arcane Barrier active (+${bonus} DEF, +${hpPerSec} HP/s, +${mpPerSec} MP/s for ${spell.duration}s).`, "heal");
    return;
  }

  if (spell.type === "meteor_strike") {
    sfx.magicOrb();
    p.anim = p.heroClass === "mage" ? "cast" : "attack";
    p.animTimer = 0.36;
    const dirX = Math.cos(angle);
    const maxRange = spell.range || 6.2;
    const { tx, ty } = findVisibleTargetPos(p, angle, maxRange, 3.8);
    const rad = spell.radii[rIdx];
    const dmg = Math.round(stats.atk * spell.mults[rIdx]) + spell.flats[rIdx];
    const stun = spell.stuns?.[rIdx] || 1.6;
    const facingRight = Math.abs(dirX) > 0.12 ? dirX > 0 : !p.facingLeft;
    const impactDelay = 0.26;
    const vfxSize = rad * TILE_SIZE * 2.15;

    spawnVfxAnim(tx, ty, "vfx_meteor_strike", vfxSize, 0.86, {
      flipX: facingRight,
      anchorX: 0.5,
      anchorY: 0.78,
    });
    spawnRing(tx, ty, rad * TILE_SIZE, "rgba(251, 146, 60, 0.8)", impactDelay);
    if (!Array.isArray(s.pendingMeteors)) s.pendingMeteors = [];
    s.pendingMeteors.push({
      x: tx,
      y: ty,
      rad,
      dmg,
      stun,
      name: spell.name,
      timer: impactDelay,
      maxTimer: impactDelay,
    });
    if (s.isPvp) {
      broadcastPvpAction({
        kind: "vfx",
        x: tx,
        y: ty,
        sheetKey: "vfx_meteor_strike",
        sizePx: vfxSize,
        duration: 0.86,
        flipX: facingRight,
        anchorX: 0.5,
        anchorY: 0.78,
      });
    }
    return;
  }

  if (spell.type === "aoe_self") {
    sfx.nova();
    p.anim = "attack";
    p.animTimer = 0.24;
    s.shake = Math.max(s.shake, 5);
    const radius = spell.radii[rIdx];
    const dmg = Math.round(stats.atk * spell.mults[rIdx]);
    spawnBurst(p.x, p.y, spell.color, 22, 1.3);
    spawnRing(p.x, p.y, radius * TILE_SIZE, spell.color, 0.35);
    spawnRing(p.x, p.y, radius * TILE_SIZE * 0.65, "#fde047", 0.25);
    spawnGroundDecal(p.x, p.y, "vfx_holy_ground_impact", radius * TILE_SIZE * 2.05, 0.55, { scaleStart: 0.45, scaleEnd: 1.12, spin: 0.7 });
    if (s.isPvp) {
      broadcastPvpAction({ kind: "ring", x: p.x, y: p.y, radPx: radius * TILE_SIZE, color: spell.color, dur: 0.38 });
      broadcastPvpAction({ kind: "decal", x: p.x, y: p.y, sheetKey: "vfx_holy_ground_impact", sizePx: radius * TILE_SIZE * 2.05, duration: 0.55, opts: { scaleStart: 0.45, scaleEnd: 1.12, spin: 0.7 } });
    }

    const hits = s.level.enemies.filter((e) => Math.hypot(e.x - p.x, e.y - p.y) <= radius + 0.35);
    for (const e of hits) {
      const dx = e.x - p.x;
      const dy = e.y - p.y;
      const dist = Math.max(0.01, Math.hypot(dx, dy));
      damageEnemy(e, dmg, false, spell.name, (dx / dist) * 5.2, (dy / dist) * 5.2, { isSkill: true, isAoe: true });
    }
    if (hits.length === 0) addLog(`${spell.name} echoed through empty air.`, "info");
    return;
  }

  if (spell.type === "projectile") {
    sfx.frost();
    p.anim = p.heroClass === "mage" ? "cast" : "attack";
    p.animTimer = 0.3;
    const speed = 11.5;
    const range = spell.range || 7.5;
    s.projectiles.push({
      x: p.x + Math.cos(angle) * 0.4,
      y: p.y + Math.sin(angle) * 0.4,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      radius: 0.25,
      color: spell.color,
      dmg: Math.round(stats.atk * spell.mults[rIdx]) + spell.flats[rIdx],
      isEnemy: false,
      projKind: "frost_orb",
      isFrostLance: true,
      isSkill: true,
      chill: spell.chills[rIdx],
      frostRadius: 2.0,
      frostDuration: 4.0,
      frostFreezeDur: spell.freezes?.[rIdx] || 1.0,
      frostShatterDmg: Math.max(2, Math.round(stats.atk * (spell.shatterMults?.[rIdx] || 0.65)) + Math.round((spell.flats?.[rIdx] || 0) * 0.5)),
      life: range / speed,
      label: spell.name,
    });
    if (s.isPvp) {
      broadcastPvpAction({
        kind: "projectile",
        x: p.x + Math.cos(angle) * 0.4,
        y: p.y + Math.sin(angle) * 0.4,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        radius: 0.25,
        color: spell.color,
        projKind: "frost_orb",
        isFrostLance: true,
        life: range / speed,
      });
    }
    return;
  }

  if (spell.type === "targeted") {
    sfx.smite();
    p.anim = "attack";
    p.animTimer = 0.22;

    const { tx: targetX, ty: targetY } = findVisibleTargetPos(p, angle, spell.range || 4.8, 2.5);

    spawnBurst(targetX, targetY, spell.color, 18, 1.2);
    spawnRing(targetX, targetY, 38, spell.color, 0.35);
    spawnVfxAnim(targetX, targetY, "vfx_divine_beam", 72, 0.58, { anchorX: 0.5, anchorY: 0.92 });
    spawnVfxAnim(targetX, targetY, "vfx_holy_nova", 112, 0.55);
    spawnGroundDecal(targetX, targetY, "vfx_holy_ground_impact", 84, 0.65, { scaleStart: 0.72, scaleEnd: 1.08, spin: 0.5 });
    s.beams.push({ x: targetX * TILE_SIZE, y: targetY * TILE_SIZE, color: spell.color, life: 0.36, maxLife: 0.36 });
    if (s.isPvp) {
      broadcastPvpAction({ kind: "beam", x: targetX, y: targetY, color: spell.color });
      broadcastPvpAction({ kind: "ring", x: targetX, y: targetY, radPx: 38, color: spell.color, dur: 0.35 });
      broadcastPvpAction({ kind: "vfx_anim", x: targetX, y: targetY, sheetKey: "vfx_divine_beam", sizePx: 72, duration: 0.58, opts: { anchorX: 0.5, anchorY: 0.92 } });
      broadcastPvpAction({ kind: "vfx_anim", x: targetX, y: targetY, sheetKey: "vfx_holy_nova", sizePx: 112, duration: 0.55 });
      broadcastPvpAction({ kind: "decal", x: targetX, y: targetY, sheetKey: "vfx_holy_ground_impact", sizePx: 84, duration: 0.65, opts: { scaleStart: 0.72, scaleEnd: 1.08, spin: 0.5 } });
    }
    s.shake = Math.max(s.shake, 4);

    const dmg = Math.round(stats.atk * spell.mults[rIdx]) + spell.flats[rIdx];
    for (const e of [...s.level.enemies]) {
      if (Math.hypot(e.x - targetX, e.y - targetY) <= 1.25) {
        damageEnemy(e, dmg, false, spell.name, 0, 0, { isSkill: true, isAoe: true, canInterrupt: true });
      }
    }
    return;
  }

  if (spell.type === "ultimate_leap") {
    sfx.ultLeap();
    p.anim = "attack";
    p.animTimer = 1.25;
    p.iFrames = 1.4;
    p.leap = {
      progress: 0,
      duration: 1.25,
      maxHeight: 74,
      dirX: Math.cos(angle),
      dirY: Math.sin(angle),
      rankIdx: rIdx,
      spell,
    };
    spawnBurst(p.x, p.y, "#fde047", 14, 1.1);
    if (s.isPvp) broadcastPvpAction({ kind: "leap_start", x: p.x, y: p.y, duration: 1.25, radius: spell.radii[rIdx] });
    return;
  }

  if (spell.type === "aegis_bulwark") {
    const bonus = spell.defBonuses[rIdx];
    p.tempDef = bonus;
    p.tempDefTimer = spell.duration;
    p.aegisBlast = { timer: spell.duration, stun: spell.stuns[rIdx], radius: spell.radius, spell };
    sfx.shieldClang();
    spawnVfxAnim(p.x, p.y, "vfx_shield_bubble", 86, 0.72);
    spawnBurst(p.x, p.y, "#38bdf8", 14, 1.1);
    spawnRing(p.x, p.y, 32, "#facc15", 0.35);
    if (s.isPvp) {
      broadcastPvpAction({ kind: "vfx_anim", x: p.x, y: p.y, sheetKey: "vfx_shield_bubble", sizePx: 86, duration: 0.72, sfx: "shieldClang" });
      broadcastPvpAction({ kind: "ring", x: p.x, y: p.y, radPx: 32, color: "#facc15", dur: 0.35 });
    }
    addFloat(p.x, p.y - 0.35, `AEGIS +${bonus} DEF`, "#38bdf8");
    return;
  }

  if (spell.type === "radiant_cleave") {
    sfx.heal();
    p.anim = "attack";
    p.animTimer = 0.67;
    p.radiantCharge = {
      timer: 0.65,
      duration: 0.65,
      angle,
      rankIdx: rIdx,
      dmg: Math.round(stats.atk * spell.mults[rIdx]),
      spell,
    };
    spawnRing(p.x, p.y, 34, "#fb923c", 0.35);
    spawnBurst(p.x, p.y, "#fde047", 10, 0.9);
    if (s.isPvp) broadcastPvpAction({ kind: "radiant_charge", duration: 0.65, angle });
    return;
  }

  if (spell.type === "sovereign_grace") {
    const hpPerSec = spell.hpRegens?.[rIdx] || 4.5;
    p.skillHpRegen = { timer: spell.duration, tickTimer: 1.0, perSec: hpPerSec, accum: 0, color: spell.color || "#34d399" };
    p.hasteTimer = spell.duration;
    p.stunTimer = 0;
    sfx.heal();
    spawnVfxAnim(p.x, p.y, "vfx_holy_heal", 68, 0.75, { anchorX: 0.5, anchorY: 0.78 });
    spawnBurst(p.x, p.y, "#34d399", 14, 1.0);
    if (s.isPvp) {
      broadcastPvpAction({ kind: "vfx_anim", x: p.x, y: p.y, sheetKey: "vfx_holy_heal", sizePx: 68, duration: 0.75, opts: { anchorX: 0.5, anchorY: 0.78 }, sfx: "heal" });
    }
    addFloat(p.x, p.y - 0.35, `GRACE · HASTE`, spell.color || "#34d399");
    addLog(`${spell.name}: Regenerating +${hpPerSec} HP/s and +15% Speed for ${spell.duration}s!`, "heal");
    return;
  }

  if (spell.type === "valiant_charge") {
    sfx.ultLeap();
    const dirX = Math.cos(angle);
    const dirY = Math.sin(angle);
    p.facingLeft = dirX < 0;
    p.anim = "attack";
    p.animTimer = 1.05;
    p.iFrames = Math.max(p.iFrames, 1.08);

    let endX = p.x;
    let endY = p.y;
    const maxDist = spell.dist || 5.5;
    const step = 0.25;
    for (let d = step; d <= maxDist; d += step) {
      const nx = p.x + dirX * d;
      const ny = p.y + dirY * d;
      if (Math.hypot(nx - p.x, ny - p.y) <= maxDist && !s.level.props.some((pr) => pr.solid && pr.x === Math.floor(nx) && pr.y === Math.floor(ny)) && s.level.grid[Math.floor(ny)]?.[Math.floor(nx)] !== TILE.WALL) {
        endX = nx;
        endY = ny;
      } else {
        break;
      }
    }
    const travelDist = Math.hypot(endX - p.x, endY - p.y);
    const spearDistMax = Math.max(1.65, travelDist);
    p.valiantCharge = {
      phase: "windup",
      timer: 0.62,
      windupDur: 0.62,
      dashDur: 0.38,
      startX: p.x,
      startY: p.y,
      targetX: endX,
      targetY: endY,
      travelDist,
      spearDistMax,
      traveled: 0,
      dirX,
      dirY,
      speed: travelDist > 0.05 ? travelDist / 0.38 : 0,
      baseDmg: Math.round(stats.atk * spell.mults[rIdx]),
      wallBonus: spell.wallBonus || 0.65,
      piercedIds: new Set(),
      hitIds: new Set(),
      spell,
    };
    spawnRing(p.x, p.y, 26, "#38bdf8", 0.35);
    if (s.isPvp) {
      broadcastPvpAction({
        kind: "valiant_windup",
        windupDur: 0.62,
        dashDur: 0.38,
        startX: p.x,
        startY: p.y,
        targetX: endX,
        targetY: endY,
        travelDist,
        spearDistMax,
        dirX,
        dirY,
      });
    }
    return;
  }

  if (spell.type === "seal_retribution") {
    sfx.nova();
    p.retributionTimer = spell.duration;
    p.retributionReflect = spell.reflects[rIdx];
    p.retributionBurn = spell.burnDmg[rIdx];
    p.retributionTick = 0.2;
    p.retributionRadius = spell.radius;
    spawnVfxAnim(p.x, p.y, "vfx_shockwave_ring", spell.radius * TILE_SIZE * 1.9, 0.52);
    spawnBurst(p.x, p.y, "#ef4444", 18, 1.2);
    spawnRing(p.x, p.y, spell.radius * TILE_SIZE, "#ef4444", 0.4);
    if (s.isPvp) {
      broadcastPvpAction({ kind: "vfx_anim", x: p.x, y: p.y, sheetKey: "vfx_shockwave_ring", sizePx: spell.radius * TILE_SIZE * 1.9, duration: 0.52, sfx: "nova" });
      broadcastPvpAction({ kind: "ring", x: p.x, y: p.y, radPx: spell.radius * TILE_SIZE, color: "#ef4444", dur: 0.4 });
    }
    addLog(`${spell.name}: Consecrated thorns active for ${spell.duration}s!`, "story");
    return;
  }

  if (spell.type === "rapid_slash") {
    p.hasteTimer = Math.max(p.hasteTimer || 0, 1.8);
    p.rapidSlash = {
      remaining: spell.hits || 3,
      timer: 0,
      interval: 0.12,
      angle,
      rankIdx: rIdx,
      spell,
    };
    return;
  }

  if (spell.type === "cleave_lifesteal") {
    sfx.slash();
    p.anim = "attack";
    p.animTimer = 0.25;
    spawnVfxAnim(p.x, p.y, "vfx_spin_slash", spell.range * TILE_SIZE * 1.9, 0.45);
    s.slashes.push({ x: p.x * TILE_SIZE, y: p.y * TILE_SIZE, angle, radius: 44, variant: "gold", color: spell.color, life: 0.24, maxLife: 0.24 });
    spawnGroundDecal(p.x, p.y, "vfx_damage_aoe_field", spell.range * TILE_SIZE * 1.45, 0.3, { scaleStart: 0.55, scaleEnd: 1.05, spin: 1.4 });
    if (s.isPvp) {
      broadcastPvpAction({ kind: "vfx_anim", x: p.x, y: p.y, sheetKey: "vfx_spin_slash", sizePx: spell.range * TILE_SIZE * 1.9, duration: 0.45 });
      broadcastPvpAction({ kind: "slash", x: p.x, y: p.y, angle, radius: 44, variant: "gold", color: spell.color, life: 0.24 });
      broadcastPvpAction({ kind: "decal", x: p.x, y: p.y, sheetKey: "vfx_damage_aoe_field", sizePx: spell.range * TILE_SIZE * 1.45, duration: 0.3, opts: { scaleStart: 0.55, scaleEnd: 1.05, spin: 1.4 } });
    }
    const dmg = Math.round(stats.atk * spell.mults[rIdx]);
    const dirX = Math.cos(angle);
    const dirY = Math.sin(angle);
    let totalDmg = 0;
    for (const e of [...s.level.enemies]) {
      const dx = e.x - p.x;
      const dy = e.y - p.y;
      const dist = Math.hypot(dx, dy);
      if (dist <= spell.range) {
        const dot = dist < 0.01 ? 1 : (dx / dist) * dirX + (dy / dist) * dirY;
        if (dot >= -0.15 || dist < 0.9) {
          damageEnemy(e, dmg, false, spell.name, dirX * 3.0, dirY * 3.0, { isSkill: true, isAoe: true });
          totalDmg += dmg;
        }
      }
    }
    if (totalDmg > 0) {
      const healAmt = Math.max(1, Math.round(totalDmg * spell.lifesteals[rIdx]));
      const gained = healPlayer(healAmt);
      addFloat(p.x, p.y - 0.35, `+${gained} HP`, "#4ade80");
      spawnBurst(p.x, p.y, "#f87171", 10, 0.9);
    } else {
      addLog(`${spell.name} cleaved empty air.`, "info");
    }
    return;
  }

  if (spell.type === "ultimate_charge_stun") {
    sfx.ultLeap();
    const chargeDur = s.isPvp ? 1.05 : spell.chargeTime;
    p.anim = "attack";
    p.animTimer = chargeDur;
    p.ultCharge = { timer: chargeDur, duration: chargeDur, rankIdx: rIdx, spell };
    addFloat(p.x, p.y - 0.5, "CHARGING...", "#fde047");
    addLog(`${spell.name}: Raising sword (${chargeDur.toFixed(1)}s charge)...`, "story");
    if (s.isPvp) broadcastPvpAction({ kind: "ult_charge", duration: chargeDur, radius: spell.radii[rIdx] });
    return;
  }

  if (spell.type === "arrow_volley") {
    sfx.windVolley();
    p.anim = p.heroClass === "ranger" ? "bow" : "attack";
    p.animTimer = 0.22;
    spawnVfxAnim(p.x + Math.cos(angle) * 0.45, p.y + Math.sin(angle) * 0.45, "vfx_air_burst", 76, 0.36, { angle });
    if (s.isPvp) broadcastPvpAction({ kind: "vfx_anim", x: p.x + Math.cos(angle) * 0.45, y: p.y + Math.sin(angle) * 0.45, sheetKey: "vfx_air_burst", sizePx: 76, duration: 0.36, opts: { angle }, sfx: "windVolley" });
    const speed = 13.0;
    const dmg = Math.round(stats.atk * spell.mults[rIdx]);
    for (const offset of [-0.22, 0, 0.22]) {
      const a = angle + offset;
      s.projectiles.push({
        x: p.x + Math.cos(a) * 0.4,
        y: p.y + Math.sin(a) * 0.4,
        vx: Math.cos(a) * speed,
        vy: Math.sin(a) * speed,
        radius: 0.24,
        color: spell.color,
        dmg,
        bouncesLeft: 1,
        kbMult: 0.48,
        isEnemy: false,
        isArrow: true,
        projKind: "arrow_volley",
        isSkill: true,
        life: 0.72,
        label: spell.name,
      });
      if (s.isPvp) {
        broadcastPvpAction({
          kind: "projectile",
          x: p.x + Math.cos(a) * 0.4,
          y: p.y + Math.sin(a) * 0.4,
          vx: Math.cos(a) * speed,
          vy: Math.sin(a) * speed,
          radius: 0.24,
          color: spell.color,
          isArrow: true,
          projKind: "arrow_volley",
          life: 0.72,
        });
      }
    }
    return;
  }

  if (spell.type === "piercing_shot") {
    sfx.pierceShot();
    p.anim = p.heroClass === "ranger" ? "bow" : "attack";
    p.animTimer = 0.24;
    spawnVfxAnim(p.x + Math.cos(angle) * 0.55, p.y + Math.sin(angle) * 0.55, "vfx_sonic_boom", 88, 0.34, { angle });
    if (s.isPvp) broadcastPvpAction({ kind: "vfx_anim", x: p.x + Math.cos(angle) * 0.55, y: p.y + Math.sin(angle) * 0.55, sheetKey: "vfx_sonic_boom", sizePx: 88, duration: 0.34, opts: { angle }, sfx: "pierceShot" });
    const speed = 15.0;
    const isCrit = Math.random() * 100 < Math.min(stats.crit + 25, 95);
    const dmg = Math.round(stats.atk * spell.mults[rIdx] * (isCrit ? (s.isPvp ? 1.65 : 1.4) : 1));
    s.projectiles.push({
      x: p.x + Math.cos(angle) * 0.4,
      y: p.y + Math.sin(angle) * 0.4,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      radius: 0.28,
      color: spell.color,
      dmg,
      isCrit,
      sunderDur: 3.5,
      isEnemy: false,
      isArrow: true,
      projKind: "piercing_shot",
      isSkill: true,
      pierce: true,
      hitIds: new Set(),
      life: 0.8,
      label: spell.name,
    });
    if (s.isPvp) {
      broadcastPvpAction({
        kind: "projectile",
        x: p.x + Math.cos(angle) * 0.4,
        y: p.y + Math.sin(angle) * 0.4,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        radius: 0.28,
        color: spell.color,
        isArrow: true,
        projKind: "piercing_shot",
        pierce: true,
        life: 0.8,
      });
    }
    return;
  }

  if (spell.type === "battle_rally") {
    const hpPerSec = spell.hpRegens?.[rIdx] || 2.8;
    const atkBonus = spell.atkBonuses[rIdx];
    p.skillHpRegen = { timer: spell.duration, tickTimer: 1.0, perSec: hpPerSec, accum: 0, color: spell.color || "#fb923c" };
    p.tempAtk = atkBonus;
    p.tempAtkTimer = spell.duration;
    sfx.rallyHorn();
    spawnVfxAnim(p.x, p.y, "vfx_holy_heal", 68, 0.75, { anchorX: 0.5, anchorY: 0.78 });
    spawnBurst(p.x, p.y, "#fb923c", 14, 1.1);
    if (s.isPvp) {
      broadcastPvpAction({ kind: "vfx_anim", x: p.x, y: p.y, sheetKey: "vfx_holy_heal", sizePx: 68, duration: 0.75, opts: { anchorX: 0.5, anchorY: 0.78 }, sfx: "heal" });
    }
    addFloat(p.x, p.y - 0.35, `RALLY +${atkBonus} ATK`, spell.color || "#fb923c");
    addLog(`${spell.name}: +${atkBonus} ATK and +${hpPerSec} HP/s regen for ${spell.duration}s!`, "heal");
    return;
  }

  if (spell.type === "ultimate_barrage") {
    sfx.pierceShot();
    sfx.windVolley();
    p.anim = p.heroClass === "ranger" ? "bow" : "attack";
    p.animTimer = 0.35;
    const { tx, ty } = findVisibleTargetPos(p, angle, 7.5, 2.8);
    const radius = spell.radii[rIdx];
    spawnVfxAnim(tx, ty, "vfx_shockwave_ring", radius * TILE_SIZE * 1.35, 0.38, { alpha: 0.65 });
    const dmg = Math.round(stats.atk * spell.mults[rIdx]) + spell.flats[rIdx];
    const chillDur = spell.chills[rIdx];
    const dur = spell.duration || 3.0;

    if (!s.arrowStorms) s.arrowStorms = [];
    if (!s.fallingArrows) s.fallingArrows = [];
    s.arrowStorms.push({
      x: tx,
      y: ty,
      radius,
      duration: dur,
      timer: dur,
      tickInterval: spell.tickInterval || 0.35,
      tickTimer: 0,
      spawnTimer: 0,
      dmg,
      chillDur,
      spell,
    });
    spawnRing(tx, ty, radius * TILE_SIZE, "#facc15", 0.4);
    if (s.isPvp) broadcastPvpAction({ kind: "arrow_storm", x: tx, y: ty, radius, duration: dur, tickInterval: spell.tickInterval || 0.35 });
    addLog(`${spell.name}: Raining arrows for ${dur.toFixed(1)}s!`, "story");
    return;
  }

  if (spell.type === "void_rift") {
    const { tx, ty } = findVisibleTargetPos(p, angle, spell.range || 5.0, 3.8);
    const rad = spell.radius || 2.3;
    const dmg = Math.round(stats.atk * spell.mults[rIdx]) + (spell.flats?.[rIdx] || 0);
    const sunderDur = spell.sunders?.[rIdx] || 3.0;
    sfx.voidRift();
    s.shake = Math.max(s.shake, 5.5);
    spawnVfxAnim(tx, ty, "vfx_void_rift", rad * TILE_SIZE * 1.9, 0.9, { angle });
    spawnRing(tx, ty, rad * TILE_SIZE, "#c084fc", 0.45);
    spawnBurst(tx, ty, "#a855f7", 18, 1.3);
    if (!s.gravityWells) s.gravityWells = [];
    s.gravityWells.push({ x: tx, y: ty, radius: rad, timer: 0.42, pullSpeed: 3.4, detonate: false });
    if (s.isPvp) {
      broadcastPvpAction({ kind: "vfx_anim", x: tx, y: ty, sheetKey: "vfx_void_rift", sizePx: rad * TILE_SIZE * 1.9, duration: 0.9, angle, sfx: "voidRift" });
      broadcastPvpAction({ kind: "ring", x: tx, y: ty, radPx: rad * TILE_SIZE, color: "#c084fc", dur: 0.45 });
      broadcastPvpAction({ kind: "gravity_well", x: tx, y: ty, radius: rad, duration: 0.42, pullSpeed: 3.4 });
    }
    for (const e of [...s.level.enemies]) {
      const d = Math.hypot(e.x - tx, e.y - ty);
      if (d <= rad + 0.5) {
        const pullAng = Math.atan2(ty - e.y, tx - e.x);
        const pullStep = Math.min(d * 0.55, 0.95);
        if (!e.isPvpPlayer && pullStep > 0.05) {
          moveWithSlide(e, Math.cos(pullAng) * pullStep, Math.sin(pullAng) * pullStep, 0.25);
        }
        e.sunderTimer = Math.max(e.sunderTimer || 0, sunderDur);
        addFloat(e.x, e.y - 0.45, "VOID SUNDER", "#c084fc");
        damageEnemy(e, dmg, false, spell.name, Math.cos(pullAng) * 2.2, Math.sin(pullAng) * 2.2, { isSkill: true, isAoe: true, stunDur: 0.45, sunderDur, canInterrupt: true });
      }
    }
    return;
  }

  if (spell.type === "tempest_field") {
    const dur = spell.duration || 3.6;
    const baseRad = spell.radius || 2.1;
    const maxRad = spell.maxRadius || 3.6;
    const dmg = Math.round(stats.atk * spell.mults[rIdx]) + (spell.flats?.[rIdx] || 0);
    sfx.nova();
    p.hasteTimer = Math.max(p.hasteTimer || 0, 2.5);
    p.stormField = {
      timer: dur,
      duration: dur,
      tickInterval: spell.tickInterval || 0.6,
      tickTimer: 0,
      baseRadius: baseRad,
      maxRadius: maxRad,
      radius: baseRad,
      dmg,
      spell,
    };
    spawnVfxAnim(p.x, p.y, "vfx_storm_field", baseRad * TILE_SIZE * 1.9, 0.72, { followTarget: p, anchorX: 0.5, anchorY: 0.54 });
    if (s.isPvp) broadcastPvpAction({ kind: "vfx_anim", x: p.x, y: p.y, sheetKey: "vfx_storm_field", sizePx: baseRad * TILE_SIZE * 1.9, duration: 0.72, sfx: "nova" });
    return;
  }

  if (spell.type === "gravity_singularity") {
    const { tx, ty } = findVisibleTargetPos(p, angle, spell.range || 5.5, 4.2);
    const rad = spell.radii[rIdx];
    const maxDmg = Math.round(stats.atk * spell.mults[rIdx]) + (spell.flats?.[rIdx] || 0);
    const initialDmg = Math.max(2, Math.round(maxDmg * 0.25));
    const stunDur = spell.stuns?.[rIdx] || 1.8;
    const pullDuration = 2.0;
    const rootDur = 0.75;
    sfx.magicOrb();
    sfx.gravityPull();
    s.shake = Math.max(s.shake, 4.5);
    spawnVfxAnim(tx, ty, "vfx_gravity_well", rad * TILE_SIZE * 2.05, pullDuration);
    spawnRing(tx, ty, rad * TILE_SIZE, "#a855f7", 0.5);
    spawnBurst(tx, ty, "#c084fc", 16, 1.2);
    if (!s.gravityWells) s.gravityWells = [];
    s.gravityWells.push({
      x: tx,
      y: ty,
      radius: rad,
      timer: pullDuration,
      duration: pullDuration,
      pullSpeed: 2.35,
      pulseCd: 0.45,
      detonate: true,
      maxDmg,
      stunDur,
      spell,
    });
    if (s.isPvp) {
      broadcastPvpAction({ kind: "vfx_anim", x: tx, y: ty, sheetKey: "vfx_gravity_well", sizePx: rad * TILE_SIZE * 2.05, duration: pullDuration, sfx: "gravityPull" });
      broadcastPvpAction({ kind: "ring", x: tx, y: ty, radPx: rad * TILE_SIZE, color: "#a855f7", dur: 0.5 });
      broadcastPvpAction({ kind: "gravity_well", x: tx, y: ty, radius: rad, duration: pullDuration, pullSpeed: 2.35 });
    }
    for (const e of [...s.level.enemies]) {
      const d = Math.hypot(e.x - tx, e.y - ty);
      if (d <= rad + 0.65) {
        e.stunTimer = Math.max(e.stunTimer || 0, rootDur);
        damageEnemy(e, initialDmg, false, `${spell.name} Pull`, 0, 0, { isSkill: true, isAoe: true, stunDur: rootDur });
      }
    }
    addLog(`${spell.name}: Pulling enemies inward for 2.0s before collapse!`, "story");
    return;
  }

  if (spell.type === "thorn_salvo") {
    sfx.windVolley();
    p.anim = p.heroClass === "ranger" ? "bow" : "attack";
    p.animTimer = 0.22;
    const speed = 13.8;
    const dmg = Math.round(stats.atk * spell.mults[rIdx]);
    const chillDur = spell.chills?.[rIdx] || 1.8;
    for (const offset of [-0.34, -0.17, 0, 0.17, 0.34]) {
      const a = angle + offset;
      const sx = p.x + Math.cos(a) * 0.35;
      const sy = p.y + Math.sin(a) * 0.35;
      s.projectiles.push({
        x: sx, y: sy, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed,
        radius: 0.22, color: spell.color, dmg, chill: chillDur,
        isEnemy: false, isArrow: true, projKind: "thorn_shot", isSkill: true, life: 0.62, label: spell.name,
      });
      if (s.isPvp) {
        broadcastPvpAction({ kind: "projectile", x: sx, y: sy, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed, radius: 0.22, color: spell.color, isArrow: true, projKind: "thorn_shot", life: 0.62 });
      }
    }
    return;
  }

  if (spell.type === "vine_snare") {
    const { tx, ty } = findVisibleTargetPos(p, angle, spell.range || 4.5, 3.6);
    const rad = spell.radius || 2.2;
    const dmg = Math.round(stats.atk * spell.mults[rIdx]);
    const stunDur = spell.stuns?.[rIdx] || 1.6;
    sfx.hit();
    spawnVfxAnim(tx, ty, "vfx_vine_snare", rad * TILE_SIZE * 1.9, 0.95);
    spawnRing(tx, ty, rad * TILE_SIZE, "#22c55e", 0.42);
    spawnBurst(tx, ty, "#4ade80", 16, 1.2);
    if (s.isPvp) {
      broadcastPvpAction({ kind: "vfx_anim", x: tx, y: ty, sheetKey: "vfx_vine_snare", sizePx: rad * TILE_SIZE * 1.9, duration: 0.95, sfx: "hit" });
      broadcastPvpAction({ kind: "ring", x: tx, y: ty, radPx: rad * TILE_SIZE, color: "#22c55e", dur: 0.42, floatText: "SNARED!", floatColor: "#4ade80" });
    }
    for (const e of [...s.level.enemies]) {
      if (Math.hypot(e.x - tx, e.y - ty) <= rad + 0.35) {
        e.stunTimer = Math.max(e.stunTimer || 0, stunDur);
        damageEnemy(e, dmg, false, spell.name, 0, 0, { isSkill: true, isAoe: true, stunDur });
      }
    }
    addFloat(tx, ty - 0.4, "SNARED!", "#4ade80");
    return;
  }

  if (spell.type === "leaf_tempest") {
    const dur = spell.duration || 2.6;
    const rad = spell.radii[rIdx];
    const dmg = Math.round(stats.atk * spell.mults[rIdx]) + (spell.flats?.[rIdx] || 0);
    sfx.windVolley();
    p.hasteTimer = Math.max(p.hasteTimer || 0, dur);
    p.hasteBonus = Math.max(p.hasteBonus || 0.7, 1.25);
    p.leafTempest = { timer: dur, tickInterval: spell.tickInterval || 0.35, tickTimer: 0, radius: rad, dmg, spell };
    spawnVfxAnim(p.x, p.y, "vfx_leaf_storm", rad * TILE_SIZE * 1.9, 0.7);
    if (s.isPvp) broadcastPvpAction({ kind: "vfx_anim", x: p.x, y: p.y, sheetKey: "vfx_leaf_storm", sizePx: rad * TILE_SIZE * 1.9, duration: 0.7, sfx: "windVolley" });
    addLog(`${spell.name}: Summoned a whirling emerald tempest!`, "story");
    return;
  }

  // === Crimson Reaver Spells ===
  if (spell.type === "sanguine_reap") {
    const dmg = Math.round(stats.atk * spell.mults[rIdx]) + (spell.flats?.[rIdx] || 0);
    const rad = spell.range || 2.9;
    p.anim = "attack";
    p.animTimer = 0.26;
    sfx.playClip("assets/generated/reaver-sfx/sfx_1a_sanguine_reap.wav", 0.65);
    const vx = p.x + Math.cos(angle) * 1.1;
    const vy = p.y + Math.sin(angle) * 1.1;
    spawnVfxAnim(vx, vy, "vfx_reaver_sanguine_reap", rad * TILE_SIZE * 1.4, 0.42, { angle });
    spawnVfxAnim(vx, vy, "vfx_reaver_blood_vfx1", rad * TILE_SIZE * 1.3, 0.46, { angle, alpha: 0.9 });
    s.slashes.push({
      x: p.x * TILE_SIZE,
      y: p.y * TILE_SIZE,
      angle,
      radius: rad * TILE_SIZE * 0.9,
      life: 0.28,
      maxLife: 0.28,
      variant: "gold",
      sheetKey: "vfx_reaver_slash_3",
      flipY: false,
      color: "#ef4444",
    });
    spawnBurst(vx, vy, "#ef4444", 12, 1.1);
    if (s.isPvp) {
      broadcastPvpAction({ kind: "vfx_anim", x: vx, y: vy, sheetKey: "vfx_reaver_sanguine_reap", sizePx: rad * TILE_SIZE * 1.4, duration: 0.42, angle });
      broadcastPvpAction({ kind: "slash", x: p.x, y: p.y, angle, radius: rad * TILE_SIZE * 0.9, sheetKey: "vfx_greatsword_sweep", color: "#ef4444", life: 0.28 });
    }
    let totalHealed = 0;
    for (const e of [...s.level.enemies]) {
      const dx = e.x - p.x;
      const dy = e.y - p.y;
      const dist = Math.hypot(dx, dy);
      if (dist <= rad) {
        let diff = Math.abs(Math.atan2(dy, dx) - angle);
        if (diff > Math.PI) diff = Math.PI * 2 - diff;
        if (diff <= 1.65 || dist < 0.85) {
          const isCrit = Math.random() * 100 < stats.crit;
          const hitDmg = Math.round(dmg * (isCrit ? 1.4 : 1));
          damageEnemy(e, hitDmg, isCrit, spell.name, Math.cos(angle) * 3.5, Math.sin(angle) * 3.5, { isSkill: true, isAoe: true });
          totalHealed += Math.max(2, Math.round(hitDmg * 0.25));
        }
      }
    }
    if (totalHealed > 0) {
      healPlayer(Math.min(Math.round(stats.maxHp * 0.22), totalHealed), spell.name);
    }
    return;
  }

  if (spell.type === "blood_lance") {
    const dmg = Math.round(stats.atk * spell.mults[rIdx]) + (spell.flats?.[rIdx] || 0);
    const speed = 15.0;
    const sx = p.x + Math.cos(angle) * 0.45;
    const sy = p.y + Math.sin(angle) * 0.45;
    sfx.playClip("assets/generated/reaver-sfx/sfx_1b_blood_lance.wav", 0.65);
    spawnVfxAnim(sx, sy, "vfx_reaver_blood_lance", 72, 0.36, { angle });
    spawnVfxAnim(sx, sy, "vfx_reaver_blood_vfx2", 82, 0.44, { angle, alpha: 0.9 });
    s.projectiles.push({
      x: sx,
      y: sy,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      radius: 0.3,
      color: "#ef4444",
      dmg,
      isCrit: Math.random() * 100 < stats.crit,
      isEnemy: false,
      isArrow: true,
      projKind: "piercing_lance",
      isSkill: true,
      pierce: true,
      hitIds: new Set(),
      bleed: 3.0,
      mpOnHit: 2,
      life: 0.55,
      label: spell.name,
    });
    if (s.isPvp) {
      broadcastPvpAction({ kind: "vfx_anim", x: sx, y: sy, sheetKey: "vfx_reaver_blood_lance", sizePx: 72, duration: 0.36, angle });
      broadcastPvpAction({ kind: "projectile", x: sx, y: sy, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, radius: 0.3, color: "#ef4444", isArrow: true, projKind: "piercing_lance", pierce: true, life: 0.55 });
    }
    return;
  }

  if (spell.type === "crimson_vortex") {
    const { tx, ty } = findVisibleTargetPos(p, angle, spell.range || 5.2, 3.8);
    const rad = spell.radius || 2.3;
    const totalDmg = Math.round(stats.atk * spell.mults[rIdx]) + (spell.flats?.[rIdx] || 0);
    const tickDmg = Math.max(2, Math.round(totalDmg / 6));
    sfx.playClip("assets/generated/reaver-sfx/sfx_2a_crimson_vortex.wav", 0.65);
    if (!s.infernoZones) s.infernoZones = [];
    s.infernoZones.push({
      x: tx,
      y: ty,
      radius: rad,
      baseRadius: rad,
      maxRadius: rad,
      timer: 3.0,
      duration: 3.0,
      tickTimer: 0.5,
      tickInterval: 0.5,
      tickDmg,
      color: "#ef4444",
      isBloodVortex: true,
      spell,
    });
    const vortexW = rad * TILE_SIZE * 0.95;
    spawnVfxAnim(tx, ty + 0.2, "vfx_bleeding", vortexW * 0.95, 3.0, { anchorX: 0.5, anchorY: 0.88, loops: 4, alpha: 0.92 });
    spawnVfxAnim(tx, ty + 0.25, "vfx_reaver_crimson_vortex", vortexW, 3.0, {
      anchorX: 0.5,
      anchorY: 0.88,
      loops: 4,
      filter: "sepia(1) saturate(8) hue-rotate(-48deg) brightness(1.08) contrast(1.25) drop-shadow(0 0 8px rgba(239,68,68,0.85))",
    });
    spawnRing(tx, ty, rad * TILE_SIZE, "#ef4444", 0.4);
    if (s.isPvp) {
      broadcastPvpAction({ kind: "vfx_anim", x: tx, y: ty + 0.2, sheetKey: "vfx_bleeding", sizePx: vortexW * 0.95, duration: 3.0, anchorX: 0.5, anchorY: 0.88, loops: 4 });
      broadcastPvpAction({ kind: "vfx_anim", x: tx, y: ty + 0.25, sheetKey: "vfx_reaver_crimson_vortex", sizePx: vortexW, duration: 3.0, anchorX: 0.5, anchorY: 0.88, loops: 4 });
      broadcastPvpAction({ kind: "ring", x: tx, y: ty, radPx: rad * TILE_SIZE, color: "#ef4444", dur: 0.4 });
    }
    return;
  }

  if (spell.type === "sanguine_chains") {
    const { tx, ty } = findVisibleTargetPos(p, angle, spell.range || 5.5, 4.0);
    const dmg = Math.round(stats.atk * spell.mults[rIdx]) + (spell.flats?.[rIdx] || 0);
    const stunDur = spell.stuns?.[rIdx] || 1.2;
    sfx.playClip("assets/generated/reaver-sfx/sfx_2b_sanguine_chains.wav", 0.65);
    const chainMidX = (p.x + tx) * 0.5;
    const chainMidY = (p.y + ty) * 0.5;
    const chainDistPx = Math.max(84, Math.hypot(tx - p.x, ty - p.y) * TILE_SIZE);
    spawnVfxAnim(chainMidX, chainMidY, "vfx_reaver_chain_lash", chainDistPx, 0.36, { angle, alpha: 0.95 });
    spawnVfxAnim(tx, ty, "vfx_reaver_chain_bind", 2.2 * TILE_SIZE * 1.35, 0.65, { alpha: 0.94 });
    spawnVfxAnim(tx, ty, "vfx_reaver_sanguine_chains", 2.4 * TILE_SIZE * 1.5, 0.55, { alpha: 0.85 });
    spawnRing(tx, ty, 2.2 * TILE_SIZE, "#e11d48", 0.38);
    spawnBurst(tx, ty, "#ef4444", 14, 1.15);
    if (s.isPvp) {
      broadcastPvpAction({ kind: "vfx_anim", x: chainMidX, y: chainMidY, sheetKey: "vfx_reaver_chain_lash", sizePx: chainDistPx, duration: 0.36, angle });
      broadcastPvpAction({ kind: "vfx_anim", x: tx, y: ty, sheetKey: "vfx_reaver_chain_bind", sizePx: 2.2 * TILE_SIZE * 1.35, duration: 0.65 });
      broadcastPvpAction({ kind: "ring", x: tx, y: ty, radPx: 2.2 * TILE_SIZE, color: "#e11d48", dur: 0.38, floatText: "CHAINED!", floatColor: "#fb7185" });
    }
    for (const e of [...s.level.enemies]) {
      if (Math.hypot(e.x - tx, e.y - ty) <= 2.35) {
        const pullDx = p.x - e.x;
        const pullDy = p.y - e.y;
        const d = Math.hypot(pullDx, pullDy) || 1;
        if (!e.isPvpPlayer && !e.isBoss) {
          moveWithSlide(e, (pullDx / d) * Math.min(2.2, d * 0.6), (pullDy / d) * Math.min(2.2, d * 0.6), e.radius || 0.35);
        }
        e.stunTimer = Math.max(e.stunTimer || 0, stunDur);
        damageEnemy(e, dmg, false, spell.name, 0, 0, { isSkill: true, isAoe: true, stunDur });
      }
    }
    addFloat(tx, ty - 0.4, "CHAINED!", "#fb7185");
    return;
  }

  if (spell.type === "pact_of_the_chalice") {
    const dur = spell.duration || 5.0;
    const sacrifice = Math.max(1, Math.floor(p.hp * 0.1));
    p.hp = Math.max(1, p.hp - sacrifice);
    const atkBonus = Math.max(3, Math.round(stats.atk * (spell.atkMults?.[rIdx] || 0.28)));
    p.tempAtk = Math.max(p.tempAtk || 0, atkBonus);
    p.tempAtkTimer = Math.max(p.tempAtkTimer || 0, dur);
    p.hasteTimer = Math.max(p.hasteTimer || 0, dur);
    p.hasteBonus = Math.max(p.hasteBonus || 0.7, spell.speedBonuses?.[rIdx] || 0.6);
    p.chaliceLifestealTimer = Math.max(p.chaliceLifestealTimer || 0, dur);
    sfx.playClip("assets/generated/reaver-sfx/sfx_3a_pact_of_the_chalice.wav", 0.65);
    p.crimsonFlashTimer = 0.65;
    p.crimsonFlashMax = 0.65;
    spawnRing(p.x, p.y, 44, "#fb7185", 0.35);
    spawnBurst(p.x, p.y, "#ef4444", 12, 1.0);
    addFloat(p.x, p.y - 0.5, `BLOOD PACT +${atkBonus} ATK!`, "#fb7185");
    if (s.isPvp) {
      broadcastPvpAction({ kind: "ring", x: p.x, y: p.y, radPx: 44, color: "#fb7185", dur: 0.35 });
    }
    runtime.uiDirty = true;
    return;
  }

  if (spell.type === "hematic_shroud") {
    const dur = spell.duration || 4.5;
    const defBonus = spell.defBonuses?.[rIdx] || 10;
    p.tempDef = Math.max(p.tempDef || 0, defBonus);
    p.tempDefTimer = Math.max(p.tempDefTimer || 0, dur);
    p.retributionTimer = Math.max(p.retributionTimer || 0, dur);
    p.retributionReflect = Math.max(p.retributionReflect || 0.3, spell.reflects?.[rIdx] || 0.35);
    p.retributionRadius = 2.4;
    healPlayer(Math.max(4, Math.round(stats.maxHp * 0.08)), spell.name);
    sfx.playClip("assets/generated/reaver-sfx/sfx_3b_hematic_shroud.wav", 0.65);
    p.crimsonFlashTimer = 0.65;
    p.crimsonFlashMax = 0.65;
    spawnRing(p.x, p.y, 42, "#be123c", 0.35);
    addFloat(p.x, p.y - 0.5, `SHROUD +${defBonus} DEF!`, "#fb7185");
    if (s.isPvp) {
      broadcastPvpAction({ kind: "vfx_anim", x: p.x, y: p.y, sheetKey: "vfx_reaver_hematic_shroud", sizePx: 92, duration: 1.2 });
      broadcastPvpAction({ kind: "ring", x: p.x, y: p.y, radPx: 42, color: "#be123c", dur: 0.35 });
    }
    runtime.uiDirty = true;
    return;
  }

  if (spell.type === "crimson_eclipse") {
    const rad = spell.radii?.[rIdx] || 3.6;
    const chargeDur = 2.5;
    const hpSac = Math.max(1, Math.floor(p.hp * (spell.hpCostPct || 0.25)));
    p.hp = Math.max(1, p.hp - hpSac);
    addFloat(p.x, p.y - 0.35, `-${hpSac} HP`, "#ef4444");
    sfx.playClip("assets/generated/reaver-sfx/sfx_ult_a_crimson_eclipse.wav", 0.72);
    p.ultCharge = {
      timer: chargeDur,
      duration: chargeDur,
      rankIdx: rIdx,
      spell,
      radius: rad,
      isEclipse: true,
      movedMap: new Map(),
    };
    spawnRing(p.x, p.y, rad * TILE_SIZE, "#f43f5e", 0.35);
    addFloat(p.x, p.y - 0.6, "CRIMSON ECLIPSE!", "#fb7185");
    if (s.isPvp) {
      broadcastPvpAction({ kind: "ult_charge", x: p.x, y: p.y, radius: rad, duration: chargeDur, isEclipse: true });
    }
    runtime.uiDirty = true;
    return;
  }

  if (spell.type === "feast_of_the_warlock") {
    const dur = spell.duration || 2.4;
    const rad = spell.radii?.[rIdx] || 3.6;
    const dmg = Math.round(stats.atk * spell.mults[rIdx]) + (spell.flats?.[rIdx] || 0);
    sfx.playClip("assets/generated/reaver-sfx/sfx_ult_b_feast_of_the_warlock.wav", 0.72);
    p.hasteTimer = Math.max(p.hasteTimer || 0, dur);
    p.hasteBonus = Math.max(p.hasteBonus || 0.7, 1.15);
    p.feastWarlock = { timer: dur, tickInterval: 0.35, tickTimer: 0, radius: rad, dmg, spell };
    spawnVfxAnim(p.x, p.y, "vfx_reaver_slash_2", rad * TILE_SIZE * 1.65, 0.75, { loops: 2, filter: "sepia(1) saturate(8) hue-rotate(-48deg) brightness(0.98) contrast(1.25)", alpha: 0.92 });
    spawnVfxAnim(p.x, p.y - 0.35, "vfx_doom_mark", 62, 0.95, { followTarget: p, offsetY: -22, alpha: 0.95 });
    spawnRing(p.x, p.y, rad * TILE_SIZE, "#f43f5e", 0.4);
    if (s.isPvp) {
      broadcastPvpAction({ kind: "vfx_anim", x: p.x, y: p.y, sheetKey: "vfx_reaver_slash_2", sizePx: rad * TILE_SIZE * 1.65, duration: 0.75, loops: 2 });
      broadcastPvpAction({ kind: "vfx_anim", x: p.x, y: p.y - 0.35, sheetKey: "vfx_doom_mark", sizePx: 62, duration: 0.95 });
      broadcastPvpAction({ kind: "ring", x: p.x, y: p.y, radPx: rad * TILE_SIZE, color: "#f43f5e", dur: 0.4 });
    }
    addLog(`${spell.name}: Unleashed a crimson blood-wraith swarm!`, "story");
  }
}

export function stunPlayer(duration, sourceName = "Boss", color = "#facc15") {
  const s = runtime.state;
  if (!s || s.runEnded || s.dyingTimer > 0) return;
  const p = s.player;
  p.stunTimer = Math.max(p.stunTimer || 0, duration);
  p.ultCharge = null;
  p.rapidSlash = null;
  p.valiantCharge = null;
  p.radiantCharge = null;
  if (s.isPvp) broadcastPvpAction({ kind: "clear_charges" });
  p.vx = 0;
  p.vy = 0;
  addFloat(p.x, p.y - 0.5, "STUNNED!", color);
  spawnBurst(p.x, p.y, color, 10, 0.9);
  addLog(`${sourceName} stunned you for ${duration.toFixed(1)}s!`, "combat");
}

export function hurtPlayer(rawDmg, sourceName, knockX = 0, knockY = 0, options = {}) {
  const s = runtime.state;
  const p = s.player;
  if (p.iFrames > 0 || s.runEnded || s.dyingTimer > 0) return;

  const stats = getPlayerStats();
  if (!options.isReflect && (stats.dodgePct || 0) > 0 && Math.random() * 100 < stats.dodgePct) {
    p.iFrames = 0.25;
    addFloat(p.x, p.y - 0.45, "DODGED!", "#38bdf8");
    spawnRing(p.x, p.y, 18, "#38bdf8", 0.2);
    return;
  }
  const flatBlock = Math.floor(stats.def * 0.35) + (stats.flatBlock || 0);
  const pctMult = 100 / (100 + stats.def * 2.2);
  const reduceMult = 1 - Math.min(0.4, (stats.dmgReducePct || 0) / 100);
  const dmg = Math.max(1, Math.round(Math.max(1, rawDmg - flatBlock) * pctMult * reduceMult));
  const blocked = Math.max(0, rawDmg - dmg);
  p.hp = Math.max(0, p.hp - dmg);
  p.iFrames = 0.45;
  p.anim = "hurt";
  p.animTimer = 0.25;
  p.kbX += knockX;
  p.kbY += knockY;
  s.shake = Math.max(s.shake, 5);

  sfx.hit();
  addFloat(p.x, p.y, `-${dmg}`, "#ef4444");
  spawnBurst(p.x, p.y, "#ef4444", 10);
  addLog(`${sourceName} hits you for ${dmg} damage${blocked > 0 ? ` (${blocked} blocked)` : ""}.`, "combat");

  if (hasRelic("aegis_heart", p) && p.hp > 0 && p.hp < stats.maxHp * 0.4 && (p.aegisHeartCd || 0) <= 0) {
    p.aegisHeartCd = 14.0;
    p.tempDef = Math.max(p.tempDef || 0, 8);
    p.tempDefTimer = Math.max(p.tempDefTimer || 0, 5.0);
    spawnRing(p.x, p.y, 40, "#facc15", 0.35);
    addFloat(p.x, p.y - 0.55, "BASTION HEART!", "#facc15");
    addLog("Heart of Bastion activated (+8 DEF for 5s)!", "story");
  }

  if (!options.isReflect && p.retributionTimer > 0) {
    const reflectDmg = Math.max(1, Math.round(rawDmg * (p.retributionReflect || 0.45)));
    for (const e of [...s.level.enemies]) {
      if (Math.hypot(e.x - p.x, e.y - p.y) <= (p.retributionRadius || 2.1) + 0.4) {
        damageEnemy(e, reflectDmg, false, "Seal of Retribution", 0, 0, { isReflect: true, noOnHit: true });
      }
    }
  }
  if (!options.isReflect && (stats.setPassives.has("vanguard_thorns") || (stats.thornsPct || 0) > 0)) {
    const reflectPct = (stats.setPassives.has("vanguard_thorns") ? 0.25 : 0) + (stats.thornsPct || 0) / 100;
    const thornDmg = Math.max(1, Math.round(rawDmg * reflectPct));
    for (const e of [...s.level.enemies]) {
      if (Math.hypot(e.x - p.x, e.y - p.y) <= 1.65) {
        damageEnemy(e, thornDmg, false, "Thorns", 0, 0, { isReflect: true, noOnHit: true });
      }
    }
  }

  runtime.uiDirty = true;

  if (p.hp <= 0) {
    p.hp = 0;
    p.anim = "death";
    p.animTimer = 1.0;
    spawnBurst(p.x, p.y, "#f87171", 20, 1.2);
    if (s.isPvp) {
      notifyLocalPvpDefeat();
    } else {
      s.dyingTimer = 0.9;
    }
  }
}

export function endRun(victory) {
  const s = runtime.state;
  s.runEnded = true;
  clearSavedRun();
  const shardsEarned = Math.max(1, Math.floor(s.floor / 2) + (victory ? 5 : 0));
  runtime.meta.soulShards += shardsEarned;
  if (victory) runtime.meta.victories = (runtime.meta.victories || 0) + 1;
  if (s.floor > (runtime.meta.bestFloor || 1)) runtime.meta.bestFloor = s.floor;
  if (s.isEndless && s.floor > (runtime.meta.endlessBestFloor || 0)) runtime.meta.endlessBestFloor = s.floor;

  const heroName = s.player.name || "Sir Aldric";
  const clsName = HERO_CLASSES[s.player.heroClass === "paladin" ? "gilded" : s.player.heroClass]?.name || "Gilded Knight";
  const secs = Math.floor(s.elapsed);
  const mins = Math.floor(secs / 60);
  const rem = String(secs % 60).padStart(2, "0");

  if (!Array.isArray(runtime.meta.runHistory)) runtime.meta.runHistory = [];
  const runEntry = {
    heroName,
    heroClass: clsName,
    level: s.player.level || 1,
    difficulty: s.difficulty,
    floor: s.floor,
    isEndless: Boolean(s.isEndless),
    kills: s.kills,
    gold: s.player.gold || 0,
    shards: shardsEarned,
    crownShards: (s.player.crownShards || []).filter(Boolean).length,
    time: `${mins}:${rem}`,
    victory: Boolean(victory),
    date: new Date().toLocaleDateString(),
  };
  runtime.meta.runHistory.unshift(runEntry);
  if (runtime.meta.runHistory.length > 50) runtime.meta.runHistory.length = 50;
  saveRunToDb(runEntry);
  saveMeta();

  const dlg = document.getElementById("end-dialog");
  document.getElementById("end-dialog-title").textContent = victory
    ? "Victory! The Crown Reforged"
    : "You Have Fallen";
  document.getElementById("end-dialog-summary").textContent = victory
    ? `Malakor's obsidian staff shatters! ${heroName} returns to Oakhaven Bastion bearing all three Crown Shards.`
    : `${heroName} fell on Floor ${s.floor}. Your Soul Shards return to Oakhaven Sanctum to strengthen the next descent.`;

  document.getElementById("end-stats").innerHTML = `
    <div class="stat-pill"><span>Floor Reached</span><strong>${s.floor}${s.isEndless ? " (Endless)" : " / 12"}</strong></div>
    <div class="stat-pill"><span>Enemies Slain</span><strong>${s.kills}</strong></div>
    <div class="stat-pill"><span>Time Survived</span><strong>${mins}:${rem}</strong></div>
    <div class="stat-pill"><span>Soul Shards</span><strong>+${shardsEarned}</strong></div>
  `;

  const endlessBtn = document.getElementById("btn-end-endless");
  if (endlessBtn) {
    endlessBtn.hidden = !victory;
  }
  const sanctumBtn = document.getElementById("btn-end-sanctum");
  if (sanctumBtn) {
    sanctumBtn.textContent = "Return to Oakhaven Sanctum";
  }

  if (combatHooks.updateUI) combatHooks.updateUI();
  dlg.showModal();
}

combatHooks.endRun = endRun;
