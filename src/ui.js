import { bgm, sfx } from "./audio.js";
import { castSpell, combatHooks, upgradeSkillById } from "./combat.js";
import { CLASS_DEFAULT_LOADOUTS, DEFAULT_LOADOUT, HERO_CLASSES, RELICS, SPELLS } from "./data.js";
import { pvpHooks } from "./pvp.js";
import { renderHooks } from "./renderer.js";
import {
  addLog,
  getActiveSetBonuses,
  getActiveSpells,
  getDashMpCost,
  getMaxInventory,
  getPlayerStats,
  getRarityInfo,
  getWeaponCategory,
  isBetterEquipmentItem,
  isWeaponSubPairValid,
  loadSavedRun,
  runtime,
  saveRun,
} from "./state.js";
import { worldHooks } from "./world.js";

export const uiHooks = {
  useShortcut: null,
  openItemActionDialog: null,
  openEquippedActionDialog: null,
};

let invPage = 0;
let batchSelectMode = false;
const batchSelected = new Set();
let invToolbarWired = false;

function ensureInvToolbarWired() {
  if (invToolbarWired) return;
  invToolbarWired = true;
  document.getElementById("inv-prev-page")?.addEventListener("click", () => {
    if (invPage > 0) {
      invPage -= 1;
      runtime.uiDirty = true;
      updateUI();
    }
  });
  document.getElementById("inv-next-page")?.addEventListener("click", () => {
    const p = runtime.state?.player;
    const totalPages = Math.max(1, Math.ceil(getMaxInventory(p) / 15));
    if (invPage < totalPages - 1) {
      invPage += 1;
      runtime.uiDirty = true;
      updateUI();
    }
  });
  document.getElementById("inv-batch-toggle")?.addEventListener("click", () => {
    batchSelectMode = true;
    batchSelected.clear();
    updateUI();
  });
  document.getElementById("inv-batch-cancel")?.addEventListener("click", () => {
    batchSelectMode = false;
    batchSelected.clear();
    updateUI();
  });
  document.getElementById("inv-batch-delete")?.addEventListener("click", () => {
    const s = runtime.state;
    const p = s?.player;
    if (!p || batchSelected.size === 0) return;
    const indices = [...batchSelected].filter((idx) => idx >= 0 && idx < p.inventory.length).sort((a, b) => b - a);
    if (!indices.length) return;
    for (const idx of indices) {
      p.inventory.splice(idx, 1);
    }
    sfx.hit();
    addLog(`Discarded ${indices.length} item${indices.length > 1 ? "s" : ""} from inventory.`, "story");
    batchSelected.clear();
    batchSelectMode = false;
    saveRun();
    runtime.uiDirty = true;
    updateUI();
  });
  document.getElementById("inv-auto-equip")?.addEventListener("click", () => {
    const p = runtime.state?.player;
    if (!p) return;
    let equippedCount = 0;
    for (let pass = 0; pass < 8; pass++) {
      let bestIdx = -1;
      for (let i = 0; i < p.inventory.length; i++) {
        if (isBetterEquipmentItem(p.inventory[i], p)) {
          bestIdx = i;
          break;
        }
      }
      if (bestIdx < 0) break;
      const item = p.inventory[bestIdx];
      const prev = p.equipment[item.slot];
      p.equipment[item.slot] = item;
      p.inventory.splice(bestIdx, 1);
      if (prev) p.inventory.push(prev);
      if (item.slot === "weapon" && p.equipment.subweapon && !isWeaponSubPairValid(item, p.equipment.subweapon)) {
        p.inventory.push(p.equipment.subweapon);
        p.equipment.subweapon = null;
      } else if (item.slot === "subweapon" && p.equipment.weapon && !isWeaponSubPairValid(p.equipment.weapon, item)) {
        p.inventory.push(p.equipment.weapon);
        p.equipment.weapon = null;
      }
      equippedCount += 1;
    }
    if (equippedCount > 0) {
      sfx.loot();
      addLog(`Auto-equipped ${equippedCount} gear upgrade${equippedCount > 1 ? "s" : ""}!`, "loot");
      saveRun();
      runtime.uiDirty = true;
      updateUI();
    }
  });
}

export function buildSpellButtons() {
  const activeSpells = getActiveSpells(runtime.state?.player);
  const spellBar = document.getElementById("spell-bar");
  spellBar.innerHTML = "";
  for (const sp of activeSpells) {
    const wrap = document.createElement("div");
    wrap.className = `spell-slot-wrap${sp.isUltimate ? " ult" : ""}`;
    wrap.dataset.spellId = sp.id;

    const mainRow = document.createElement("div");
    mainRow.className = "spell-slot-main";

    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "spell-btn";
    btn.dataset.spellId = sp.id;
    btn.title = `${sp.desc} (Hotkey: ${sp.hotkey})`;
    const isPvpMode = Boolean(runtime.state?.isPvp);
    btn.innerHTML = `
      <div class="spell-cd-overlay" style="transform: scaleY(0)"></div>
      <img src="${sp.icon}" alt="" />
      <div class="spell-meta">
        <strong>[${sp.hotkey}] ${sp.name}</strong>
        <span>${isPvpMode ? "Free (PvP)" : `${sp.mpCost} MP`}</span>
      </div>
    `;
    btn.addEventListener("click", () => castSpell(sp.id));

    const plusBtn = document.createElement("button");
    plusBtn.type = "button";
    plusBtn.className = "spell-plus-btn";
    plusBtn.textContent = "+";
    plusBtn.title = "Unlock / Upgrade Skill (1 Skill Pt)";
    plusBtn.hidden = true;
    plusBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      upgradeSkillById(sp.id);
    });

    mainRow.appendChild(btn);
    mainRow.appendChild(plusBtn);

    const pipsEl = document.createElement("div");
    pipsEl.className = "spell-pips";
    pipsEl.setAttribute("aria-label", `${sp.name} level indicator`);
    for (let r = 0; r < sp.maxRank; r++) {
      const pip = document.createElement("span");
      pip.className = "spell-pip";
      pipsEl.appendChild(pip);
    }

    wrap.appendChild(mainRow);
    wrap.appendChild(pipsEl);
    spellBar.appendChild(wrap);
  }

  activeSpells.forEach((sp, idx) => {
    const tBtn = document.getElementById(`touch-skill-${idx + 1}`);
    if (!tBtn) return;
    tBtn.dataset.spellId = sp.id;
    const pipsHtml = Array.from({ length: sp.maxRank }, () => `<span class="ts-pip"></span>`).join("");
    tBtn.innerHTML = `<span class="ts-plus" hidden>+</span><img src="${sp.icon}" alt="${sp.name}" /><span class="ts-cd" hidden></span><div class="ts-pips">${pipsHtml}</div>`;
    const plusEl = tBtn.querySelector(".ts-plus");
    if (plusEl) {
      plusEl.addEventListener("pointerdown", (e) => {
        e.preventDefault();
        e.stopPropagation();
        upgradeSkillById(sp.id);
      });
    }
  });
}

export function updateCooldownUI() {
  const s = runtime.state;
  if (!s) return;
  const p = s.player;
  const isPvp = Boolean(s.isPvp);
  const stats = getPlayerStats();
  const mpDiscount = stats.setPassives.has("astral_efficiency") ? 0.75 : 1.0;

  for (const wrap of document.querySelectorAll(".spell-slot-wrap")) {
    const btn = wrap.querySelector(".spell-btn");
    const sp = SPELLS.find((x) => x.id === wrap.dataset.spellId);
    if (!sp || !btn) continue;
    const rank = p.skillRanks[sp.id] || 0;
    const locked = rank <= 0;
    const maxed = rank >= sp.maxRank;
    const reqHeroLv = !maxed && sp.reqLevels ? sp.reqLevels[rank] : null;
    const canUpgrade = !maxed && (p.skillPoints || 0) > 0 && (reqHeroLv === null || p.level >= reqHeroLv);
    const cd = s.spellCooldowns[sp.id] || 0;
    const maxCd = locked ? 1 : sp.cooldowns[Math.min(rank - 1, sp.cooldowns.length - 1)];
    const ratio = locked ? 0 : Math.min(1, cd / maxCd);
    const overlay = btn.querySelector(".spell-cd-overlay");
    if (overlay) overlay.style.transform = `scaleY(${ratio})`;
    const costLabel = btn.querySelector(".spell-meta span");
    const effectiveCost = isPvp ? 0 : Math.max(1, Math.round(sp.mpCost * mpDiscount));
    const outOfMana = !isPvp && !locked && p.mp < effectiveCost;
    if (costLabel) {
      costLabel.textContent = locked
        ? canUpgrade
          ? "Ready to Unlock"
          : reqHeroLv !== null && p.level < reqHeroLv
            ? `Locked (Lv ${reqHeroLv})`
            : "Locked (Lv Up)"
        : outOfMana && cd <= 0
          ? "Out of Mana"
          : isPvp
            ? `Lv${rank}/${sp.maxRank} · Free`
            : `Lv${rank}/${sp.maxRank} · ${effectiveCost} MP`;
    }
    btn.classList.toggle("locked", locked);
    btn.classList.toggle("out-of-mana", outOfMana && cd <= 0);
    btn.disabled = locked || outOfMana || cd > 0 || Boolean(p.leap || p.ultCharge) || s.runEnded || s.dyingTimer > 0;

    const plusBtn = wrap.querySelector(".spell-plus-btn");
    if (plusBtn) {
      plusBtn.hidden = !canUpgrade;
      if (canUpgrade) {
        plusBtn.title = rank === 0 ? `Unlock ${sp.name} (1 Skill Pt)` : `Level up ${sp.name} to Lv ${rank + 1} (1 Skill Pt)`;
      }
    }

    const pipsEl = wrap.querySelector(".spell-pips");
    if (pipsEl) {
      pipsEl.title = `${sp.name}: Lv ${rank} / ${sp.maxRank}`;
      pipsEl.querySelectorAll(".spell-pip").forEach((pip, idx) => pip.classList.toggle("filled", idx < rank));
    }
  }

  for (const tBtn of document.querySelectorAll(".touch-skill-btn")) {
    const sp = SPELLS.find((x) => x.id === tBtn.dataset.spellId);
    if (!sp) continue;
    const rank = p.skillRanks[sp.id] || 0;
    const locked = rank <= 0;
    const cd = s.spellCooldowns[sp.id] || 0;
    const effectiveCost = isPvp ? 0 : Math.max(1, Math.round(sp.mpCost * mpDiscount));
    const outOfMana = !isPvp && !locked && p.mp < effectiveCost;
    const maxed = rank >= sp.maxRank;
    const reqHeroLv = !maxed && sp.reqLevels ? sp.reqLevels[rank] : null;
    const canUpgrade = !maxed && (p.skillPoints || 0) > 0 && (reqHeroLv === null || p.level >= reqHeroLv);

    tBtn.classList.toggle("locked", locked);
    tBtn.classList.toggle("on-cooldown", !locked && cd > 0);
    tBtn.classList.toggle("out-of-mana", outOfMana && cd <= 0);
    tBtn.disabled = locked || outOfMana || cd > 0 || Boolean(p.leap || p.ultCharge) || s.runEnded || s.dyingTimer > 0;
    const cdEl = tBtn.querySelector(".ts-cd");
    if (cdEl) {
      if (!locked && cd > 0) {
        cdEl.hidden = false;
        cdEl.classList.remove("oom");
        cdEl.textContent = String(Math.ceil(cd));
      } else if (outOfMana) {
        cdEl.hidden = false;
        cdEl.classList.add("oom");
        cdEl.textContent = "OUT OF MANA";
      } else {
        cdEl.hidden = true;
        cdEl.classList.remove("oom");
      }
    }
    const plusEl = tBtn.querySelector(".ts-plus");
    if (plusEl) plusEl.hidden = !canUpgrade;
    tBtn.querySelectorAll(".ts-pip").forEach((pip, idx) => pip.classList.toggle("filled", idx < rank));
  }

  const subType = p.equipment?.subweapon?.subType;
  const dashBaseLabel =
    subType === "shield"
      ? "Shield Dash"
      : subType === "arrows"
        ? "3x Arrow Dash"
        : subType === "book"
          ? "Blink Dash"
          : "Dash";
  const dashCost = getDashMpCost(p);
  const dashOutOfMana = !isPvp && p.mp < dashCost;
  const dashBtn = document.getElementById("btn-dash");
  if (dashBtn) {
    dashBtn.disabled = p.dashCd > 0 || dashOutOfMana;
    dashBtn.classList.toggle("on-cooldown", p.dashCd > 0);
    dashBtn.classList.toggle("out-of-mana", dashOutOfMana);
    dashBtn.textContent = p.dashCd > 0
      ? `${dashBaseLabel} (${p.dashCd.toFixed(1)}s)`
      : dashOutOfMana
        ? `Out of Mana (${dashCost} MP)`
        : isPvp
          ? `${dashBaseLabel} (6s CD)`
          : `${dashBaseLabel} (${dashCost} MP)`;
    dashBtn.title = "Dash skill adapts to Sub-Weapon: Shield = Shield Bash · Arrows = 3 Ricochet Arrows · Tome/Book = Blink Teleport";
  }
  const tDash = document.getElementById("touch-btn-dash");
  const tDashCd = document.getElementById("touch-dash-cd");
  if (tDash && tDashCd) {
    tDash.disabled = p.dashCd > 0 || dashOutOfMana;
    tDash.classList.toggle("on-cooldown", p.dashCd > 0);
    tDash.classList.toggle("out-of-mana", dashOutOfMana);
    if (p.dashCd > 0) {
      tDashCd.hidden = false;
      tDashCd.classList.remove("oom");
      tDashCd.textContent = String(Math.ceil(p.dashCd));
    } else if (dashOutOfMana) {
      tDashCd.hidden = false;
      tDashCd.classList.add("oom");
      tDashCd.textContent = "OUT OF MANA";
    } else {
      tDashCd.hidden = true;
      tDashCd.classList.remove("oom");
    }
  }
  const skillBtn = document.getElementById("btn-skills");
  const ptsEl = document.getElementById("skill-points-count");
  const mSkillBtn = document.getElementById("mhud-btn-skills");
  const mPtsEl = document.getElementById("mhud-skill-pts");
  const pts = p.skillPoints || 0;
  if (skillBtn && ptsEl) {
    ptsEl.textContent = pts;
    skillBtn.classList.toggle("has-points", pts > 0);
  }
  if (mSkillBtn && mPtsEl) {
    mPtsEl.textContent = pts;
    mSkillBtn.classList.toggle("has-points", pts > 0);
  }

  const promptBtn = document.getElementById("btn-interact-prompt");
  if (promptBtn) {
    const ni = runtime.nearbyInteractable;
    const modalOpen = Boolean(document.querySelector("dialog[open]"));
    if (ni && !s.runEnded && !modalOpen) {
      const mobile = window.matchMedia?.("(max-width: 960px), (pointer: coarse)")?.matches;
      const nextText = mobile ? `Tap: ${ni.label}` : `${ni.label} [F]`;
      if (promptBtn.hidden) promptBtn.hidden = false;
      if (promptBtn.textContent !== nextText) promptBtn.textContent = nextText;
      promptBtn.style.borderColor = ni.color || "#facc15";
    } else if (!promptBtn.hidden) {
      promptBtn.hidden = true;
    }
  }
}

export function renderShortcuts() {
  const s = runtime.state;
  if (!s) return;
  const p = s.player;
  const slots = p.shortcuts || [null, null, null, null];
  for (const containerId of ["mobile-shortcuts", "drawer-shortcuts"]) {
    const container = document.getElementById(containerId);
    if (!container) continue;
    container.innerHTML = "";
    for (let idx = 0; idx < 4; idx++) {
      const itemId = slots[idx];
      const item = itemId ? p.inventory.find((i) => i.id === itemId) : null;
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "shortcut-slot";
      btn.title = item ? `${item.name} (Shortcut ${idx + 1})` : `Empty Shortcut ${idx + 1}`;
      if (item) {
        btn.innerHTML = `<img src="${item.icon}" alt="${item.name}" />${item.qty > 1 ? `<span class="inv-qty">${item.qty}</span>` : ""}`;
      } else {
        btn.textContent = String(idx + 1);
      }
      btn.addEventListener("click", () => {
        if (uiHooks.useShortcut) uiHooks.useShortcut(idx);
      });
      container.appendChild(btn);
    }
  }
}

export function updateUI() {
  const s = runtime.state;
  if (!s) return;
  runtime.uiDirty = false;
  const p = s.player;
  const stats = getPlayerStats();
  p.hp = Math.min(p.hp, stats.maxHp);
  p.mp = Math.min(p.mp, stats.maxMp);

  const cls = HERO_CLASSES[p.heroClass === "paladin" ? "gilded" : p.heroClass] || HERO_CLASSES.gilded;
  document.getElementById("hero-name").textContent = p.name || "Sir Aldric";
  const classEl = document.querySelector(".hero-class");
  if (classEl) {
    classEl.innerHTML = `${cls.name} &middot; Lv <span id="stat-level">${p.level}</span>`;
    classEl.title = `${cls.passiveName}: ${cls.passiveDesc} | ${cls.dashName}: ${cls.dashDesc}`;
  }
  const passiveCard = document.getElementById("hero-passive-card");
  if (passiveCard) {
    const passiveIcon = `assets/generated/hero_icons/passive_${cls.id === "gilded" ? "gilded" : cls.id === "ranger" ? "ranger" : "mage"}.png`;
    passiveCard.innerHTML = `
      <div class="hero-passive-head">
        <img src="${passiveIcon}" alt="" class="hero-passive-icon" />
        <div class="hero-passive-title">Passive &middot; ${cls.passiveName}</div>
      </div>
      <div class="hero-passive-desc">${cls.passiveDesc}</div>
      ${cls.growthDesc ? `<div class="hero-passive-growth">${cls.growthDesc}</div>` : ""}
    `;
  }
  document.getElementById("act-subtitle").textContent = `Floor ${s.floor} — ${s.level.act.name}`;
  document.getElementById("mhud-name").textContent = p.name || "Sir Aldric";
  document.getElementById("mhud-level").textContent = p.level;
  document.getElementById("mhud-hp").textContent = `${Math.ceil(p.hp)}/${stats.maxHp}`;
  document.getElementById("mhud-mp").textContent = `${Math.floor(p.mp)}/${stats.maxMp}`;
  document.getElementById("mhud-xp").textContent = `${p.xp}/${p.xpNext}`;
  document.getElementById("mhud-bar-hp").style.width = `${(p.hp / stats.maxHp) * 100}%`;
  document.getElementById("mhud-bar-mp").style.width = `${(p.mp / stats.maxMp) * 100}%`;
  document.getElementById("mhud-bar-xp").style.width = `${(p.xp / p.xpNext) * 100}%`;
  document.getElementById("soul-shards-count").textContent = runtime.meta.soulShards;
  document.getElementById("stat-hp").textContent = `${Math.ceil(p.hp)} / ${stats.maxHp}`;
  document.getElementById("stat-mp").textContent = `${Math.floor(p.mp)} / ${stats.maxMp}`;
  document.getElementById("stat-xp").textContent = `${p.xp} / ${p.xpNext}`;
  document.getElementById("bar-hp").style.width = `${(p.hp / stats.maxHp) * 100}%`;
  document.getElementById("bar-mp").style.width = `${(p.mp / stats.maxMp) * 100}%`;
  document.getElementById("bar-xp").style.width = `${(p.xp / p.xpNext) * 100}%`;

  document.getElementById("stat-atk").textContent = stats.atk;
  document.getElementById("stat-def").textContent = stats.def;
  document.getElementById("stat-crit").textContent = `${stats.crit}%`;
  document.getElementById("stat-gold").textContent = p.gold;

  const count = s.shardsCollected.filter(Boolean).length;
  document.getElementById("shards-collected").textContent = count;
  [1, 2, 3, 4].forEach((n, i) => {
    const el = document.getElementById(`crown-shard-${n}`);
    if (el) el.classList.toggle("collected", Boolean(s.shardsCollected[i]));
  });

  // Sync Mobile Attack Wheel knob icon with currently equipped weapon (sword / wand / arrow)
  const atkWheel = document.getElementById("touch-atk-wheel");
  if (atkWheel) {
    const wCat = getWeaponCategory(p.equipment?.weapon);
    const knobKind = wCat === "bow" ? "arrow" : wCat === "wand" ? "wand" : "sword";
    atkWheel.dataset.weaponKind = knobKind;
  }

  // Relics panel
  const relicsCountEl = document.getElementById("relics-count");
  const relicsListEl = document.getElementById("relics-list");
  if (relicsCountEl && relicsListEl) {
    const owned = p.relics || [];
    relicsCountEl.textContent = owned.length;
    relicsListEl.innerHTML = "";
    if (owned.length === 0) {
      relicsListEl.innerHTML = `<span class="hint-text">Find Relics at Shrines &amp; Trial Chests</span>`;
    } else {
      for (const rId of owned) {
        const rel = RELICS[rId];
        if (!rel) continue;
        const badge = document.createElement("div");
        badge.className = "relic-pill";
        badge.style.borderColor = rel.color;
        badge.title = rel.desc;
        badge.innerHTML = `<strong style="color:${rel.color}">${rel.name}</strong><span>${rel.desc}</span>`;
        relicsListEl.appendChild(badge);
      }
    }
  }

  const eqEl = document.getElementById("equipment-slots");
  eqEl.innerHTML = "";
  const slotOrder = ["helmet", "necklace", "weapon", "armor", "subweapon", "ring", "boots"];
  for (const slot of slotOrder) {
    const item = p.equipment?.[slot] || null;
    const row = document.createElement("div");
    row.className = "equip-slot";
    const slotLabel = slot === "subweapon" ? "Sub-Weapon" : slot;
    row.innerHTML = `<span class="slot-name">${slotLabel}</span>`;
    if (item) {
      const rInfo = getRarityInfo(item);
      row.style.borderLeft = `3px solid ${rInfo.color}`;
      row.style.cursor = "pointer";
      row.innerHTML += `<img src="${item.icon}" class="pixel-icon" alt="" /><span style="color:${rInfo.color}">${item.name}</span>`;
      row.title = `[${rInfo.label}] ${item.desc} — Click to Unequip or Delete`;
      row.addEventListener("click", () => {
        if (uiHooks.openEquippedActionDialog) uiHooks.openEquippedActionDialog(slot);
      });
    } else {
      row.innerHTML += `<span style="color:var(--muted)">Empty</span>`;
    }
    eqEl.appendChild(row);
  }

  const paperdollEl = document.getElementById("bag-equip-paperdoll");
  if (paperdollEl) {
    paperdollEl.innerHTML = "";
    const isRanger = p.heroClass === "ranger";
    const isMage = p.heroClass === "mage";
    const weaponType = isRanger ? "bow" : isMage ? "staff" : "sword";
    const subType = isRanger ? "quiver" : isMage ? "tome" : "shield";
    const silhouetteSvgs = {
      helmet: `<svg viewBox="0 0 24 24" class="pd-svg-silhouette" aria-hidden="true"><path d="M12 3c-4 0-7 3-7 7v7l3 2v-5h2v2h4v-2h2v5l3-2v-7c0-4-3-7-7-7zm-4.5 8.5c0-1.4 1.3-2.5 3-2.5v3.5h-3v-1zm6 1V9c1.7 0 3 1.1 3 2.5v1h-3z" fill="currentColor"/></svg>`,
      necklace: `<svg viewBox="0 0 24 24" class="pd-svg-silhouette" aria-hidden="true"><path d="M12 4c-4.4 0-8 2.8-8 6.2 0 2.7 2.2 5 5.4 5.8l.6-1.9C7.6 13.5 6 12 6 10.2 6 7.8 8.7 6 12 6s6 1.8 6 4.2c0 1.8-1.6 3.3-4 3.9l.6 1.9c3.2-.8 5.4-3.1 5.4-5.8C20 6.8 16.4 4 12 4z" fill="currentColor"/><path d="M12 13l3.5 3.5L12 20l-3.5-3.5z" fill="currentColor"/></svg>`,
      armor: `<svg viewBox="0 0 24 24" class="pd-svg-silhouette" aria-hidden="true"><path d="M8 4l-5 3 2 4 2-1v9h10v-9l2 1 2-4-5-3-2 2a3 3 0 0 1-4 0L8 4z" fill="currentColor"/></svg>`,
      boots: `<svg viewBox="0 0 24 24" class="pd-svg-silhouette" aria-hidden="true"><path d="M6 5h5v7l3 1.5V16H5v-2.5L6 12V5zm7 2h5v7l3 1.5V18h-9v-2.5L13 14V7z" fill="currentColor"/></svg>`,
      ring: `<svg viewBox="0 0 24 24" class="pd-svg-silhouette" aria-hidden="true"><path d="M12 3l3 2.5L13.5 8h-3L9 5.5 12 3zm0 5.5A5.5 5.5 0 1 0 17.5 14 5.5 5.5 0 0 0 12 8.5zm0 2.5a3 3 0 1 1-3 3 3 3 0 0 1 3-3z" fill="currentColor"/></svg>`,
      sword: `<svg viewBox="0 0 24 24" class="pd-svg-silhouette" aria-hidden="true"><path d="M19 3l-2 6-7 7 2 2-1.5 1.5-2-2-2.5 2.5-1.5-1.5 2.5-2.5-2-2L6.5 12.5l2 2 7-7L19 3z" fill="currentColor"/></svg>`,
      shield: `<svg viewBox="0 0 24 24" class="pd-svg-silhouette" aria-hidden="true"><path d="M12 3L5 6v5.5c0 4.5 3 8.2 7 9.5 4-1.3 7-5 7-9.5V6l-7-3z" fill="currentColor"/></svg>`,
      bow: `<svg viewBox="0 0 24 24" class="pd-svg-silhouette" aria-hidden="true"><path d="M16.5 3.5c-2.5 2-4 5-4 8.5s1.5 6.5 4 8.5l-1.5 1.5c-3-2.5-4.8-6-4.8-10s1.8-7.5 4.8-10l1.5 1.5zM16 5v14h-1.2V5H16zM4 11h13v2H4v-2z" fill="currentColor"/></svg>`,
      quiver: `<svg viewBox="0 0 24 24" class="pd-svg-silhouette" aria-hidden="true"><path d="M9 4l2 2-1 2 4 11H8L7 8l2-4zm4-1l2 2-1 3 1 1-1.5 1L12 6l1-3zm3 2l2 2-1.5 3L15 9l1-4z" fill="currentColor"/></svg>`,
      staff: `<svg viewBox="0 0 24 24" class="pd-svg-silhouette" aria-hidden="true"><path d="M16.5 3a3.5 3.5 0 0 0-2.6 5.8L4.5 18.2l1.4 1.4 9.4-9.4A3.5 3.5 0 1 0 16.5 3z" fill="currentColor"/></svg>`,
      tome: `<svg viewBox="0 0 24 24" class="pd-svg-silhouette" aria-hidden="true"><path d="M6 4h11a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zm1 3v10h9V7H7zm2 2h5v2H9V9zm0 4h5v1.5H9V13z" fill="currentColor"/></svg>`,
    };
    const layout = [
      { slot: null },
      { slot: "helmet", label: "Head", sil: "helmet" },
      { slot: "necklace", label: "Necklace", sil: "necklace" },
      { slot: "weapon", label: "Weapon", sil: weaponType },
      { slot: "armor", label: "Armor", sil: "armor" },
      { slot: "subweapon", label: "Sub", sil: subType },
      { slot: "ring", label: "Ring", sil: "ring" },
      { slot: "boots", label: "Boots", sil: "boots" },
      { slot: null },
    ];
    for (const cell of layout) {
      if (!cell.slot) {
        const spacer = document.createElement("div");
        spacer.className = "paperdoll-spacer";
        paperdollEl.appendChild(spacer);
        continue;
      }
      const item = p.equipment?.[cell.slot] || null;
      const box = document.createElement("button");
      box.type = "button";
      box.className = `paperdoll-slot slot-${cell.slot}`;
      if (item) {
        const rInfo = getRarityInfo(item);
        box.style.borderColor = rInfo.color;
        box.innerHTML = `<img src="${item.icon}" class="pixel-icon" alt="${item.name}" /><span class="pd-label" style="color:${rInfo.color}">${cell.label}</span>`;
        box.title = `[${rInfo.label}] ${item.name} — ${item.desc}`;
        box.addEventListener("click", () => {
          if (uiHooks.openEquippedActionDialog) uiHooks.openEquippedActionDialog(cell.slot);
        });
      } else {
        box.innerHTML = `${silhouetteSvgs[cell.sil] || ""}<span class="pd-empty">${cell.label}</span>`;
        box.title = `${cell.label} (Empty)`;
      }
      paperdollEl.appendChild(box);
    }
  }

  const setData = getActiveSetBonuses(p);
  const activeSets = setData.activeLabels;
  if (activeSets.length > 0) {
    const setSummary = document.createElement("div");
    setSummary.className = "equip-set-bonuses";
    for (const st of activeSets) {
      const tag = document.createElement("div");
      tag.className = "equip-set-tag";
      tag.style.borderColor = st.color;
      tag.innerHTML = `<strong style="color:${st.color}">${st.name} (${st.count})</strong><span>${st.label}</span>`;
      setSummary.appendChild(tag);
    }
    eqEl.appendChild(setSummary);
  }

  const hpCount = p.inventory.find((i) => i.id === "health_potion")?.qty || 0;
  const mpCount = p.inventory.find((i) => i.id === "mana_potion")?.qty || 0;
  document.getElementById("quick-hp-count").textContent = hpCount;
  document.getElementById("quick-mp-count").textContent = mpCount;

  const maxInv = getMaxInventory(p);
  const totalItems = p.inventory.reduce((sum, it) => sum + (it?.qty || 1), 0);
  const invTotalEl = document.getElementById("inv-total");
  if (invTotalEl) invTotalEl.textContent = totalItems;
  document.getElementById("inv-count").textContent = p.inventory.length;
  const invMaxEl = document.getElementById("inv-max");
  if (invMaxEl) invMaxEl.textContent = maxInv;
  const mobBagCountEl = document.getElementById("mobile-bag-count");
  if (mobBagCountEl) mobBagCountEl.textContent = totalItems;

  ensureInvToolbarWired();
  let upgradeCount = 0;
  for (let i = 0; i < p.inventory.length; i++) {
    if (p.inventory[i] && isBetterEquipmentItem(p.inventory[i], p)) upgradeCount += 1;
  }

  const pageSize = 15;
  const totalPages = Math.max(1, Math.ceil(maxInv / pageSize));
  if (invPage >= totalPages) invPage = totalPages - 1;
  const startIdx = invPage * pageSize;
  const endIdx = Math.min(maxInv, startIdx + pageSize);

  const pagerEl = document.getElementById("inv-pager");
  const prevBtn = document.getElementById("inv-prev-page");
  const nextBtn = document.getElementById("inv-next-page");
  const pageLabel = document.getElementById("inv-page-label");
  if (pagerEl) pagerEl.hidden = totalPages <= 1;
  if (prevBtn) prevBtn.disabled = invPage <= 0;
  if (nextBtn) nextBtn.disabled = invPage >= totalPages - 1;
  if (pageLabel) pageLabel.textContent = `${invPage + 1} / ${totalPages}`;

  const toggleBtn = document.getElementById("inv-batch-toggle");
  const autoEquipBtn = document.getElementById("inv-auto-equip");
  const delBtn = document.getElementById("inv-batch-delete");
  const cancelBtn = document.getElementById("inv-batch-cancel");
  if (toggleBtn) toggleBtn.hidden = batchSelectMode || p.inventory.length === 0;
  if (autoEquipBtn) autoEquipBtn.hidden = batchSelectMode || upgradeCount === 0;
  if (delBtn) {
    delBtn.hidden = !batchSelectMode;
    delBtn.disabled = batchSelected.size === 0;
    delBtn.textContent = `Delete (${batchSelected.size})`;
  }
  if (cancelBtn) cancelBtn.hidden = !batchSelectMode;

  const invGrid = document.getElementById("inventory-grid");
  invGrid.innerHTML = "";
  for (let offset = 0; offset < pageSize; offset++) {
    const i = startIdx + offset;
    const btn = document.createElement("button");
    btn.type = "button";
    if (i >= maxInv) {
      btn.className = "inv-slot locked";
      btn.disabled = true;
      btn.title = "Locked Slot";
      btn.innerHTML = `<svg viewBox="0 0 24 24" class="inv-lock-icon" aria-hidden="true"><path d="M7 10V7a5 5 0 0 1 10 0v3h1a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2h1zm2 0h6V7a3 3 0 0 0-6 0v3z" fill="currentColor"/></svg>`;
      invGrid.appendChild(btn);
      continue;
    }
    const item = p.inventory[i];
    const isUpgrade = item ? isBetterEquipmentItem(item, p) : false;
    const isSelected = batchSelectMode && batchSelected.has(i);
    btn.className = `inv-slot ${item ? "" : "empty"}${isUpgrade ? " upgrade-ready" : ""}${isSelected ? " batch-selected" : ""}`;
    if (item) {
      const rInfo = getRarityInfo(item);
      if (!isUpgrade && !isSelected) btn.style.borderColor = rInfo.color;
      btn.style.background = rInfo.bg;
      btn.title = batchSelectMode
        ? `Select ${item.name} for batch delete`
        : `[${rInfo.label}] ${item.name} — ${item.desc}${isUpgrade ? " [BETTER GEAR AVAILABLE!]" : ""}`;
      btn.innerHTML = `<span class="inv-rarity-dot" style="background:${rInfo.color}"></span>${isUpgrade ? `<span class="inv-upgrade-badge" title="Better than equipped">▲</span>` : ""}${isSelected ? `<span class="inv-batch-check">✓</span>` : ""}<img src="${item.icon}" alt="${item.name}" />${item.qty > 1 ? `<span class="inv-qty">${item.qty}</span>` : ""}`;
      btn.addEventListener("click", () => {
        if (batchSelectMode) {
          if (batchSelected.has(i)) batchSelected.delete(i);
          else batchSelected.add(i);
          updateUI();
        } else if (uiHooks.openItemActionDialog) {
          uiHooks.openItemActionDialog(i);
        }
      });
    } else {
      btn.disabled = true;
    }
    invGrid.appendChild(btn);
  }

  const invUpgradePill = document.getElementById("inv-upgrade-pill");
  if (invUpgradePill) {
    invUpgradePill.hidden = upgradeCount === 0;
    invUpgradePill.textContent = upgradeCount > 1 ? `▲ ${upgradeCount} Upgrades` : "▲ Better Gear";
  }
  const mobBagBtn = document.getElementById("btn-mobile-bag");
  const mobBagUpgrade = document.getElementById("mobile-bag-upgrade");
  if (mobBagBtn) mobBagBtn.classList.toggle("has-upgrade", upgradeCount > 0);
  if (mobBagUpgrade) {
    mobBagUpgrade.hidden = upgradeCount === 0;
    mobBagUpgrade.textContent = upgradeCount > 1 ? `▲ ${upgradeCount}` : "▲ Gear";
  }

  renderShortcuts();
}

export function updateRoomAndBossHUD() {
  const s = runtime.state;
  if (!s) return;

  const sfHud = document.getElementById("pvp-sf-hud");
  if (s.isPvp) {
    document.body.classList.add("pvp-active");
    const opp = s.pvpOpponent;
    const p = s.player;
    const stats = getPlayerStats(p);
    const mySc = s.pvpScores?.[s.pvpMySlot] || 0;
    const oppSc = s.pvpScores?.[s.pvpMySlot === 0 ? 1 : 0] || 0;

    const badge = document.getElementById("room-enemy-badge");
    if (badge) badge.hidden = true;
    const bossBar = document.getElementById("boss-hud-bar");
    if (bossBar) bossBar.hidden = true;
    const mMenuBtn = document.getElementById("mhud-btn-menu");
    if (mMenuBtn && mMenuBtn.textContent !== "Lobby") mMenuBtn.textContent = "Lobby";
    const dMenuBtn = document.getElementById("btn-menu");
    if (dMenuBtn && dMenuBtn.textContent !== "Lobby") dMenuBtn.textContent = "Lobby";

    if (sfHud) {
      sfHud.hidden = false;
      const myCls = HERO_CLASSES[p.heroClass === "paladin" ? "gilded" : p.heroClass] || HERO_CLASSES.gilded;
      const oppCls = HERO_CLASSES[opp?.heroClass === "paladin" ? "gilded" : opp?.heroClass] || HERO_CLASSES.gilded;

      const mySideData = {
        isLocal: true,
        name: p.name || myCls.name,
        clsName: myCls.name,
        hp: Math.max(0, Math.ceil(p.hp)),
        maxHp: Math.max(1, stats.maxHp),
        wins: mySc,
        spellObjs: getActiveSpells(p),
      };
      const oppIds = Array.isArray(s.pvpOppInfo?.loadout) && s.pvpOppInfo.loadout.length >= 4
        ? s.pvpOppInfo.loadout
        : (CLASS_DEFAULT_LOADOUTS[oppCls.id] || DEFAULT_LOADOUT);
      const oppSideData = {
        isLocal: false,
        name: opp?.name || oppCls.name,
        clsName: oppCls.name,
        hp: Math.max(0, Math.ceil(opp?.hp ?? 0)),
        maxHp: Math.max(1, opp?.maxHp || 1000),
        wins: oppSc,
        spellObjs: oppIds.map((id) => SPELLS.find((sp) => sp.id === id)).filter(Boolean),
      };

      // Match HUD sides to arena spawn positions: Slot 0 = Left (p1), Slot 1 = Right (p2)
      const leftData = s.pvpMySlot === 1 ? oppSideData : mySideData;
      const rightData = s.pvpMySlot === 1 ? mySideData : oppSideData;

      const applyHudSide = (prefix, sideData) => {
        const nameEl = document.getElementById(`pvp-hud-${prefix}-name`);
        const clsEl = document.getElementById(`pvp-hud-${prefix}-class`);
        const fillEl = document.getElementById(`pvp-hud-${prefix}-hp-fill`);
        const textEl = document.getElementById(`pvp-hud-${prefix}-hp-text`);
        const winsEl = document.getElementById(`pvp-hud-${prefix}-wins`);
        const skillsEl = document.getElementById(`pvp-hud-${prefix}-skills`);

        if (nameEl) nameEl.textContent = sideData.name;
        if (clsEl) clsEl.textContent = sideData.clsName;
        const pct = Math.max(0, Math.min(100, (sideData.hp / sideData.maxHp) * 100));
        if (fillEl) {
          fillEl.style.width = `${pct}%`;
          fillEl.classList.toggle("danger", pct <= 25);
        }
        if (textEl) textEl.textContent = `${sideData.hp}`;
        if (winsEl) {
          const pips = winsEl.querySelectorAll(".pvp-win-pip");
          pips.forEach((pip, idx) => pip.classList.toggle("won", idx < sideData.wins));
          const cnt = winsEl.querySelector(".pvp-win-count");
          if (cnt) cnt.textContent = `${sideData.wins}W`;
        }
        const sigKey = `${prefix}Sig`;
        const sig = `${sideData.isLocal ? "L" : "R"}:${sideData.spellObjs.map((sp) => sp.id).join(",")}`;
        if (skillsEl && sfHud.dataset[sigKey] !== sig) {
          sfHud.dataset[sigKey] = sig;
          skillsEl.innerHTML = sideData.spellObjs
            .map(
              (sp) =>
                `<div class="pvp-sf-skill${sp.isUltimate ? " ult" : ""}" data-spell-id="${sp.id}" title="${sp.name}"><img src="${sp.icon}" alt="${sp.name}" />${sideData.isLocal ? `<span class="pvp-sf-skill-cd" hidden></span>` : ""}</div>`
            )
            .join("");
        }
        if (skillsEl && sideData.isLocal) {
          for (const el of skillsEl.querySelectorAll(".pvp-sf-skill")) {
            const cd = s.spellCooldowns?.[el.dataset.spellId] || 0;
            const cdBadge = el.querySelector(".pvp-sf-skill-cd");
            el.classList.toggle("on-cd", cd > 0);
            if (cdBadge) {
              cdBadge.hidden = cd <= 0;
              if (cd > 0) cdBadge.textContent = String(Math.ceil(cd));
            }
          }
        }
      };

      applyHudSide("p1", leftData);
      applyHudSide("p2", rightData);

      const roundEl = document.getElementById("pvp-hud-round");
      const timerEl = document.getElementById("pvp-hud-timer");
      const remSec = Math.max(0, Math.ceil(s.pvpRoundTimer ?? 99));
      if (roundEl) roundEl.textContent = `RND ${s.pvpRound || 1}`;
      if (timerEl) {
        timerEl.textContent = String(remSec).padStart(2, "0");
        timerEl.classList.toggle("low", remSec <= 15);
      }
    }
    bgm.play("boss");
    return;
  }

  document.body.classList.remove("pvp-active");
  if (sfHud) sfHud.hidden = true;
  const badgeRestore = document.getElementById("room-enemy-badge");
  if (badgeRestore) badgeRestore.hidden = false;
  const mMenuBtn = document.getElementById("mhud-btn-menu");
  if (mMenuBtn && mMenuBtn.textContent !== "Menu") mMenuBtn.textContent = "Menu";
  const dMenuBtn = document.getElementById("btn-menu");
  if (dMenuBtn && dMenuBtn.textContent !== "Menu") dMenuBtn.textContent = "Menu";

  const nonBossLeft = s.level.enemies.filter((e) => !e.isBoss && !e.isClone).length;
  const boss = s.level.enemies.find((e) => e.isBoss);

  const badge = document.getElementById("room-enemy-badge");
  if (badge) {
    if (s.level.isBossFloor) {
      if (boss && s.bossFightStarted) {
        badge.textContent = "BOSS FIGHT!";
        badge.className = "room-enemy-badge has-enemies";
      } else if (nonBossLeft > 0) {
        badge.textContent = `Boss Floor · Enemies Left: ${nonBossLeft}`;
        badge.className = "room-enemy-badge has-enemies";
      } else if (!s.hasBossKey) {
        badge.textContent = "Boss Floor · Pick Up Boss Key!";
        badge.className = "room-enemy-badge has-enemies";
      } else {
        badge.textContent = "Boss Floor · Enter Boss Room!";
        badge.className = "room-enemy-badge clear";
      }
    } else if (nonBossLeft > 0) {
      badge.textContent = `Floor Enemies Left: ${nonBossLeft}`;
      badge.className = "room-enemy-badge has-enemies";
    } else {
      badge.textContent = "Floor Clear!";
      badge.className = "room-enemy-badge clear";
    }
  }

  const bossBar = document.getElementById("boss-hud-bar");
  if (bossBar) {
    if (boss && s.bossFightStarted) {
      bossBar.hidden = false;
      document.getElementById("boss-hud-name").textContent = boss.enraged ? `${boss.name} (PHASE 2)` : boss.name;
      document.getElementById("boss-hud-hp-text").textContent = `${Math.max(0, Math.ceil(boss.hp))} / ${boss.maxHp}`;
      document.getElementById("boss-hud-fill").style.width = `${Math.max(0, (boss.hp / boss.maxHp) * 100)}%`;
    } else {
      bossBar.hidden = true;
    }
  }

  const menuOpen = !document.getElementById("main-menu").hidden || document.getElementById("title-dialog").open;
  if (menuOpen) bgm.play("town");
  else if (boss && s.bossFightStarted) bgm.play("boss");
  else if (nonBossLeft > 0) bgm.play("battle");
  else bgm.play("explore");
}

export const VOLUME_CYCLE = ["off", "low", "med", "high"];
export const VOLUME_LABELS = { off: "Off", low: "Low", med: "Med", high: "High" };

export function updatePerfHUD() {
  const hud = document.getElementById("perf-hud");
  if (!hud) return;
  const show = runtime.meta?.settings?.showPerf !== false;
  hud.hidden = !show;
  if (!show) return;

  const fpsEl = document.getElementById("perf-fps");
  const pingEl = document.getElementById("perf-ping");
  if (fpsEl) {
    const fps = runtime.perfFps ?? 60;
    fpsEl.textContent = `${fps} FPS`;
    fpsEl.className = fps >= 50 ? "perf-good" : fps >= 30 ? "perf-warn" : "perf-bad";
  }
  if (pingEl) {
    if (typeof runtime.netPingMs === "number") {
      const ms = Math.round(runtime.netPingMs);
      pingEl.textContent = `${ms} ms`;
      pingEl.className = ms <= 60 ? "perf-good" : ms <= 140 ? "perf-warn" : "perf-bad";
    } else if (window.location.protocol === "capacitor:" || window.location.protocol === "file:") {
      pingEl.textContent = navigator.onLine ? "Local" : "Offline";
      pingEl.className = navigator.onLine ? "perf-good" : "perf-warn";
    } else if (!navigator.onLine) {
      pingEl.textContent = "Offline";
      pingEl.className = "perf-warn";
    } else if (typeof runtime.httpPingMs === "number") {
      const ms = Math.round(runtime.httpPingMs);
      pingEl.textContent = `${ms} ms`;
      pingEl.className = ms <= 60 ? "perf-good" : ms <= 140 ? "perf-warn" : "perf-bad";
    } else {
      pingEl.textContent = "-- ms";
      pingEl.className = "";
    }
  }
}

const BTN_SIZE_LABELS = { small: "Small", medium: "Medium", big: "Big" };
const FLOAT_TEXT_LABELS = { all: "All", damage: "Damage Only", off: "Off" };

export function syncSettingsUI() {
  const m = runtime.meta;
  if (!m.settings) m.settings = { sfxLevel: "high", musicLevel: "low", screenShake: true, showPerf: true, mobileButtonSize: "small", floatingText: "all" };
  if (!m.settings.sfxLevel) m.settings.sfxLevel = m.settings.sfx === false ? "off" : "high";
  if (!m.settings.musicLevel) m.settings.musicLevel = "low";
  if (!BTN_SIZE_LABELS[m.settings.mobileButtonSize]) m.settings.mobileButtonSize = "small";
  if (!FLOAT_TEXT_LABELS[m.settings.floatingText]) m.settings.floatingText = "all";

  sfx.setLevel(m.settings.sfxLevel);
  bgm.setLevel(m.settings.musicLevel);
  document.body.dataset.btnSize = m.settings.mobileButtonSize;

  const muteBtn = document.getElementById("btn-mute");
  if (muteBtn) {
    muteBtn.setAttribute("aria-pressed", String(sfx.muted));
    muteBtn.textContent = sfx.muted ? "SFX: Off" : "SFX: On";
  }
  const musicSettingBtn = document.getElementById("setting-music-btn");
  if (musicSettingBtn) musicSettingBtn.textContent = VOLUME_LABELS[m.settings.musicLevel] || "Low";
  const sfxSettingBtn = document.getElementById("setting-sfx-btn");
  if (sfxSettingBtn) sfxSettingBtn.textContent = VOLUME_LABELS[m.settings.sfxLevel] || "High";
  const shakeSettingBtn = document.getElementById("setting-shake-btn");
  if (shakeSettingBtn) shakeSettingBtn.textContent = m.settings.screenShake !== false ? "On" : "Off";
  const perfSettingBtn = document.getElementById("setting-perf-btn");
  if (perfSettingBtn) perfSettingBtn.textContent = m.settings.showPerf !== false ? "On" : "Off";
  const btnSizeBtn = document.getElementById("setting-btn-size-btn");
  if (btnSizeBtn) btnSizeBtn.textContent = BTN_SIZE_LABELS[m.settings.mobileButtonSize] || "Small";
  const floatBtn = document.getElementById("setting-float-btn");
  if (floatBtn) floatBtn.textContent = FLOAT_TEXT_LABELS[m.settings.floatingText] || "All";
  updatePerfHUD();
}

export function showMainMenu() {
  document.body.classList.remove("pvp-active");
  bgm.play("town");
  const menu = document.getElementById("main-menu");
  const resumeBtn = document.getElementById("menu-btn-resume");
  const playBtn = document.getElementById("menu-btn-play");
  const saved = loadSavedRun();
  const hasRealProgress = saved && (saved.floor > 1 || saved.kills > 0 || (saved.elapsed || 0) > 1);
  if (hasRealProgress) {
    resumeBtn.hidden = false;
    resumeBtn.disabled = false;
    resumeBtn.textContent = `Resume Quest · Fl. ${saved.floor}`;
    if (playBtn) {
      playBtn.classList.remove("btn-primary");
      playBtn.classList.add("btn-secondary", "new-quest-secondary");
    }
  } else {
    resumeBtn.hidden = true;
    resumeBtn.disabled = true;
    if (playBtn) {
      playBtn.classList.add("btn-primary");
      playBtn.classList.remove("btn-secondary", "new-quest-secondary");
    }
  }
  const checkUpdBtn = document.getElementById("menu-btn-check-update");
  if (checkUpdBtn) {
    const isNativeApk = Boolean(window.Capacitor || window.AndroidApp);
    const isMobile = isNativeApk || window.innerWidth <= 960 || window.matchMedia?.("(pointer: coarse)")?.matches;
    const isOnline = navigator.onLine && (!window.AndroidApp?.isOnline || window.AndroidApp.isOnline());
    checkUpdBtn.hidden = !(isMobile && isOnline);
    if (!checkUpdBtn.hidden && typeof window.__checkUpdateHighlight === "function") {
      window.__checkUpdateHighlight();
    }
  }
  menu.hidden = false;
}

export function hideMainMenu() {
  document.getElementById("main-menu").hidden = true;
  document.body.classList.toggle("pvp-active", Boolean(runtime.state?.isPvp));
  runtime.lastFrameTime = performance.now();
}

// Wire hooks
combatHooks.updateUI = updateUI;
combatHooks.buildSpellButtons = buildSpellButtons;
worldHooks.updateUI = updateUI;
worldHooks.buildSpellButtons = buildSpellButtons;
worldHooks.updateRoomAndBossHUD = updateRoomAndBossHUD;
renderHooks.updateCooldownUI = updateCooldownUI;
renderHooks.updateUI = updateUI;
renderHooks.updatePerfHUD = updatePerfHUD;
pvpHooks.buildSpellButtons = buildSpellButtons;
pvpHooks.updateUI = updateUI;
pvpHooks.updateRoomAndBossHUD = updateRoomAndBossHUD;
pvpHooks.hideMainMenu = hideMainMenu;
pvpHooks.showMainMenu = showMainMenu;
