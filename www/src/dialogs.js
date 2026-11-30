import { sfx } from "./audio.js";
import { drawSheetFrame } from "./assets.js";
import { combatHooks, grantXP, healPlayer, unlockCodex, upgradeSkillById } from "./combat.js";
import {
  CLASS_DEFAULT_LOADOUTS,
  DEFAULT_LOADOUT,
  ENEMIES,
  GAME_VERSION,
  HERO_CLASSES,
  HERO_PATCH_NOTES,
  ITEMS,
  LORE_CODEX,
  META_UPGRADES,
  NPC_ENCOUNTERS,
  PATCH_NOTES,
  RARITIES,
  SHRINE_ENCOUNTERS,
  SOUL_FORGE_UPGRADES,
  SPELLS,
  getItemPrice,
} from "./data.js";
import { TILE } from "./dungeon.js";
import {
  addFloat,
  addItemToInventory,
  addLog,
  dropInventoryItem,
  getActiveSetBonuses,
  getActiveSpells,
  getItemRarityEffect,
  getMaxInventory,
  getPlayerStats,
  getRarityInfo,
  getRequiredClassForItem,
  giveOrDropItem,
  grantRandomRelic,
  isBetterEquipmentItem,
  isItemAllowedForClass,
  isTouchOnlyDevice,
  isWeaponSubPairValid,
  keys,
  loadSavedRun,
  pruneEmptyShortcuts,
  runtime,
  saveMeta,
  saveRun,
  spawnBurst,
  spawnGroundItem,
  spawnRing,
  storyPortraitCtx,
  touchMove,
} from "./state.js";
import { buildSpellButtons, uiHooks, updateCooldownUI, updateUI } from "./ui.js";
import { descendFloor, worldHooks } from "./world.js";

function escapeHtml(val) {
  return String(val ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function spaceHint() {
  return isTouchOnlyDevice() ? "" : " [Space]";
}

export function useInventoryItem(index) {
  const s = runtime.state;
  if (!s || s.runEnded || s.dyingTimer > 0) return;
  const inv = s.player.inventory;
  const item = inv[index];
  if (!item) return;

  const p = s.player;
  const stats = getPlayerStats();

  if (item.type === "consumable") {
    if (item.healHp) {
      const gained = healPlayer(item.healHp);
      sfx.heal();
      addFloat(p.x, p.y, `+${gained} HP`, "#4ade80");
      spawnBurst(p.x, p.y, "#4ade80", 10);
      addLog(`Used ${item.name} (+${gained} HP).`, "heal");
    }
    if (item.healMp) {
      p.mp = Math.min(stats.maxMp, p.mp + item.healMp);
      sfx.spell();
      addFloat(p.x, p.y, `+${item.healMp} MP`, "#60a5fa");
      spawnBurst(p.x, p.y, "#60a5fa", 10);
      addLog(`Used ${item.name} (+${item.healMp} MP).`, "heal");
    }
    if (item.buffAtk) {
      p.baseAtk += item.buffAtk;
      sfx.levelUp();
      addFloat(p.x, p.y, `+${item.buffAtk} ATK`, "#fde047");
      spawnBurst(p.x, p.y, "#fde047", 14);
      addLog(`Read ${item.name}: permanently gained +${item.buffAtk} ATK!`, "loot");
    }
    if (item.buffHpRegen) {
      p.bonusHpRegen = (p.bonusHpRegen || 0) + item.buffHpRegen;
      sfx.levelUp();
      addFloat(p.x, p.y, `+${item.buffHpRegen} HP REGEN`, "#22c55e");
      spawnBurst(p.x, p.y, "#22c55e", 14);
      addLog(`Read ${item.name}: permanently gained +${item.buffHpRegen} HP Regen / tick!`, "loot");
    }
    if (item.buffMpRegen) {
      p.bonusMpRegen = (p.bonusMpRegen || 0) + item.buffMpRegen;
      sfx.levelUp();
      addFloat(p.x, p.y, `+${item.buffMpRegen} MP REGEN`, "#38bdf8");
      spawnBurst(p.x, p.y, "#38bdf8", 14);
      addLog(`Read ${item.name}: permanently gained +${item.buffMpRegen} MP Regen / tick!`, "loot");
    }
    if (item.buffSpeed) {
      p.bonusSpeed = Number(((p.bonusSpeed || 0) + item.buffSpeed).toFixed(2));
      sfx.levelUp();
      addFloat(p.x, p.y, `+${item.buffSpeed} SPEED`, "#2dd4bf");
      spawnBurst(p.x, p.y, "#2dd4bf", 14);
      addLog(`Read ${item.name}: permanently gained +${item.buffSpeed} Move Speed!`, "loot");
    }
    if (item.buffCrit) {
      p.baseCrit = (p.baseCrit || 0) + item.buffCrit;
      sfx.levelUp();
      addFloat(p.x, p.y, `+${item.buffCrit}% CRIT`, "#f43f5e");
      spawnBurst(p.x, p.y, "#f43f5e", 14);
      addLog(`Read ${item.name}: permanently gained +${item.buffCrit}% CRIT!`, "loot");
    }
    if (item.grantGold) {
      p.gold += item.grantGold;
      sfx.loot();
      addFloat(p.x, p.y, `+${item.grantGold} GOLD`, "#fde047");
      spawnBurst(p.x, p.y, "#fde047", 12);
      addLog(`Used ${item.name}: gained +${item.grantGold} Gold!`, "loot");
    }
    item.qty -= 1;
    if (item.qty <= 0) inv.splice(index, 1);
    pruneEmptyShortcuts(p);
    runtime.uiDirty = true;
    saveRun();
    if (uiHooks.updateUI) uiHooks.updateUI();
  } else if (item.slot) {
    if (!isItemAllowedForClass(item, p.heroClass)) {
      const reqCls = HERO_CLASSES[getRequiredClassForItem(item)]?.name || "another class";
      sfx.hit();
      addFloat(p.x, p.y - 0.35, "Class Not Match!", "#f87171");
      addLog(`Cannot equip ${item.name}: Class Not Match (Requires ${reqCls}).`, "info");
      return;
    }
    const prev = p.equipment[item.slot];
    p.equipment[item.slot] = item;
    inv.splice(index, 1);
    if (prev) inv.push(prev);

    let unpaired = null;
    if (item.slot === "weapon" && p.equipment.subweapon && !isWeaponSubPairValid(item, p.equipment.subweapon)) {
      unpaired = p.equipment.subweapon;
      p.equipment.subweapon = null;
    } else if (item.slot === "subweapon" && p.equipment.weapon && !isWeaponSubPairValid(p.equipment.weapon, item)) {
      unpaired = p.equipment.weapon;
      p.equipment.weapon = null;
    }

    sfx.loot();
    addLog(`Equipped ${item.name}.`, "loot");
    if (unpaired) {
      if (addItemToInventory(unpaired, 1, { silentFull: true })) {
        addLog(`Returned ${unpaired.name} to your satchel (does not pair with ${item.name}).`, "info");
      } else {
        spawnGroundItem(unpaired, p.x, p.y, { requireLeave: true });
        addLog(`Satchel full! ${unpaired.name} placed on ground.`, "info");
      }
    }
    runtime.uiDirty = true;
    saveRun();
  }
}

export function quickPotion(id) {
  if (!runtime.state) return;
  const inv = runtime.state.player.inventory;
  const hpIds = ["small_health_potion", "medium_health_potion", "health_potion"];
  const mpIds = ["small_mana_potion", "medium_mana_potion", "mana_potion"];
  const candidates = id.includes("health") ? hpIds : id.includes("mana") ? mpIds : [id];
  let idx = inv.findIndex((i) => i.id === id);
  if (idx < 0) idx = inv.findIndex((i) => candidates.includes(i.id));
  if (idx >= 0) useInventoryItem(idx);
  else addLog("None left in your satchel!", "info");
}

export function useShortcut(slotIdx) {
  const s = runtime.state;
  if (!s || s.runEnded || s.dyingTimer > 0) return;
  const itemId = s.player.shortcuts?.[slotIdx];
  if (!itemId) {
    addLog(`Shortcut ${slotIdx + 1} is empty. Open Bag and drag or tap an item to assign it.`, "info");
    return;
  }
  const idx = s.player.inventory.findIndex((i) => i.id === itemId && (i.qty || 1) > 0);
  if (idx >= 0) {
    useInventoryItem(idx);
  } else {
    pruneEmptyShortcuts(s.player);
    runtime.uiDirty = true;
    if (uiHooks.updateUI) uiHooks.updateUI();
    addLog("None left in your satchel!", "info");
  }
}

export function openItemActionDialog(index) {
  const s = runtime.state;
  if (!s || s.runEnded) return;
  const p = s.player;
  const item = p.inventory[index];
  if (!item) return;

  const dlg = document.getElementById("item-action-dialog");
  const rInfo = getRarityInfo(item);
  document.getElementById("item-action-icon").src = item.icon;
  const titleEl = document.getElementById("item-action-title");
  titleEl.textContent = item.qty > 1 ? `${item.name} (x${item.qty})` : item.name;
  titleEl.style.color = rInfo.color;
  const rEff = getItemRarityEffect(item, p.heroClass);
  const effTag = rEff ? `<div class="cmp-set-note" style="margin-top:4px;color:#38bdf8">✦ Rarity Bonus: ${escapeHtml(rEff.label)}</div>` : "";
  document.getElementById("item-action-desc").innerHTML = `<span class="rarity-badge" style="color:${rInfo.color};border-color:${rInfo.color};background:${rInfo.bg}">${rInfo.label}</span> ${item.desc}${effTag}`;

  const compareEl = document.getElementById("item-action-compare");
  if (compareEl) {
    if (item.slot) {
      const p = s.player;
      const equipped = p.equipment?.[item.slot] || null;
      const eqRarity = equipped ? getRarityInfo(equipped) : null;
      const slotLabel = item.slot === "subweapon" ? "Sub-Weapon" : item.slot;

      const nextEquipment = { ...p.equipment, [item.slot]: item };
      const curStats = getPlayerStats(p);
      const nextPlayer = { ...p, equipment: nextEquipment };
      const nextStats = getPlayerStats(nextPlayer);
      const curSets = getActiveSetBonuses(p).totals;
      const nextSets = getActiveSetBonuses(nextPlayer).totals;

      const statDefs = [
        { key: "atk", label: "ATK", suffix: "", netKey: "atk" },
        { key: "def", label: "DEF", suffix: "", netKey: "def" },
        { key: "crit", label: "CRIT", suffix: "%", netKey: "crit" },
        { key: "maxHp", label: "Max HP", suffix: "", netKey: "maxHp" },
        { key: "maxMp", label: "Max MP", suffix: "", netKey: "maxMp" },
      ];

      const baseEq = equipped?.id ? ITEMS[equipped.id] : null;
      const baseNew = item?.id ? ITEMS[item.id] : null;

      let rowsHtml = "";
      for (const sd of statDefs) {
        const oldItemVal = equipped?.[sd.key] || 0;
        const oldBaseVal = equipped?.upgradeLv > 0 && baseEq ? (baseEq[sd.key] || 0) : null;
        const newItemVal = item?.[sd.key] || 0;
        const newBaseVal = item?.upgradeLv > 0 && baseNew ? (baseNew[sd.key] || 0) : null;
        const itemDiff = newItemVal - oldItemVal;
        if (oldItemVal === 0 && newItemVal === 0) continue;
        const cls = itemDiff > 0 ? "up" : itemDiff < 0 ? "down" : "same";
        const deltaText = itemDiff > 0 ? `▲ +${itemDiff}${sd.suffix}` : itemDiff < 0 ? `▼ ${itemDiff}${sd.suffix}` : `— 0${sd.suffix}`;
        const leftText = oldBaseVal !== null
          ? `<span class="cmp-base-note">Base ${oldBaseVal}${sd.suffix}</span> · <strong>Forged ${oldItemVal}${sd.suffix}</strong>`
          : `${oldItemVal}${sd.suffix}`;
        const rightText = newBaseVal !== null
          ? `<span class="cmp-base-note">Base ${newBaseVal}${sd.suffix}</span> · <strong>Forged ${newItemVal}${sd.suffix}</strong>`
          : `${newItemVal}${sd.suffix}`;
        rowsHtml += `
          <div class="cmp-row">
            <span class="cmp-stat-name">${sd.label}</span>
            <span class="cmp-vals">${leftText} → ${rightText}</span>
            <span class="cmp-delta ${cls}">${deltaText}</span>
          </div>
        `;
      }

      const setDeltaParts = [];
      for (const [k, lbl, sfxTxt] of [["atk", "ATK", ""], ["def", "DEF", ""], ["crit", "CRIT", "%"], ["maxHp", "Max HP", ""], ["maxMp", "Max MP", ""]]) {
        const d = (nextSets[k] || 0) - (curSets[k] || 0);
        if (d !== 0) {
          const c = d > 0 ? "#4ade80" : "#f87171";
          const arrow = d > 0 ? "▲ +" : "▼ ";
          setDeltaParts.push(`<span style="color:${c};font-weight:700">${arrow}${d} ${lbl}${sfxTxt}</span>`);
        }
      }

      compareEl.innerHTML = `
        <div class="item-compare-head">
          <div class="item-compare-side">
            <span class="cmp-label">Equipped (${slotLabel})</span>
            <div class="cmp-item">${equipped ? `<img src="${equipped.icon}" class="pixel-icon" alt="" /><span style="color:${eqRarity.color}">${equipped.name}</span>` : `<span style="color:var(--muted)">Empty Slot</span>`}</div>
          </div>
          <span class="item-compare-arrow">→</span>
          <div class="item-compare-side" style="border-color:${rInfo.color}">
            <span class="cmp-label">To Equip</span>
            <div class="cmp-item"><img src="${item.icon}" class="pixel-icon" alt="" /><span style="color:${rInfo.color}">${item.name}</span></div>
          </div>
        </div>
        <div class="item-compare-rows">${rowsHtml || `<div class="hint-text">Same stat values as equipped item.</div>`}</div>
        ${setDeltaParts.length > 0 ? `<div class="cmp-set-note">Set Bonus Change: ${setDeltaParts.join(" · ")}</div>` : ""}
      `;
      compareEl.hidden = false;
    } else {
      compareEl.hidden = true;
      compareEl.innerHTML = "";
    }
  }

  const classAllowed = !item.slot || isItemAllowedForClass(item, p.heroClass);
  const reqClassName = !classAllowed ? (HERO_CLASSES[getRequiredClassForItem(item)]?.name || "Other Class") : null;

  const btnsEl = document.getElementById("item-action-buttons");
  btnsEl.innerHTML = "";

  if (!classAllowed && compareEl) {
    compareEl.hidden = false;
    compareEl.innerHTML += `<div class="cmp-pair-warn">Class Not Match — Requires <strong>${escapeHtml(reqClassName)}</strong></div>`;
  }

  const primaryBtn = document.createElement("button");
  primaryBtn.type = "button";
  primaryBtn.className = "btn btn-primary";
  primaryBtn.textContent = item.type === "consumable" ? `Consume / Use${spaceHint()}` : classAllowed ? `Equip${spaceHint()}` : "Class Not Match";
  primaryBtn.disabled = !classAllowed;
  primaryBtn.addEventListener("click", () => {
    useInventoryItem(index);
    dlg.close();
  });
  btnsEl.appendChild(primaryBtn);

  const onItemActionKey = (e) => {
    if (e.key === " " && dlg.open && !primaryBtn.disabled) {
      e.preventDefault();
      primaryBtn.click();
    }
  };
  window.addEventListener("keydown", onItemActionKey);
  dlg.addEventListener("close", () => window.removeEventListener("keydown", onItemActionKey), { once: true });

  if (item.slot) {
    const dropBtn = document.createElement("button");
    dropBtn.type = "button";
    dropBtn.className = "btn btn-secondary";
    dropBtn.textContent = "Drop to Ground";
    dropBtn.addEventListener("click", () => {
      dropInventoryItem(index, 1);
      sfx.step();
      dlg.close();
    });
    btnsEl.appendChild(dropBtn);

    const deleteBtn = document.createElement("button");
    deleteBtn.type = "button";
    deleteBtn.className = "btn btn-danger";
    deleteBtn.textContent = "Delete Item";
    deleteBtn.addEventListener("click", () => {
      p.inventory.splice(index, 1);
      sfx.step();
      addLog(`Deleted ${item.name} from satchel.`, "info");
      runtime.uiDirty = true;
      saveRun();
      dlg.close();
    });
    btnsEl.appendChild(deleteBtn);

    const cancelBtn = document.createElement("button");
    cancelBtn.type = "button";
    cancelBtn.className = "btn btn-secondary btn-full";
    cancelBtn.textContent = "Cancel";
    cancelBtn.addEventListener("click", () => dlg.close());
    btnsEl.appendChild(cancelBtn);
  } else if (item.type === "consumable") {
    pruneEmptyShortcuts(p);
    const picker = document.createElement("div");
    picker.className = "item-shortcut-picker";
    picker.innerHTML = `<div class="item-shortcut-title">Quick Shortcut Slots (Tap to Assign)</div>`;
    const grid = document.createElement("div");
    grid.className = "item-shortcut-grid";

    for (let sl = 0; sl < 5; sl++) {
      const assignedId = p.shortcuts?.[sl] || null;
      const assignedTpl = assignedId ? ITEMS[assignedId] : null;
      const assignedQty = assignedId ? (p.inventory.find((i) => i.id === assignedId)?.qty || 0) : 0;
      const isSame = assignedId === item.id;

      const sBtn = document.createElement("button");
      sBtn.type = "button";
      sBtn.className = `item-shortcut-slot${isSame ? " active" : ""}`;
      sBtn.title = assignedTpl
        ? `Slot ${sl + 1}: ${assignedTpl.name} (${assignedQty}) — Click to ${isSame ? "clear" : "replace"}`
        : `Slot ${sl + 1}: Empty — Click to assign ${item.name}`;

      if (assignedTpl) {
        sBtn.innerHTML = `<span class="item-shortcut-num">${sl + 1}</span><img src="${assignedTpl.icon}" alt="${escapeHtml(assignedTpl.name)}" /><span class="item-shortcut-qty">${assignedQty}</span>`;
      } else {
        sBtn.innerHTML = `<span class="item-shortcut-empty">${sl + 1}</span>`;
      }

      sBtn.addEventListener("click", () => {
        if (!p.shortcuts) p.shortcuts = [null, null, null, null, null];
        while (p.shortcuts.length < 5) p.shortcuts.push(null);
        if (isSame) {
          p.shortcuts[sl] = null;
          addLog(`Cleared Shortcut ${sl + 1}.`, "info");
        } else {
          const prevSlot = p.shortcuts.findIndex((id, idx) => idx !== sl && id === item.id);
          if (prevSlot >= 0) p.shortcuts[prevSlot] = null;
          p.shortcuts[sl] = item.id;
          addLog(
            prevSlot >= 0
              ? `Moved ${item.name} from Shortcut ${prevSlot + 1} to Shortcut ${sl + 1}.`
              : `Assigned ${item.name} to Shortcut ${sl + 1}.`,
            "info"
          );
        }
        sfx.loot();
        runtime.uiDirty = true;
        saveRun();
        dlg.close();
      });
      grid.appendChild(sBtn);
    }
    picker.appendChild(grid);
    btnsEl.appendChild(picker);

    const qty = item.qty || 1;
    if (qty > 1) {
      const dropOneBtn = document.createElement("button");
      dropOneBtn.type = "button";
      dropOneBtn.className = "btn btn-secondary";
      dropOneBtn.textContent = "Drop 1 to Ground";
      dropOneBtn.addEventListener("click", () => { dropInventoryItem(index, 1); sfx.step(); dlg.close(); });
      btnsEl.appendChild(dropOneBtn);

      const delAllBtn = document.createElement("button");
      delAllBtn.type = "button";
      delAllBtn.className = "btn btn-danger";
      delAllBtn.textContent = `Delete All (x${qty})`;
      delAllBtn.addEventListener("click", () => {
        p.inventory.splice(index, 1);
        sfx.step();
        addLog(`Deleted ${item.name} (x${qty}).`, "info");
        runtime.uiDirty = true;
        saveRun();
        dlg.close();
      });
      btnsEl.appendChild(delAllBtn);
    } else {
      const dropBtn = document.createElement("button");
      dropBtn.type = "button";
      dropBtn.className = "btn btn-secondary";
      dropBtn.textContent = "Drop to Ground";
      dropBtn.addEventListener("click", () => { dropInventoryItem(index, 1); sfx.step(); dlg.close(); });
      btnsEl.appendChild(dropBtn);

      const delBtn = document.createElement("button");
      delBtn.type = "button";
      delBtn.className = "btn btn-danger";
      delBtn.textContent = "Delete Item";
      delBtn.addEventListener("click", () => {
        p.inventory.splice(index, 1);
        sfx.step();
        addLog(`Deleted ${item.name}.`, "info");
        runtime.uiDirty = true;
        saveRun();
        dlg.close();
      });
      btnsEl.appendChild(delBtn);
    }
  }

  dlg.showModal();
}

export function openEquippedActionDialog(slot) {
  const s = runtime.state;
  if (!s || s.runEnded) return;
  const p = s.player;
  const item = p.equipment?.[slot];
  if (!item) return;

  const dlg = document.getElementById("item-action-dialog");
  const rInfo = getRarityInfo(item);
  document.getElementById("item-action-icon").src = item.icon;
  const titleEl = document.getElementById("item-action-title");
  titleEl.textContent = item.name;
  titleEl.style.color = rInfo.color;
  const rEff = getItemRarityEffect(item, p.heroClass);
  const effTag = rEff ? `<div class="cmp-set-note" style="margin-top:4px;color:#38bdf8">✦ Rarity Bonus: ${escapeHtml(rEff.label)}</div>` : "";
  document.getElementById("item-action-desc").innerHTML = `<span class="rarity-badge" style="color:${rInfo.color};border-color:${rInfo.color};background:${rInfo.bg}">${rInfo.label}</span> ${item.desc}${effTag}`;

  const compareEl = document.getElementById("item-action-compare");
  if (compareEl) {
    compareEl.hidden = true;
    compareEl.innerHTML = "";
  }

  const btnsEl = document.getElementById("item-action-buttons");
  btnsEl.innerHTML = "";

  const unequipBtn = document.createElement("button");
  unequipBtn.type = "button";
  unequipBtn.className = "btn btn-primary";
  unequipBtn.textContent = "Unequip to Bag";
  unequipBtn.addEventListener("click", () => {
    if (addItemToInventory(item)) {
      p.equipment[slot] = null;
      sfx.step();
      addLog(`Unequipped ${item.name}.`, "info");
      runtime.uiDirty = true;
      saveRun();
    } else {
      addFloat(p.x, p.y - 0.35, "Bag is full!", "#f87171");
      addLog("Cannot unequip: Satchel is full!", "info");
    }
    dlg.close();
  });
  btnsEl.appendChild(unequipBtn);

  const deleteBtn = document.createElement("button");
  deleteBtn.type = "button";
  deleteBtn.className = "btn btn-danger";
  deleteBtn.textContent = "Delete Item";
  deleteBtn.addEventListener("click", () => {
    p.equipment[slot] = null;
    sfx.step();
    addLog(`Deleted equipped ${item.name}.`, "info");
    runtime.uiDirty = true;
    saveRun();
    dlg.close();
  });
  btnsEl.appendChild(deleteBtn);

  const cancelBtn = document.createElement("button");
  cancelBtn.type = "button";
  cancelBtn.className = "btn btn-secondary";
  cancelBtn.textContent = "Cancel";
  cancelBtn.addEventListener("click", () => dlg.close());
  btnsEl.appendChild(cancelBtn);

  dlg.showModal();
}

export function openSkillDialog() {
  const s = runtime.state;
  if (!s || s.runEnded) return;
  const p = s.player;
  const dlg = document.getElementById("skill-dialog");
  document.getElementById("modal-skill-points").textContent = p.skillPoints || 0;

  const list = document.getElementById("skill-upgrade-list");
  list.innerHTML = "";

  for (const sp of getActiveSpells(p)) {
    const rank = p.skillRanks[sp.id] || 0;
    const maxed = rank >= sp.maxRank;
    const reqHeroLv = !maxed && sp.reqLevels ? sp.reqLevels[rank] : null;
    const levelTooLow = reqHeroLv !== null && p.level < reqHeroLv;

    const card = document.createElement("div");
    card.className = `skill-upgrade-card ${sp.isUltimate ? "ult" : ""}`;
    card.innerHTML = `
      <div class="skill-upgrade-head">
        <img src="${sp.icon}" alt="" />
        <div>
          <strong>[${sp.hotkey}] ${sp.name} ${sp.isUltimate ? "(ULT)" : ""}</strong>
          <div style="font-size:0.75rem;color:var(--accent)">Rank ${rank} / ${sp.maxRank}</div>
        </div>
      </div>
      <p class="skill-upgrade-desc">${sp.desc}</p>
    `;

    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = rank === 0 ? "btn btn-primary" : "btn btn-secondary";
    if (maxed) btn.textContent = "Max Level";
    else if (levelTooLow) btn.textContent = `Requires Hero Lv ${reqHeroLv}`;
    else btn.textContent = rank === 0 ? "Unlock (1 Pt)" : `Upgrade to Lv ${rank + 1} (1 Pt)`;
    btn.disabled = maxed || levelTooLow || (p.skillPoints || 0) <= 0;
    btn.addEventListener("click", () => {
      if (!upgradeSkillById(sp.id)) return;
      if ((p.skillPoints || 0) <= 0) dlg.close("upgraded");
      else openSkillDialog();
    });
    card.appendChild(btn);
    list.appendChild(card);
  }

  if (!dlg.open) dlg.showModal();
}

export function openShopDialog(shop) {
  const s = runtime.state;
  if (!s || s.runEnded || !shop) return;
  const dlg = document.getElementById("shop-dialog");
  if (!dlg) return;

  const BASIC_SKILL_SWAP_COST = 1000;
  const ULT_SKILL_SWAP_COST = 2500;
  let swapState = null;
  let selectedSellIdx = 0;
  let selectedWareIdx = 0;
  let activeShopPane = "buy";
  let showShopCompare = true;
  let sellPage = 0;

  const renderSkillSwapPanel = (locked) => {
    const panel = document.getElementById("shop-skill-swap-panel");
    const mainView = document.getElementById("shop-main-view");
    if (!panel || !mainView) return;

    if (!swapState || locked || shop.skillSold) {
      swapState = null;
      mainView.hidden = false;
      panel.hidden = true;
      panel.innerHTML = "";
      return;
    }

    mainView.hidden = true;
    panel.hidden = false;
    panel.innerHTML = "";

    const p = s.player;
    const activeSpells = getActiveSpells(p);

    if (swapState.step === 1) {
      const head = document.createElement("div");
      head.className = "skill-swap-step-head";
      head.innerHTML = `<div><strong>Step 1 of 2 — Select Skill to Swap Out</strong><div><span>Basic Skill: ${BASIC_SKILL_SWAP_COST}g · Ultimate Skill: ${ULT_SKILL_SWAP_COST}g</span></div></div>`;
      panel.appendChild(head);

      const grid = document.createElement("div");
      grid.className = "skill-swap-grid";
      activeSpells.forEach((sp, idx) => {
        const isUlt = Boolean(sp.isUltimate);
        const cost = isUlt ? ULT_SKILL_SWAP_COST : BASIC_SKILL_SWAP_COST;
        const rank = p.skillRanks[sp.id] || 0;
        const canAfford = p.gold >= cost;

        const card = document.createElement("button");
        card.type = "button";
        card.className = `skill-swap-card ${isUlt ? "ult" : ""}`;
        card.disabled = !canAfford;
        card.innerHTML = `<img src="${sp.icon}" alt="" /><div class="skill-swap-card-body"><strong>[${idx + 1}] ${sp.name}${isUlt ? " (ULT)" : ""}</strong><span class="skill-swap-meta">Rank ${rank}/${sp.maxRank} · ${canAfford ? `Swap for ${cost}g` : `Need ${cost}g`}</span><span class="skill-swap-desc">${sp.desc}</span></div>`;
        card.addEventListener("click", () => {
          if (!canAfford || locked || shop.skillSold) return;
          swapState = { step: 2, slotIdx: idx, candidateId: null };
          renderShopContents();
        });
        grid.appendChild(card);
      });
      panel.appendChild(grid);

      const actions = document.createElement("div");
      actions.className = "skill-swap-actions";
      const backBtn = document.createElement("button");
      backBtn.type = "button";
      backBtn.className = "btn btn-secondary";
      backBtn.textContent = "Back to Shop";
      backBtn.addEventListener("click", () => { swapState = null; renderShopContents(); });
      actions.appendChild(backBtn);
      panel.appendChild(actions);
      return;
    }

    const oldSpell = activeSpells[swapState.slotIdx];
    if (!oldSpell) { swapState = { step: 1, slotIdx: null, candidateId: null }; renderSkillSwapPanel(locked); return; }
    const isUlt = Boolean(oldSpell.isUltimate);
    const cost = isUlt ? ULT_SKILL_SWAP_COST : BASIC_SKILL_SWAP_COST;
    const oldRank = p.skillRanks[oldSpell.id] || 0;
    const targetSlot = swapState.slotIdx + 1;
    const heroCls = p.heroClass === "paladin" ? "gilded" : (p.heroClass || "gilded");
    const candidates = SPELLS.filter((sp) => !sp.legacy && sp.heroClass === heroCls && sp.slot === targetSlot && !p.loadout.includes(sp.id));

    const head = document.createElement("div");
    head.className = "skill-swap-step-head";
    head.innerHTML = `<div><strong>Step 2 of 2 — Select Skill for Slot [${swapState.slotIdx + 1}]</strong><div><span>Replacing ${oldSpell.name} (Carried Rank: Lv ${oldRank}) · Cost: ${cost}g</span></div></div>`;
    panel.appendChild(head);

    const grid = document.createElement("div");
    grid.className = "skill-swap-grid";
    for (const cand of candidates) {
      const isSelected = swapState.candidateId === cand.id;
      const card = document.createElement("button");
      card.type = "button";
      card.className = `skill-swap-card ${isUlt ? "ult" : ""} ${isSelected ? "selected" : ""}`;
      card.innerHTML = `<img src="${cand.icon}" alt="" /><div class="skill-swap-card-body"><strong>${cand.name}${isUlt ? " (ULT)" : ""}</strong><span class="skill-swap-meta">${cand.mpCost} MP · ${cand.cooldowns[0]}s CD · Max Lv ${cand.maxRank}</span><span class="skill-swap-desc">${cand.desc}</span></div>`;
      card.addEventListener("click", () => { swapState.candidateId = cand.id; renderSkillSwapPanel(locked); });
      grid.appendChild(card);
    }
    panel.appendChild(grid);

    const actions = document.createElement("div");
    actions.className = "skill-swap-actions";
    const leftGroup = document.createElement("div");
    leftGroup.style.display = "flex";
    leftGroup.style.gap = "8px";
    const backStepBtn = document.createElement("button");
    backStepBtn.type = "button";
    backStepBtn.className = "btn btn-secondary";
    backStepBtn.textContent = "Change Slot";
    backStepBtn.addEventListener("click", () => { swapState = { step: 1, slotIdx: null, candidateId: null }; renderSkillSwapPanel(locked); });
    const cancelBtn = document.createElement("button");
    cancelBtn.type = "button";
    cancelBtn.className = "btn btn-secondary";
    cancelBtn.textContent = "Cancel";
    cancelBtn.addEventListener("click", () => { swapState = null; renderShopContents(); });
    leftGroup.appendChild(backStepBtn);
    leftGroup.appendChild(cancelBtn);

    const confirmBtn = document.createElement("button");
    confirmBtn.type = "button";
    confirmBtn.className = "btn btn-primary";
    const selectedNew = candidates.find((c) => c.id === swapState.candidateId) || null;
    confirmBtn.disabled = !selectedNew || p.gold < cost || locked || Boolean(shop.skillSold);
    confirmBtn.textContent = selectedNew ? `Confirm Swap (${cost}g)` : `Pick a Skill (${cost}g)`;
    confirmBtn.addEventListener("click", () => {
      if (!selectedNew || p.gold < cost || locked || shop.skillSold) return;
      p.gold -= cost;
      shop.skillSold = true;
      p.loadout[swapState.slotIdx] = selectedNew.id;
      const existingNewRank = p.skillRanks[selectedNew.id] || 0;
      p.skillRanks[selectedNew.id] = Math.min(selectedNew.maxRank, Math.max(oldRank, existingNewRank));
      if (oldSpell.id !== selectedNew.id) p.skillRanks[oldSpell.id] = 0;
      s.spellCooldowns[oldSpell.id] = 0;
      s.spellCooldowns[selectedNew.id] = 0;
      buildSpellButtons();
      updateCooldownUI();
      sfx.levelUp();
      spawnBurst(p.x, p.y, selectedNew.color || "#facc15", 18, 1.25);
      addFloat(p.x, p.y - 0.35, `Learned ${selectedNew.name}!`, selectedNew.color || "#facc15");
      addLog(`Swapped [${swapState.slotIdx + 1}] ${oldSpell.name} -> ${selectedNew.name} for ${cost} Gold.`, "story");
      swapState = null;
      runtime.uiDirty = true;
      saveRun();
      renderShopContents();
    });
    actions.appendChild(leftGroup);
    actions.appendChild(confirmBtn);
    panel.appendChild(actions);
  };

  const renderShopContents = () => {
    const p = s.player;
    const nonBossLeft = s.level.enemies.filter((e) => !e.isBoss && !e.isClone).length;
    const locked = nonBossLeft > 0;

    document.getElementById("shop-gold").textContent = p.gold;
    const statusEl = document.getElementById("shop-status-banner");
    if (statusEl) {
      statusEl.hidden = !locked;
      statusEl.className = locked ? "shop-status locked" : "shop-status open";
      statusEl.textContent = locked
        ? `Shop Locked — Defeat all enemies on this floor first! (${nonBossLeft} remaining)`
        : "";
    }

    const maxInv = getMaxInventory(p);
    const sellPageSize = 20;
    const sellTotalPages = Math.max(1, Math.ceil(maxInv / sellPageSize));
    if (sellPage >= sellTotalPages) sellPage = sellTotalPages - 1;
    const sellCapEl = document.getElementById("shop-sell-cap");
    if (sellCapEl) sellCapEl.textContent = `${p.inventory.length}/${maxInv}`;
    let sellPager = document.getElementById("shop-sell-pager");
    if (!sellPager && sellCapEl?.parentElement) {
      sellPager = document.createElement("span");
      sellPager.id = "shop-sell-pager";
      sellPager.className = "shop-pager";
      sellCapEl.parentElement.insertBefore(sellPager, sellCapEl);
    }
    if (sellPager) {
      sellPager.hidden = sellTotalPages <= 1;
      sellPager.innerHTML = `<button type="button" class="inv-page-btn" ${sellPage <= 0 ? "disabled" : ""}>&lt;</button><span class="inv-page-label">${sellPage + 1} / ${sellTotalPages}</span><button type="button" class="inv-page-btn" ${sellPage >= sellTotalPages - 1 ? "disabled" : ""}>&gt;</button>`;
      const [prevB, nextB] = sellPager.querySelectorAll("button");
      prevB?.addEventListener("click", (e) => { e.stopPropagation(); if (sellPage > 0) { sellPage--; renderShopContents(); } });
      nextB?.addEventListener("click", (e) => { e.stopPropagation(); if (sellPage < sellTotalPages - 1) { sellPage++; renderShopContents(); } });
    }

    const sellEl = document.getElementById("shop-sell-list");
    const sellInspEl = document.getElementById("shop-sell-inspector");
    const stockEl = document.getElementById("shop-stock-list");
    const buyInspEl = document.getElementById("shop-buy-inspector");
    sellEl?.closest(".shop-pane")?.classList.toggle("pane-focused", activeShopPane === "sell");
    stockEl?.closest(".shop-pane")?.classList.toggle("pane-focused", activeShopPane === "buy");
    sellEl.innerHTML = "";
    if (selectedSellIdx >= p.inventory.length) selectedSellIdx = Math.max(0, p.inventory.length - 1);

    const sellStart = sellPage * sellPageSize;
    for (let slotOffset = 0; slotOffset < sellPageSize; slotOffset++) {
      const idx = sellStart + slotOffset;
      const item = idx < maxInv ? p.inventory[idx] : null;
      const slotBtn = document.createElement("button");
      slotBtn.type = "button";
      if (!item) {
        slotBtn.className = "inv-slot empty shop-slot";
        slotBtn.disabled = true;
        sellEl.appendChild(slotBtn);
        continue;
      }
      const rInfo = getRarityInfo(item);
      const sellVal = Math.max(4, Math.floor(getItemPrice(item) * 0.45));
      const lv = item.upgradeLv || 0;
      const temperCls = lv > 0 ? ` temper-${Math.min(6, lv)}` : "";
      const forgeBadge = lv > 0 ? `<span class="forge-lv-badge forge-lv-${Math.min(6, lv)}">+${lv}</span>` : "";
      const classAllowed = !item.slot || isItemAllowedForClass(item, p.heroClass);
      const reqClsName = !classAllowed ? (HERO_CLASSES[getRequiredClassForItem(item)]?.name || "Other Class") : "";
      const mismatchBadge = !classAllowed ? `<span class="forge-mismatch-badge" title="Off-Class (${escapeHtml(reqClsName)})">OFF</span>` : "";
      const isSel = idx === selectedSellIdx;
      slotBtn.className = `inv-slot shop-slot${temperCls}${item.scrollColor ? " scroll-outline" : ""}${!classAllowed ? " class-mismatch" : ""}${isSel ? " selected" : ""}`;
      if (item.scrollColor) slotBtn.style.setProperty("--scroll-glow", item.scrollColor);
      slotBtn.style.borderColor = isSel ? "#facc15" : !classAllowed ? "#ef4444" : rInfo.color;
      slotBtn.style.background = rInfo.bg;
      slotBtn.title = `[${rInfo.label}] ${item.name}${!classAllowed ? ` (Off-Class: ${reqClsName})` : ""} · Sell +${sellVal}g`;
      slotBtn.innerHTML = `<span class="inv-rarity-dot" style="background:${rInfo.color}"></span>${mismatchBadge}${forgeBadge}<img src="${item.icon}" alt="${escapeHtml(item.name)}" />${item.qty > 1 ? `<span class="inv-qty">${item.qty}</span>` : ""}<span class="shop-slot-price">+${sellVal}g</span>`;
      slotBtn.addEventListener("click", () => {
        selectedSellIdx = idx;
        activeShopPane = "sell";
        renderShopContents();
      });
      sellEl.appendChild(slotBtn);
    }

    if (sellInspEl) {
      sellInspEl.innerHTML = "";
      const selItem = p.inventory[selectedSellIdx];
      if (!selItem) {
        sellInspEl.innerHTML = `<div class="hint-text">Your satchel is empty.</div>`;
      } else {
        const rInfo = getRarityInfo(selItem);
        const sellVal = Math.max(4, Math.floor(getItemPrice(selItem) * 0.45));
        const classAllowed = !selItem.slot || isItemAllowedForClass(selItem, p.heroClass);
        const reqClsName = !classAllowed ? (HERO_CLASSES[getRequiredClassForItem(selItem)]?.name || "Other Class") : "";
        const mismatchTag = !classAllowed ? ` <span style="color:#f87171;font-weight:700">· Off-Class (${escapeHtml(reqClsName)})</span>` : "";
        const info = document.createElement("div");
        info.className = "shop-inspector-info";
        info.innerHTML = `<img src="${selItem.icon}" class="pixel-icon" alt="" /><div class="shop-row-meta"><strong style="color:${rInfo.color}">${escapeHtml(selItem.name)}${selItem.qty > 1 ? ` (x${selItem.qty})` : ""}</strong><span class="shop-desc"><span class="rarity-badge" style="color:${rInfo.color};border-color:${rInfo.color};background:${rInfo.bg}">${rInfo.label}</span> ${escapeHtml(selItem.desc)}${mismatchTag}</span></div>`;
        const sellBtn = document.createElement("button");
        sellBtn.type = "button";
        sellBtn.id = "shop-btn-active-sell";
        sellBtn.className = "btn btn-secondary";
        sellBtn.textContent = locked
          ? `+${sellVal}g (Locked)`
          : activeShopPane === "sell"
            ? `Sell (+${sellVal}g)${spaceHint()}`
            : `Sell (+${sellVal}g)`;
        sellBtn.disabled = locked;
        sellBtn.addEventListener("click", () => {
          if (locked) return;
          const target = p.inventory[selectedSellIdx];
          if (!target) return;
          if ((target.qty || 1) > 1) target.qty -= 1;
          else p.inventory.splice(selectedSellIdx, 1);
          pruneEmptyShortcuts(p);
          p.gold += sellVal;
          sfx.loot();
          addFloat(p.x, p.y - 0.3, `+${sellVal}g`, "#fde047");
          runtime.uiDirty = true;
          saveRun();
          renderShopContents();
        });
        sellInspEl.appendChild(info);
        sellInspEl.appendChild(sellBtn);
      }
    }

    stockEl.innerHTML = "";
    const wareEntries = [
      ...shop.stock.map((entry) => ({ kind: "item", entry })),
      { kind: "skill_swap" },
    ];
    if (selectedWareIdx >= wareEntries.length) selectedWareIdx = 0;

    const wareGridSize = Math.max(15, Math.ceil(wareEntries.length / 5) * 5);
    for (let idx = 0; idx < wareGridSize; idx++) {
      const w = wareEntries[idx];
      const slotBtn = document.createElement("button");
      slotBtn.type = "button";
      if (!w) {
        slotBtn.className = "inv-slot empty shop-slot";
        slotBtn.disabled = true;
        stockEl.appendChild(slotBtn);
        continue;
      }
      const isSel = idx === selectedWareIdx;
      if (w.kind === "skill_swap") {
        const soldOut = Boolean(shop.skillSold);
        slotBtn.className = `inv-slot shop-slot${isSel ? " selected" : ""}${soldOut ? " sold" : ""}`;
        slotBtn.style.borderColor = isSel ? "#facc15" : RARITIES.legendary.color;
        slotBtn.style.background = RARITIES.legendary.bg;
        slotBtn.title = "Arcane Skill Swap (1000g Basic / 2500g Ult)";
        slotBtn.innerHTML = `<span class="inv-rarity-dot" style="background:${RARITIES.legendary.color}"></span><img src="spritecook-inventory-icons/scroll.png" alt="Skill Swap" /><span class="shop-slot-price">${soldOut ? "SOLD" : "1000g+"}</span>`;
      } else {
        const entry = w.entry;
        const rInfo = getRarityInfo(entry.item);
        const isVial = entry.item?.id === "health_potion" || entry.item?.id === "mana_potion";
        const maxBuys = typeof entry.maxBuys === "number" ? entry.maxBuys : isVial ? 5 : 1;
        const buys = typeof entry.buys === "number" ? entry.buys : entry.sold ? maxBuys : 0;
        const remaining = Math.max(0, maxBuys - buys);
        const soldOut = remaining <= 0 || entry.sold;
        const classAllowed = !entry.item?.slot || isItemAllowedForClass(entry.item, p.heroClass);
        const reqClsName = !classAllowed ? (HERO_CLASSES[getRequiredClassForItem(entry.item)]?.name || "Other Class") : "";
        const mismatchBadge = !soldOut && !classAllowed ? `<span class="forge-mismatch-badge" title="Requires ${escapeHtml(reqClsName)}">✕</span>` : "";
        const isUpgrade = !soldOut && classAllowed && entry.item?.slot && isBetterEquipmentItem(entry.item, p);
        slotBtn.className = `inv-slot shop-slot${entry.item.scrollColor ? " scroll-outline" : ""}${!soldOut && !classAllowed ? " class-mismatch" : ""}${isUpgrade ? " upgrade-ready" : ""}${isSel ? " selected" : ""}${soldOut ? " sold" : ""}`;
        if (entry.item.scrollColor) slotBtn.style.setProperty("--scroll-glow", entry.item.scrollColor);
        slotBtn.style.borderColor = isSel ? "#facc15" : !soldOut && !classAllowed ? "#ef4444" : isUpgrade ? "#4ade80" : rInfo.color;
        slotBtn.style.background = rInfo.bg;
        slotBtn.title = `[${rInfo.label}] ${entry.item.name} · ${entry.price}g${!classAllowed ? ` [Off-Class: ${reqClsName}]` : isUpgrade ? " [BETTER THAN EQUIPPED!]" : ""}`;
        slotBtn.innerHTML = `<span class="inv-rarity-dot" style="background:${rInfo.color}"></span>${mismatchBadge}${isUpgrade ? `<span class="inv-upgrade-badge" title="Better than equipped">▲</span>` : ""}<img src="${entry.item.icon}" alt="${escapeHtml(entry.item.name)}" />${maxBuys > 1 && !soldOut ? `<span class="inv-qty">${remaining}</span>` : ""}<span class="shop-slot-price">${soldOut ? "SOLD" : `${entry.price}g`}</span>`;
      }
      slotBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        if (activeShopPane === "buy" && selectedWareIdx === idx) {
          showShopCompare = !showShopCompare;
        } else {
          selectedWareIdx = idx;
          showShopCompare = true;
        }
        activeShopPane = "buy";
        renderShopContents();
      });
      stockEl.appendChild(slotBtn);
    }

    if (buyInspEl) {
      buyInspEl.innerHTML = "";
      const selWare = wareEntries[selectedWareIdx];
      if (!selWare) {
        buyInspEl.innerHTML = `<div class="hint-text">Select a ware to inspect.</div>`;
      } else if (selWare.kind === "skill_swap") {
        const info = document.createElement("div");
        info.className = "shop-inspector-info";
        info.innerHTML = `<img src="spritecook-inventory-icons/scroll.png" class="pixel-icon" alt="" /><div class="shop-row-meta"><strong style="color:${RARITIES.legendary.color}">Arcane Skill Swap</strong><span class="shop-desc"><span class="rarity-badge" style="color:${RARITIES.unique.color};border-color:${RARITIES.unique.color};background:${RARITIES.unique.bg}">Buy Once</span> Swap 1 Basic Skill (1000g) or Ultimate Skill (2500g).</span></div>`;
        const swapBtn = document.createElement("button");
        swapBtn.type = "button";
        swapBtn.className = "btn btn-primary";
        if (shop.skillSold) { swapBtn.textContent = "Swapped (Sold)"; swapBtn.disabled = true; }
        else if (locked) { swapBtn.textContent = "Locked"; swapBtn.disabled = true; }
        else if (p.gold < BASIC_SKILL_SWAP_COST) { swapBtn.textContent = `Need ${BASIC_SKILL_SWAP_COST}g+`; swapBtn.disabled = true; }
        else swapBtn.textContent = "Swap Skill (1000g+)";
        swapBtn.addEventListener("click", () => {
          if (locked || shop.skillSold || p.gold < BASIC_SKILL_SWAP_COST) return;
          swapState = { step: 1, slotIdx: null, candidateId: null };
          renderSkillSwapPanel(locked);
        });
        buyInspEl.appendChild(info);
        buyInspEl.appendChild(swapBtn);
      } else {
        const entry = selWare.entry;
        const rInfo = getRarityInfo(entry.item);
        const isVial = entry.item?.id === "health_potion" || entry.item?.id === "mana_potion";
        const maxBuys = typeof entry.maxBuys === "number" ? entry.maxBuys : isVial ? 5 : 1;
        const buys = typeof entry.buys === "number" ? entry.buys : entry.sold ? maxBuys : 0;
        const remaining = Math.max(0, maxBuys - buys);
        const soldOut = remaining <= 0 || entry.sold;
        const stockTag = maxBuys > 1 ? ` · Stock: ${remaining}/${maxBuys}` : " · Buy Once";
        const classAllowed = !entry.item?.slot || isItemAllowedForClass(entry.item, p.heroClass);
        const reqClsName = !classAllowed ? (HERO_CLASSES[getRequiredClassForItem(entry.item)]?.name || "Other Class") : "";
        const isUpgrade = !soldOut && classAllowed && entry.item?.slot && isBetterEquipmentItem(entry.item, p);
        const statusTag = !classAllowed
          ? ` <span style="color:#f87171;font-weight:700">· Off-Class (${escapeHtml(reqClsName)})</span>`
          : isUpgrade
            ? ` <span style="color:#4ade80;font-weight:700">· ▲ Better Gear</span>`
            : "";
        const info = document.createElement("div");
        info.className = "shop-inspector-info";
        info.innerHTML = `<img src="${entry.item.icon}" class="pixel-icon" alt="" /><div class="shop-row-meta"><strong style="color:${rInfo.color}">${escapeHtml(entry.item.name)}</strong><span class="shop-desc"><span class="rarity-badge" style="color:${rInfo.color};border-color:${rInfo.color};background:${rInfo.bg}">${rInfo.label}</span> ${escapeHtml(entry.item.desc)}${stockTag}${statusTag}</span></div>`;
        const buyBtn = document.createElement("button");
        buyBtn.type = "button";
        buyBtn.id = "shop-btn-active-buy";
        const invFull = p.inventory.length >= getMaxInventory(p) && !(entry.item.type === "consumable" && p.inventory.some((i) => i.id === entry.item.id));
        buyBtn.className = invFull && !soldOut && !locked ? "btn btn-inv-full" : "btn btn-primary";
        if (soldOut) { buyBtn.textContent = maxBuys > 1 ? "Sold Out" : "Sold"; buyBtn.disabled = true; }
        else if (locked) { buyBtn.textContent = `${entry.price}g (Locked)`; buyBtn.disabled = true; }
        else if (invFull) {
          buyBtn.textContent = "Inventory Full";
          buyBtn.title = "Your satchel is full — sell an item first.";
        } else {
          buyBtn.textContent = activeShopPane === "buy" ? `Buy (${entry.price}g)${spaceHint()}` : `Buy (${entry.price}g)`;
          buyBtn.disabled = p.gold < entry.price;
        }
        buyBtn.addEventListener("click", () => {
          if (locked || soldOut) return;
          if (invFull || !addItemToInventory(entry.item, 1, { silentFull: true })) {
            sfx.hit();
            buyBtn.classList.remove("shake-warn");
            void buyBtn.offsetWidth;
            buyBtn.classList.add("shake-warn");
            const statusEl = document.getElementById("shop-status-banner");
            if (statusEl) {
              statusEl.hidden = false;
              statusEl.className = "shop-status locked";
              statusEl.textContent = "Inventory is full! Sell an item from your satchel first.";
            }
            addLog("Inventory is full! Sell an item before buying.", "info");
            return;
          }
          if (p.gold < entry.price) return;
          p.gold -= entry.price;
          entry.maxBuys = maxBuys;
          entry.buys = buys + 1;
          if (entry.buys >= maxBuys) entry.sold = true;
          sfx.loot();
          addFloat(p.x, p.y - 0.3, `+${entry.item.name}`, rInfo.color);
          addLog(`Bought [${rInfo.label}] ${entry.item.name} for ${entry.price} Gold.`, "loot");
          runtime.uiDirty = true;
          saveRun();
          renderShopContents();
        });
        buyInspEl.appendChild(info);
        buyInspEl.appendChild(buyBtn);
      }
    }
    renderSkillSwapPanel(locked);

    let floatCmp = document.getElementById("shop-compare-float");
    if (!floatCmp) {
      floatCmp = document.createElement("div");
      floatCmp.id = "shop-compare-float";
      floatCmp.className = "shop-compare-float";
      dlg.appendChild(floatCmp);
    }
    const selWare = wareEntries[selectedWareIdx];
    const selSlotBtn = stockEl?.children?.[selectedWareIdx] || null;
    if (activeShopPane === "buy" && showShopCompare && selWare?.kind === "item" && selWare.entry?.item?.slot && !swapState) {
      const shopItem = selWare.entry.item;
      const equipped = p.equipment?.[shopItem.slot] || null;
      const eqRarity = equipped ? getRarityInfo(equipped) : null;
      const slotLabel = shopItem.slot === "subweapon" ? "Sub-Weapon" : shopItem.slot;
      const classAllowed = isItemAllowedForClass(shopItem, p.heroClass);
      const reqClassName = !classAllowed ? (HERO_CLASSES[getRequiredClassForItem(shopItem)]?.name || "Other Class") : "";
      const statDefs = [
        { key: "atk", label: "ATK", suffix: "" },
        { key: "def", label: "DEF", suffix: "" },
        { key: "crit", label: "CRIT", suffix: "%" },
        { key: "maxHp", label: "Max HP", suffix: "" },
        { key: "maxMp", label: "Max MP", suffix: "" },
      ];
      let rows = "";
      for (const sd of statDefs) {
        const oldV = equipped?.[sd.key] || 0;
        const newV = shopItem?.[sd.key] || 0;
        if (oldV === 0 && newV === 0) continue;
        const diff = newV - oldV;
        const cls = diff > 0 ? "up" : diff < 0 ? "down" : "same";
        const dTxt = diff > 0 ? `+${diff}${sd.suffix}` : diff < 0 ? `${diff}${sd.suffix}` : `0${sd.suffix}`;
        rows += `<div class="scf-row"><span>${sd.label}</span><span>${oldV}${sd.suffix} → ${newV}${sd.suffix}</span><strong class="cmp-delta ${cls}">${dTxt}</strong></div>`;
      }
      floatCmp.innerHTML = `
        <div class="scf-head">
          <span class="scf-eyebrow">Equipped (${escapeHtml(slotLabel)})</span>
          <div class="scf-item">${equipped ? `<img src="${equipped.icon}" class="pixel-icon" alt="" /><span style="color:${eqRarity.color}">${escapeHtml(equipped.name)}</span>` : `<span style="color:var(--muted)">Empty Slot</span>`}</div>
        </div>
        <div class="scf-rows">${rows || `<div class="hint-text">No stat changes</div>`}</div>
        ${!classAllowed ? `<div class="scf-warn">Requires ${escapeHtml(reqClassName)}</div>` : ""}
      `;
      floatCmp.hidden = false;
      requestAnimationFrame(() => {
        if (!dlg.open || !selSlotBtn) return;
        const dlgRect = dlg.getBoundingClientRect();
        const btnRect = selSlotBtn.getBoundingClientRect();
        const cmpW = floatCmp.offsetWidth || 215;
        const cmpH = floatCmp.offsetHeight || 110;
        let left = btnRect.left - dlgRect.left - cmpW - 10;
        if (left < 10) left = 10;
        let top = btnRect.top - dlgRect.top;
        if (top + cmpH > dlgRect.height - 12) top = Math.max(12, dlgRect.height - cmpH - 12);
        floatCmp.style.left = `${Math.round(left)}px`;
        floatCmp.style.top = `${Math.round(top)}px`;
      });
    } else {
      floatCmp.hidden = true;
    }
  };

  renderShopContents();
  if (!dlg.open) {
    keys.clear();
    touchMove.active = false;
    const onShopKey = (e) => {
      if (e.key === " " && !swapState && dlg.open) {
        e.preventDefault();
        const btn = document.getElementById(activeShopPane === "sell" ? "shop-btn-active-sell" : "shop-btn-active-buy");
        if (btn && !btn.disabled) btn.click();
      }
    };
    const sellPane = document.getElementById("shop-sell-list")?.closest(".shop-pane");
    const buyPane = document.getElementById("shop-stock-list")?.closest(".shop-pane");
    const onSellPaneClick = () => {
      if (activeShopPane !== "sell") {
        activeShopPane = "sell";
        renderShopContents();
      }
    };
    const onBuyPaneClick = () => {
      if (activeShopPane !== "buy") {
        activeShopPane = "buy";
        renderShopContents();
      }
    };
    sellPane?.addEventListener("click", onSellPaneClick);
    buyPane?.addEventListener("click", onBuyPaneClick);
    window.addEventListener("keydown", onShopKey);
    dlg.addEventListener("close", () => {
      window.removeEventListener("keydown", onShopKey);
      sellPane?.removeEventListener("click", onSellPaneClick);
      buyPane?.removeEventListener("click", onBuyPaneClick);
      swapState = null;
      s.shopCooldown = 1.8;
    }, { once: true });
    dlg.showModal();
  }
}

export function openConfirmDialog({ eyebrow = "Confirm", title = "Are you sure?", message = "", confirmLabel = "Confirm", altLabel = null, cancelLabel = "Stay" }) {
  return new Promise((resolve) => {
    const dlg = document.getElementById("confirm-dialog");
    if (!dlg) {
      resolve(window.confirm(message || title));
      return;
    }
    const eyebrowEl = document.getElementById("confirm-dialog-eyebrow");
    const titleEl = document.getElementById("confirm-dialog-title");
    const textEl = document.getElementById("confirm-dialog-text");
    const okBtn = document.getElementById("btn-confirm-ok");
    const altBtn = document.getElementById("btn-confirm-alt");
    const cancelBtn = document.getElementById("btn-confirm-cancel");
    if (eyebrowEl) eyebrowEl.textContent = eyebrow;
    if (titleEl) titleEl.textContent = title;
    if (textEl) textEl.textContent = message;
    if (okBtn) okBtn.textContent = confirmLabel;
    if (altBtn) {
      altBtn.hidden = !altLabel;
      if (altLabel) altBtn.textContent = altLabel;
    }
    if (cancelBtn) cancelBtn.textContent = cancelLabel;

    let done = false;
    const finish = (result) => {
      if (done) return;
      done = true;
      ac.abort();
      if (dlg.open) dlg.close(result ? String(result) : "cancel");
      resolve(result);
    };
    const ac = new AbortController();
    okBtn?.addEventListener("click", () => finish(altLabel ? "ok" : true), { signal: ac.signal });
    altBtn?.addEventListener("click", () => finish("alt"), { signal: ac.signal });
    cancelBtn?.addEventListener("click", () => finish(false), { signal: ac.signal });
    dlg.addEventListener("cancel", (e) => { e.preventDefault(); finish(false); }, { signal: ac.signal });
    dlg.addEventListener("close", () => finish(false), { signal: ac.signal });
    if (!dlg.open) dlg.showModal();
  });
}

let forgeDialogAbort = null;

export function openForgeDialog(prop = null) {
  const s = runtime.state;
  if (!s || s.runEnded) return;
  const dlg = document.getElementById("forge-dialog");
  if (!dlg) return;

  const discount = 1 - (runtime.meta.soulForge?.forge_mastery || 0) * 0.2;
  let selectedForgeIdx = 0;
  let selectedSalvageIdx = 0;
  let activeForgePane = "temper";
  let showForgeCompare = true;
  let salvagePage = 0;

  const renderForge = () => {
    const p = s.player;
    document.getElementById("forge-gold").textContent = p.gold;
    const eqList = document.getElementById("forge-equip-list");
    const temperInspEl = document.getElementById("forge-temper-inspector");
    const salvEl = document.getElementById("forge-salvage-list");
    const salvInspEl = document.getElementById("forge-salvage-inspector");
    eqList?.closest(".shop-pane")?.classList.toggle("pane-focused", activeForgePane === "temper");
    salvEl?.closest(".shop-pane")?.classList.toggle("pane-focused", activeForgePane === "salvage");
    eqList.innerHTML = "";

    const FORGE_TIERS = {
      common: { maxLv: 3, baseCost: 25, stepCost: 20, atk: 1, crit: 1, def: 1, hp: 2 },
      uncommon: { maxLv: 3, baseCost: 35, stepCost: 30, atk: 2, crit: 1, def: 1, hp: 4 },
      rare: { maxLv: 4, baseCost: 50, stepCost: 45, atk: 2, crit: 2, def: 2, hp: 6 },
      unique: { maxLv: 5, baseCost: 75, stepCost: 65, atk: 3, crit: 2, def: 2, hp: 9 },
      legendary: { maxLv: 6, baseCost: 110, stepCost: 90, atk: 4, crit: 3, def: 3, hp: 12 },
    };

    const forgeables = [
      ...Object.entries(p.equipment || {})
        .filter(([, it]) => Boolean(it))
        .map(([slot, it]) => ({ source: "Equipped", slot, item: it })),
      ...p.inventory
        .filter((it) => Boolean(it && it.slot))
        .map((it) => ({ source: "Satchel", slot: it.slot, item: it })),
    ];
    if (selectedForgeIdx >= forgeables.length) selectedForgeIdx = Math.max(0, forgeables.length - 1);

    const forgeGridSize = Math.max(15, Math.ceil(forgeables.length / 5) * 5);
    for (let idx = 0; idx < forgeGridSize; idx++) {
      const entry = forgeables[idx];
      const slotBtn = document.createElement("button");
      slotBtn.type = "button";
      if (!entry) {
        slotBtn.className = "inv-slot empty shop-slot";
        slotBtn.disabled = true;
        eqList.appendChild(slotBtn);
        continue;
      }
      const item = entry.item;
      const rInfo = getRarityInfo(item);
      const lv = item.upgradeLv || 0;
      const temperCls = lv > 0 ? ` temper-${Math.min(6, lv)}` : "";
      const forgeBadge = lv > 0 ? `<span class="forge-lv-badge forge-lv-${Math.min(6, lv)}">+${lv}</span>` : "";
      const classAllowed = isItemAllowedForClass(item, p.heroClass);
      const reqClsName = !classAllowed ? (HERO_CLASSES[getRequiredClassForItem(item)]?.name || "Other Class") : "";
      const mismatchBadge = !classAllowed ? `<span class="forge-mismatch-badge" title="Requires ${escapeHtml(reqClsName)}">✕</span>` : "";
      const isSel = idx === selectedForgeIdx;
      slotBtn.className = `inv-slot shop-slot${temperCls}${!classAllowed ? " class-mismatch" : ""}${isSel ? " selected" : ""}`;
      slotBtn.style.borderColor = isSel ? "#facc15" : !classAllowed ? "#ef4444" : rInfo.color;
      slotBtn.style.background = rInfo.bg;
      slotBtn.title = !classAllowed ? `[${entry.source}] ${item.name} — Off-Class (Requires ${reqClsName})` : `[${entry.source}] ${item.name}`;
      slotBtn.innerHTML = `<span class="inv-rarity-dot" style="background:${rInfo.color}"></span>${mismatchBadge}${forgeBadge}<img src="${item.icon}" alt="${escapeHtml(item.name)}" />${entry.source === "Equipped" ? `<span class="inv-qty">EQ</span>` : ""}`;
      slotBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        if (activeForgePane === "temper" && selectedForgeIdx === idx) {
          showForgeCompare = !showForgeCompare;
        } else {
          selectedForgeIdx = idx;
          showForgeCompare = true;
        }
        activeForgePane = "temper";
        renderForge();
      });
      eqList.appendChild(slotBtn);
    }

    if (temperInspEl) {
      temperInspEl.innerHTML = "";
      const sel = forgeables[selectedForgeIdx];
      if (!sel) {
        temperInspEl.innerHTML = `<div class="hint-text">No equipment available to temper.</div>`;
      } else {
        const item = sel.item;
        const rKey = item.rarity || (item.tier === 3 ? "legendary" : item.tier === 2 ? "unique" : item.setId ? "rare" : "common");
        const tierCfg = FORGE_TIERS[rKey] || FORGE_TIERS.common;
        const lv = item.upgradeLv || 0;
        const maxed = lv >= tierCfg.maxLv;
        const cost = Math.round((tierCfg.baseCost + lv * tierCfg.stepCost) * discount);
        const rInfo = getRarityInfo(item);
        const isOffense = sel.slot === "weapon" || sel.slot === "ring" || (sel.slot === "subweapon" && item.subType !== "shield");
        const classAllowed = isItemAllowedForClass(item, p.heroClass);
        const reqClsName = !classAllowed ? (HERO_CLASSES[getRequiredClassForItem(item)]?.name || "Other Class") : "";

        const info = document.createElement("div");
        info.className = "shop-inspector-info";
        const mismatchWarn = !classAllowed ? ` <span style="color:#f87171;font-weight:700">· Off-Class (${escapeHtml(reqClsName)})</span>` : "";
        info.innerHTML = `<img src="${item.icon}" class="pixel-icon" alt="" /><div class="shop-row-meta"><strong style="color:${rInfo.color}">${escapeHtml(item.name)} (${sel.source})</strong><span class="shop-desc">${isOffense ? `+${tierCfg.atk} ATK, +${tierCfg.crit}% CRIT per temper` : `+${tierCfg.def} DEF, +${tierCfg.hp} Max HP per temper`} (${lv}/${tierCfg.maxLv})${mismatchWarn}</span></div>`;
        const btn = document.createElement("button");
        btn.type = "button";
        btn.id = "forge-btn-active-temper";
        btn.className = "btn btn-primary";
        btn.textContent = !classAllowed
          ? `Off-Class (${reqClsName})`
          : maxed
            ? `Max +${tierCfg.maxLv}`
            : activeForgePane === "temper"
              ? `Temper (${cost}g)${spaceHint()}`
              : `Temper (${cost}g)`;
        btn.disabled = !classAllowed || maxed || p.gold < cost;
        btn.addEventListener("click", () => {
          if (!classAllowed || maxed || p.gold < cost) return;
          p.gold -= cost;
          item.upgradeLv = lv + 1;
          if (isOffense) {
            item.atk = (item.atk || 0) + tierCfg.atk;
            item.crit = (item.crit || 0) + tierCfg.crit;
          } else {
            item.def = (item.def || 0) + tierCfg.def;
            item.maxHp = (item.maxHp || 0) + tierCfg.hp;
          }
          item.name = `${item.name.replace(/ \+\d+$/, "")} +${item.upgradeLv}`;
          sfx.levelUp();
          addFloat(p.x, p.y - 0.4, `Tempered +${item.upgradeLv}!`, "#fb923c");
          addLog(`Tempered ${item.name} at the Runic Anvil!`, "loot");
          runtime.uiDirty = true;
          saveRun();
          renderForge();
        });
        temperInspEl.appendChild(info);
        temperInspEl.appendChild(btn);
      }
    }

    const maxInv = getMaxInventory(p);
    const salvPageSize = 20;
    const salvTotalPages = Math.max(1, Math.ceil(maxInv / salvPageSize));
    if (salvagePage >= salvTotalPages) salvagePage = salvTotalPages - 1;
    const salvCapEl = document.getElementById("forge-salvage-cap");
    if (salvCapEl) salvCapEl.textContent = `${p.inventory.length}/${maxInv}`;
    let salvPager = document.getElementById("forge-salvage-pager");
    if (!salvPager && salvCapEl?.parentElement) {
      salvPager = document.createElement("span");
      salvPager.id = "forge-salvage-pager";
      salvPager.className = "shop-pager";
      salvCapEl.parentElement.insertBefore(salvPager, salvCapEl);
    }
    if (salvPager) {
      salvPager.hidden = salvTotalPages <= 1;
      salvPager.innerHTML = `<button type="button" class="inv-page-btn" ${salvagePage <= 0 ? "disabled" : ""}>&lt;</button><span class="inv-page-label">${salvagePage + 1} / ${salvTotalPages}</span><button type="button" class="inv-page-btn" ${salvagePage >= salvTotalPages - 1 ? "disabled" : ""}>&gt;</button>`;
      const [prevB, nextB] = salvPager.querySelectorAll("button");
      prevB?.addEventListener("click", (e) => { e.stopPropagation(); if (salvagePage > 0) { salvagePage--; renderForge(); } });
      nextB?.addEventListener("click", (e) => { e.stopPropagation(); if (salvagePage < salvTotalPages - 1) { salvagePage++; renderForge(); } });
    }
    salvEl.innerHTML = "";
    const gearIndices = p.inventory.map((it, idx) => ({ it, idx })).filter((x) => x.it.slot);
    if (selectedSalvageIdx >= gearIndices.length) selectedSalvageIdx = Math.max(0, gearIndices.length - 1);

    const salvStart = salvagePage * salvPageSize;
    for (let slotOffset = 0; slotOffset < salvPageSize; slotOffset++) {
      const idx = salvStart + slotOffset;
      const it = idx < maxInv ? p.inventory[idx] : null;
      const slotBtn = document.createElement("button");
      slotBtn.type = "button";
      if (!it) {
        slotBtn.className = "inv-slot empty shop-slot";
        slotBtn.disabled = true;
        salvEl.appendChild(slotBtn);
        continue;
      }
      if (!it.slot) {
        slotBtn.className = "inv-slot shop-slot sold";
        slotBtn.disabled = true;
        slotBtn.title = `${it.name} (Consumables cannot be salvaged)`;
        slotBtn.innerHTML = `<img src="${it.icon}" alt="${escapeHtml(it.name)}" />${it.qty > 1 ? `<span class="inv-qty">${it.qty}</span>` : ""}`;
        salvEl.appendChild(slotBtn);
        continue;
      }
      const gearPos = gearIndices.findIndex((g) => g.idx === idx);
      const val = Math.max(8, Math.floor(getItemPrice(it) * 0.55));
      const lv = it.upgradeLv || 0;
      const temperCls = lv > 0 ? ` temper-${Math.min(6, lv)}` : "";
      const forgeBadge = lv > 0 ? `<span class="forge-lv-badge forge-lv-${Math.min(6, lv)}">+${lv}</span>` : "";
      const rInfo = getRarityInfo(it);
      const classAllowed = isItemAllowedForClass(it, p.heroClass);
      const reqClsName = !classAllowed ? (HERO_CLASSES[getRequiredClassForItem(it)]?.name || "Other Class") : "";
      const mismatchBadge = !classAllowed ? `<span class="forge-mismatch-badge" title="Off-Class (${escapeHtml(reqClsName)})">OFF</span>` : "";
      const isSel = gearPos === selectedSalvageIdx;
      slotBtn.className = `inv-slot shop-slot${temperCls}${!classAllowed ? " class-mismatch" : ""}${isSel ? " selected" : ""}`;
      slotBtn.style.borderColor = isSel ? "#facc15" : !classAllowed ? "#ef4444" : rInfo.color;
      slotBtn.style.background = rInfo.bg;
      slotBtn.title = !classAllowed ? `${it.name} (Off-Class: ${reqClsName}) · Salvage +${val}g` : `${it.name} · Salvage +${val}g`;
      slotBtn.innerHTML = `<span class="inv-rarity-dot" style="background:${rInfo.color}"></span>${mismatchBadge}${forgeBadge}<img src="${it.icon}" alt="${escapeHtml(it.name)}" /><span class="shop-slot-price">+${val}g</span>`;
      slotBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        if (activeForgePane === "salvage" && selectedSalvageIdx === gearPos) {
          showForgeCompare = !showForgeCompare;
        } else {
          selectedSalvageIdx = gearPos;
          showForgeCompare = true;
        }
        activeForgePane = "salvage";
        renderForge();
      });
      salvEl.appendChild(slotBtn);
    }

    if (salvInspEl) {
      salvInspEl.innerHTML = "";
      const selGear = gearIndices[selectedSalvageIdx];
      if (!selGear) {
        salvInspEl.innerHTML = `<div class="hint-text">No spare equipment in satchel to salvage.</div>`;
      } else {
        const { it, idx } = selGear;
        const val = Math.max(8, Math.floor(getItemPrice(it) * 0.55));
        const rInfo = getRarityInfo(it);
        const classAllowed = isItemAllowedForClass(it, p.heroClass);
        const reqClsName = !classAllowed ? (HERO_CLASSES[getRequiredClassForItem(it)]?.name || "Other Class") : "";
        const mismatchTag = !classAllowed ? ` <span style="color:#f87171;font-weight:700">· Off-Class (${escapeHtml(reqClsName)})</span>` : "";
        const info = document.createElement("div");
        info.className = "shop-inspector-info";
        info.innerHTML = `<img src="${it.icon}" class="pixel-icon" alt="" /><div class="shop-row-meta"><strong style="color:${rInfo.color}">${escapeHtml(it.name)}</strong><span class="shop-desc">Salvage for +${val}g, +6 HP, +4 MP${mismatchTag}</span></div>`;
        const btn = document.createElement("button");
        btn.type = "button";
        btn.id = "forge-btn-active-salvage";
        btn.className = "btn btn-secondary";
        btn.textContent = activeForgePane === "salvage" ? `Salvage (+${val}g)${spaceHint()}` : `Salvage (+${val}g)`;
        btn.addEventListener("click", () => {
          p.inventory.splice(idx, 1);
          p.gold += val;
          healPlayer(6);
          const stats = getPlayerStats();
          p.mp = Math.min(stats.maxMp, p.mp + 4);
          sfx.loot();
          addFloat(p.x, p.y - 0.3, `Salvaged +${val}g!`, "#fde047");
          runtime.uiDirty = true;
          saveRun();
          renderForge();
        });
        salvInspEl.appendChild(info);
        salvInspEl.appendChild(btn);
      }
    }

    let floatCmp = document.getElementById("forge-compare-float");
    if (!floatCmp) {
      floatCmp = document.createElement("div");
      floatCmp.id = "forge-compare-float";
      floatCmp.className = "shop-compare-float";
      dlg.appendChild(floatCmp);
    }
    const selTemper = activeForgePane === "temper" ? forgeables[selectedForgeIdx] : null;
    const selSalv = activeForgePane === "salvage" ? gearIndices[selectedSalvageIdx] : null;
    const cmpItem = selTemper && selTemper.source === "Satchel"
      ? selTemper.item
      : selSalv
        ? selSalv.it
        : null;
    const anchorBtn = selTemper && selTemper.source === "Satchel"
      ? eqList?.children?.[selectedForgeIdx]
      : selSalv
        ? salvEl?.children?.[selSalv.idx - salvagePage * 20]
        : null;

    if (showForgeCompare && cmpItem?.slot && anchorBtn) {
      const equipped = p.equipment?.[cmpItem.slot] || null;
      const eqRarity = equipped ? getRarityInfo(equipped) : null;
      const slotLabel = cmpItem.slot === "subweapon" ? "Sub-Weapon" : cmpItem.slot;
      const classAllowed = isItemAllowedForClass(cmpItem, p.heroClass);
      const reqClassName = !classAllowed ? (HERO_CLASSES[getRequiredClassForItem(cmpItem)]?.name || "Other Class") : "";
      const statDefs = [
        { key: "atk", label: "ATK", suffix: "" },
        { key: "def", label: "DEF", suffix: "" },
        { key: "crit", label: "CRIT", suffix: "%" },
        { key: "maxHp", label: "Max HP", suffix: "" },
        { key: "maxMp", label: "Max MP", suffix: "" },
      ];
      let rows = "";
      for (const sd of statDefs) {
        const oldV = equipped?.[sd.key] || 0;
        const newV = cmpItem?.[sd.key] || 0;
        if (oldV === 0 && newV === 0) continue;
        const diff = newV - oldV;
        const cls = diff > 0 ? "up" : diff < 0 ? "down" : "same";
        const dTxt = diff > 0 ? `+${diff}${sd.suffix}` : diff < 0 ? `${diff}${sd.suffix}` : `0${sd.suffix}`;
        rows += `<div class="scf-row"><span>${sd.label}</span><span>${oldV}${sd.suffix} → ${newV}${sd.suffix}</span><strong class="cmp-delta ${cls}">${dTxt}</strong></div>`;
      }
      floatCmp.innerHTML = `
        <div class="scf-head">
          <span class="scf-eyebrow">Equipped (${escapeHtml(slotLabel)})</span>
          <div class="scf-item">${equipped ? `<img src="${equipped.icon}" class="pixel-icon" alt="" /><span style="color:${eqRarity.color}">${escapeHtml(equipped.name)}</span>` : `<span style="color:var(--muted)">Empty Slot</span>`}</div>
        </div>
        <div class="scf-rows">${rows || `<div class="hint-text">No stat changes</div>`}</div>
        ${!classAllowed ? `<div class="scf-warn">Requires ${escapeHtml(reqClassName)}</div>` : ""}
      `;
      floatCmp.hidden = false;
      requestAnimationFrame(() => {
        if (!dlg.open || !anchorBtn) return;
        const dlgRect = dlg.getBoundingClientRect();
        const btnRect = anchorBtn.getBoundingClientRect();
        const cmpW = floatCmp.offsetWidth || 215;
        const cmpH = floatCmp.offsetHeight || 110;
        let left = btnRect.left - dlgRect.left - cmpW - 10;
        if (left < 10) left = btnRect.right - dlgRect.left + 10;
        let top = btnRect.top - dlgRect.top;
        if (top + cmpH > dlgRect.height - 12) top = Math.max(12, dlgRect.height - cmpH - 12);
        floatCmp.style.left = `${Math.round(left)}px`;
        floatCmp.style.top = `${Math.round(top)}px`;
      });
    } else {
      floatCmp.hidden = true;
    }
  };

  renderForge();
  if (!dlg.open) {
    keys.clear();
    touchMove.active = false;
    if (forgeDialogAbort) forgeDialogAbort.abort();
    forgeDialogAbort = new AbortController();
    window.addEventListener("keydown", (e) => {
      if (e.key === " " && dlg.open && !document.getElementById("confirm-dialog")?.open) {
        e.preventDefault();
        const btn = document.getElementById(activeForgePane === "salvage" ? "forge-btn-active-salvage" : "forge-btn-active-temper");
        if (btn && !btn.disabled) btn.click();
      }
    }, { signal: forgeDialogAbort.signal });
    let confirming = false;
    const tryCloseForge = async () => {
      if (s.level?.isBossFloor) {
        s.forgeCooldown = 1.8;
        forgeDialogAbort?.abort();
        if (dlg.open) dlg.close("boss_keep");
        return;
      }
      if (confirming) return;
      confirming = true;
      const confirmed = await openConfirmDialog({
        eyebrow: "Runic Anvil",
        title: "Close Foundry Forge?",
        message: "Once closed, this Foundry Forge will disappear from this floor. Do you want to close?",
        confirmLabel: "Close & Dismiss",
        cancelLabel: "Keep Using",
      });
      confirming = false;
      if (!confirmed) return;
      if (prop && !prop.used) {
        prop.used = true;
        prop.solid = false;
        const idx = s.level.props.indexOf(prop);
        if (idx >= 0) s.level.props.splice(idx, 1);
        spawnBurst(prop.x + 0.5, prop.y + 0.5, "#fb923c", 14, 1.1);
        spawnRing(prop.x + 0.5, prop.y + 0.5, 24, "#fb923c", 0.3);
        addFloat(prop.x + 0.5, prop.y + 0.2, "Forge Dismissed", "#fb923c");
        addLog("Dismissed the Runic Anvil.", "info");
        runtime.uiDirty = true;
        saveRun();
      }
      s.forgeCooldown = 1.8;
      forgeDialogAbort?.abort();
      if (dlg.open) dlg.close("dismissed");
    };

    const eqPane = document.getElementById("forge-equip-list")?.closest(".shop-pane");
    const salvPane = document.getElementById("forge-salvage-list")?.closest(".shop-pane");
    eqPane?.addEventListener("click", () => {
      if (activeForgePane !== "temper") {
        activeForgePane = "temper";
        renderForge();
      }
    }, { signal: forgeDialogAbort.signal });
    salvPane?.addEventListener("click", () => {
      if (activeForgePane !== "salvage") {
        activeForgePane = "salvage";
        renderForge();
      }
    }, { signal: forgeDialogAbort.signal });
    document.getElementById("btn-forge-close")?.addEventListener("click", tryCloseForge, { signal: forgeDialogAbort.signal });
    dlg.addEventListener("cancel", (e) => {
      e.preventDefault();
      tryCloseForge();
    }, { signal: forgeDialogAbort.signal });
    dlg.addEventListener("close", () => {
      s.forgeCooldown = 1.8;
      forgeDialogAbort?.abort();
    }, { signal: forgeDialogAbort.signal });
    dlg.showModal();
  }
}

let storyDialogAbort = null;

export function openShrineDialog(prop) {
  const s = runtime.state;
  const tpl = SHRINE_ENCOUNTERS[prop.shrineId] || SHRINE_ENCOUNTERS.sanctum;
  const dlg = document.getElementById("story-dialog");
  document.getElementById("story-role").textContent = tpl.role;
  document.getElementById("story-dialog-title").textContent = tpl.title;
  document.getElementById("story-dialog-text").textContent = tpl.desc;
  storyPortraitCtx.clearRect(0, 0, 80, 80);
  const shrineKey = tpl.id === "blood" ? "shrine_blood" : tpl.id === "aegis" ? "shrine_aegis" : "shrine_magic";
  const shrineImg = runtime.assets?.[shrineKey];
  if (shrineImg) {
    storyPortraitCtx.imageSmoothingEnabled = false;
    storyPortraitCtx.drawImage(shrineImg, 6, 6, 68, 68);
  } else {
    storyPortraitCtx.fillStyle = tpl.id === "blood" ? "#7f1d1d" : tpl.id === "aegis" ? "#854d0e" : "#0c4a6e";
    storyPortraitCtx.fillRect(10, 10, 60, 60);
  }

  const choicesEl = document.getElementById("story-choices");
  choicesEl.innerHTML = "";
  if (storyDialogAbort) storyDialogAbort.abort();
  storyDialogAbort = new AbortController();
  let confirming = false;
  const dismissShrine = async () => {
    if (confirming) return;
    confirming = true;
    const confirmed = await openConfirmDialog({
      eyebrow: tpl.role || "Ancient Shrine",
      title: `Close ${tpl.title}?`,
      message: "Leaving without claiming a blessing will cause this Shrine to vanish from the floor. Are you sure you want to close?",
      confirmLabel: "Close & Vanish",
      cancelLabel: "Stay",
    });
    confirming = false;
    if (!confirmed) return;
    prop.used = true;
    prop.solid = false;
    const idx = s.level.props.indexOf(prop);
    if (idx >= 0) s.level.props.splice(idx, 1);
    const col = prop.shrineId === "blood" ? "#ef4444" : prop.shrineId === "aegis" ? "#facc15" : "#38bdf8";
    spawnBurst(prop.x + 0.5, prop.y + 0.5, col, 14, 1.05);
    spawnRing(prop.x + 0.5, prop.y + 0.5, 24, col, 0.3);
    addLog(`Left ${tpl.title} behind — the altar faded away.`, "info");
    s.shrineCooldown = 1.5;
    runtime.uiDirty = true;
    saveRun();
    storyDialogAbort?.abort();
    if (dlg.open) dlg.close("dismissed");
  };

  tpl.choices.forEach((choice) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "story-choice-card";
    const cantAfford = Boolean(choice.cost && s.player.gold < choice.cost);
    btn.disabled = cantAfford;
    const subTxt = cantAfford ? `${choice.desc || ""} (Not enough Gold)` : (choice.desc || "");
    btn.innerHTML = `${choice.icon ? `<img src="${choice.icon}" alt="" />` : ""}<div class="story-choice-meta"><strong>${escapeHtml(choice.label)}</strong>${subTxt ? `<span>${escapeHtml(subTxt)}</span>` : ""}</div>`;
    btn.addEventListener("click", () => {
      storyDialogAbort?.abort();
      dlg.close("chosen");
      s.shrineCooldown = 1.5;
      const p = s.player;
      const stats = getPlayerStats();
      if (choice.cost) p.gold -= choice.cost;
      const rollRandomVial = () => {
        const sizeRoll = Math.random();
        const isHp = Math.random() < 0.5;
        if (sizeRoll < 0.5) return isHp ? ITEMS.small_health_potion : ITEMS.small_mana_potion;
        if (sizeRoll < 0.85) return isHp ? ITEMS.medium_health_potion : ITEMS.medium_mana_potion;
        return isHp ? ITEMS.health_potion : ITEMS.mana_potion;
      };
      if (choice.effect === "shrine_blood_atk") {
        const hpCost = Math.max(1, Math.floor(p.hp * 0.25));
        p.hp = Math.max(1, p.hp - hpCost);
        p.baseAtk += 3;
        p.baseCrit += 4;
        const vial = rollRandomVial();
        giveOrDropItem(vial, p.x, p.y, { requireLeave: true });
        sfx.ultSlam();
        addFloat(p.x, p.y - 0.4, "+3 ATK +4% CRIT!", "#ef4444");
        addLog(`Offered ${hpCost} HP at the Altar (+3 ATK, +4% CRIT) & received ${vial.name}.`, "story");
        prop.used = true;
      } else if (choice.effect === "shrine_skill_pt") {
        p.skillPoints = (p.skillPoints || 0) + 1;
        grantXP(15);
        sfx.levelUp();
        addFloat(p.x, p.y - 0.4, "+1 SKILL POINT!", "#38bdf8");
        addLog("Starlight grants +1 Skill Point and +15 XP!", "story");
        prop.used = true;
      } else if (choice.effect === "shrine_mp") {
        p.maxMp += 8;
        p.hp = stats.maxHp;
        p.mp = stats.maxMp + 8;
        const vial = rollRandomVial();
        giveOrDropItem(vial, p.x, p.y, { requireLeave: true });
        sfx.heal();
        addFloat(p.x, p.y - 0.4, `+8 MAX MP · ${vial.name}`, "#38bdf8");
        addLog(`Drank Starlight: Full HP/MP, +8 Max MP & received ${vial.name}!`, "heal");
        prop.used = true;
      } else if (choice.effect === "shrine_aegis_def") {
        p.baseDef += 3;
        p.maxHp += 12;
        p.hp = Math.min(getPlayerStats().maxHp, p.hp + 12);
        const vial = rollRandomVial();
        giveOrDropItem(vial, p.x, p.y, { requireLeave: true });
        sfx.heal();
        addFloat(p.x, p.y - 0.4, `+3 DEF · ${vial.name}!`, "#facc15");
        addLog(`Shrine of Aegis blessed your armor (+3 DEF, +12 Max HP) & granted ${vial.name}!`, "loot");
        prop.used = true;
      } else if (choice.effect === "shrine_mana_regen" || choice.effect === "shrine_dash_mp") {
        p.bonusMpRegen = Math.min(4, (p.bonusMpRegen || 0) + 1);
        p.dashCdDiscount = Math.min(2.4, (p.dashCdDiscount || 0) + 0.45);
        sfx.levelUp();
        addFloat(p.x, p.y - 0.4, "+1 MP REGEN · -0.45s CD!", "#38bdf8");
        addLog(`Swiftness & Mana Blessing: +1 MP Regen per tick and -${p.dashCdDiscount.toFixed(2)}s Dash cooldown!`, "loot");
        prop.used = true;
      } else if (choice.effect === "shrine_relic") {
        const rel = grantRandomRelic(p);
        sfx.levelUp();
        if (rel) {
          addFloat(p.x, p.y - 0.4, `Relic: ${rel.name}!`, rel.color);
          addLog(`Claimed Relic [${rel.name}]: ${rel.desc}`, "loot");
        } else {
          p.baseAtk += 3;
          addLog("All Relics claimed — Shrine grants +3 ATK instead!", "loot");
        }
        prop.used = true;
      }
      if (prop.used) {
        prop.solid = false;
        const idx = s.level.props.indexOf(prop);
        if (idx >= 0) s.level.props.splice(idx, 1);
        const col = prop.shrineId === "blood" ? "#ef4444" : prop.shrineId === "aegis" ? "#facc15" : "#38bdf8";
        spawnBurst(prop.x + 0.5, prop.y + 0.5, col, 16, 1.15);
        spawnRing(prop.x + 0.5, prop.y + 0.5, 28, col, 0.35);
      }
      runtime.uiDirty = true;
      saveRun();
    });
    choicesEl.appendChild(btn);
  });

  const leaveShrineBtn = document.createElement("button");
  leaveShrineBtn.type = "button";
  leaveShrineBtn.className = "btn btn-secondary";
  leaveShrineBtn.textContent = "Leave Shrine (Close)";
  leaveShrineBtn.addEventListener("click", dismissShrine, { signal: storyDialogAbort.signal });
  choicesEl.appendChild(leaveShrineBtn);

  dlg.addEventListener("cancel", (e) => {
    e.preventDefault();
    dismissShrine();
  }, { signal: storyDialogAbort.signal });

  dlg.showModal();
}


export function openStoryDialog(npc) {
  const tpl = NPC_ENCOUNTERS[npc.id];
  if (!tpl) return;
  if (tpl.codexId) unlockCodex(tpl.codexId);

  const dlg = document.getElementById("story-dialog");
  document.getElementById("story-role").textContent = tpl.role;
  document.getElementById("story-dialog-title").textContent = tpl.speaker;
  document.getElementById("story-dialog-text").textContent = tpl.lines[0];

  storyPortraitCtx.clearRect(0, 0, 80, 80);
  storyPortraitCtx.imageSmoothingEnabled = false;
  drawSheetFrame(storyPortraitCtx, runtime.assets[tpl.sprite], 0, 4, 4, 72, 72);

  const choicesEl = document.getElementById("story-choices");
  choicesEl.innerHTML = "";
  if (storyDialogAbort) storyDialogAbort.abort();
  storyDialogAbort = new AbortController();
  let confirming = false;
  const dismissNpc = async () => {
    if (confirming) return;
    confirming = true;
    const confirmed = await openConfirmDialog({
      eyebrow: tpl.role || "Traveler",
      title: `Close ${tpl.speaker}?`,
      message: `Leaving without choosing a favor will cause ${tpl.speaker} to disappear from this floor. Do you want to close?`,
      confirmLabel: "Close & Depart",
      cancelLabel: "Stay",
    });
    confirming = false;
    if (!confirmed) return;
    npc.talked = true;
    const s = runtime.state;
    if (s?.level?.npcs) s.level.npcs = s.level.npcs.filter((n) => n !== npc);
    spawnBurst(npc.x + 0.5, npc.y + 0.5, "#94a3b8", 12, 1.0);
    addFloat(npc.x + 0.5, npc.y + 0.2, "Departed", "#94a3b8");
    addLog(`${tpl.speaker} departed into the shadows.`, "info");
    if (s) s.npcCooldown = 1.5;
    runtime.uiDirty = true;
    saveRun();
    storyDialogAbort?.abort();
    if (dlg.open) dlg.close("leave");
  };

  tpl.choices.forEach((choice, i) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "story-choice-card";
    if (i === 0) btn.autofocus = true;
    const cantAfford = Boolean(choice.cost && runtime.state.player.gold < choice.cost);
    btn.disabled = cantAfford;
    const subTxt = cantAfford ? `${choice.desc || ""} (Not enough Gold)` : (choice.desc || "");
    btn.innerHTML = `${choice.icon ? `<img src="${choice.icon}" alt="" />` : ""}<div class="story-choice-meta"><strong>${escapeHtml(choice.label)}</strong>${subTxt ? `<span>${escapeHtml(subTxt)}</span>` : ""}</div>`;
    btn.addEventListener("click", () => {
      storyDialogAbort?.abort();
      dlg.close("chosen");
      runtime.state.npcCooldown = 1.5;
      applyStoryChoice(choice, npc);
    });
    choicesEl.appendChild(btn);
  });

  const leaveBtn = document.createElement("button");
  leaveBtn.type = "button";
  leaveBtn.className = "btn btn-secondary";
  leaveBtn.textContent = "Farewell (Close)";
  leaveBtn.addEventListener("click", dismissNpc, { signal: storyDialogAbort.signal });
  choicesEl.appendChild(leaveBtn);

  dlg.addEventListener("cancel", (e) => {
    e.preventDefault();
    dismissNpc();
  }, { signal: storyDialogAbort.signal });

  dlg.showModal();
}


function applyStoryChoice(choice, npc) {
  const s = runtime.state;
  const p = s.player;
  const stats = getPlayerStats();
  if (choice.cost) p.gold -= choice.cost;

  switch (choice.effect) {
    case "full_heal":
      p.hp = stats.maxHp;
      p.mp = stats.maxMp;
      sfx.heal();
      addLog("Brother Galen's prayer restores you completely.", "heal");
      break;
    case "gift_potions":
      giveOrDropItem(ITEMS.health_potion, p.x, p.y, { requireLeave: true });
      giveOrDropItem(ITEMS.mana_potion, p.x, p.y, { requireLeave: true });
      sfx.loot();
      addLog("Received a Crimson Vial and Azure Vial.", "loot");
      break;
    case "buy_scroll":
      p.baseAtk += 2;
      sfx.levelUp();
      addLog("Lyra hands you a Scroll of Valor (+2 ATK).", "loot");
      break;
    case "mana_regen_boost":
    case "dash_mp_discount":
      p.bonusMpRegen = Math.min(4, (p.bonusMpRegen || 0) + 1);
      grantXP(15);
      sfx.levelUp();
      addFloat(p.x, p.y - 0.3, "+1 MP REGEN!", "#38bdf8");
      addLog("Lyra's Astral Meditation permanently boosted your Mana Regen (+1 MP/tick, +15 XP).", "story");
      break;
    case "buy_atk":
      p.baseAtk += 3;
      sfx.levelUp();
      addLog("Unit-09 sharpens your blade with foundry plasma (+3 ATK).", "loot");
      break;
    case "dash_cd_discount":
      p.dashCdDiscount = Math.min(2.4, (p.dashCdDiscount || 0) + 0.45);
      sfx.loot();
      giveOrDropItem(ITEMS.mana_potion, p.x, p.y, { requireLeave: true });
      addFloat(p.x, p.y - 0.3, "-0.45s DASH CD!", "#38bdf8");
      addLog(`Unit-09 calibrated thrusters (-0.45s Dash Cooldown) and gave you an Azure Vial.`, "loot");
      break;
    case "buy_aegis":
      sfx.loot();
      giveOrDropItem(ITEMS.aegis_shield, p.x, p.y, { requireLeave: true });
      addLog("Purchased the Gilded Aegis!", "loot");
      break;
    case "small_heal":
      healPlayer(18, "Shared a warm draught");
      p.mp = Math.min(stats.maxMp, p.mp + 10);
      sfx.heal();
      break;
    case "upgrade_inventory":
      p.maxInventory = getMaxInventory(p) + 1;
      sfx.levelUp();
      addFloat(p.x, p.y - 0.25, `+1 Max Inventory (${p.maxInventory})`, "#fde047");
      spawnBurst(p.x, p.y, "#fde047", 14);
      addLog(`Max inventory increased to ${p.maxInventory}.`, "loot");
      break;
  }
  npc.talked = true;
  s.level.npcs = s.level.npcs.filter((n) => n !== npc);
  runtime.uiDirty = true;
  saveRun();
}

export function openStairsDialog() {
  const dlg = document.getElementById("stairs-dialog");
  if (!dlg || dlg.open) return;
  keys.clear();
  touchMove.active = false;
  touchMove.x = 0;
  touchMove.y = 0;
  const nextFloor = runtime.state.floor + 1;
  document.getElementById("stairs-dialog-title").textContent = `Descend to Floor ${nextFloor}?`;
  document.getElementById("stairs-dialog-text").textContent =
    `You found the stairs down to Floor ${nextFloor}. Do you want to proceed now or keep exploring Floor ${runtime.state.floor}?`;
  dlg.showModal();
}


export function renderTitleSanctum() {
  const m = runtime.meta;
  const nameInput = document.getElementById("hero-name-input");
  if (nameInput && !nameInput.value.trim()) nameInput.value = m.heroName || "Sir Aldric";
  const diffSel = document.getElementById("difficulty-select");
  const curDiff = m.difficulty || "normal";
  if (diffSel) diffSel.value = curDiff;
  const diffCardsWrap = document.getElementById("difficulty-cards");
  if (diffCardsWrap) {
    const syncDiffCards = (val) => {
      if (diffSel) diffSel.value = val;
      for (const btn of diffCardsWrap.querySelectorAll(".difficulty-card")) {
        const active = (btn.dataset.diff || "normal") === val;
        btn.classList.toggle("active", active);
        btn.setAttribute("aria-checked", String(active));
      }
    };
    syncDiffCards(curDiff);
    if (!diffCardsWrap.dataset.bound) {
      diffCardsWrap.dataset.bound = "1";
      for (const btn of diffCardsWrap.querySelectorAll(".difficulty-card")) {
        btn.addEventListener("click", () => {
          const val = btn.dataset.diff || "normal";
          m.difficulty = val;
          saveMeta();
          syncDiffCards(val);
        });
      }
    }
  }
  document.getElementById("sanctum-shards").textContent = m.soulShards;

  const tabBlessings = document.getElementById("btn-sanctum-tab-blessings");
  const tabForge = document.getElementById("btn-sanctum-tab-forge");
  const paneBlessings = document.getElementById("sanctum-pane-blessings");
  const paneForge = document.getElementById("sanctum-pane-forge");
  const setSanctumTab = (tab) => {
    const isForge = tab === "forge";
    tabBlessings?.classList.toggle("active", !isForge);
    tabBlessings?.setAttribute("aria-selected", String(!isForge));
    tabForge?.classList.toggle("active", isForge);
    tabForge?.setAttribute("aria-selected", String(isForge));
    if (paneBlessings) paneBlessings.hidden = isForge;
    if (paneForge) paneForge.hidden = !isForge;
  };
  if (tabBlessings && !tabBlessings.dataset.bound) {
    tabBlessings.dataset.bound = "1";
    tabBlessings.addEventListener("click", () => setSanctumTab("blessings"));
  }
  if (tabForge && !tabForge.dataset.bound) {
    tabForge.dataset.bound = "1";
    tabForge.addEventListener("click", () => setSanctumTab("forge"));
  }

  const list = document.getElementById("meta-upgrades-list");
  list.innerHTML = "";
  for (const upg of META_UPGRADES) {
    const rank = m.upgrades[upg.id] || 0;
    const cost = upg.baseCost + rank * 2;
    const maxed = rank >= upg.maxRank;
    const card = document.createElement("div");
    card.className = "meta-card";
    card.innerHTML = `<strong>${upg.name} (${rank}/${upg.maxRank})</strong><span style="color:var(--muted)">${upg.desc}</span>`;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "btn btn-secondary";
    btn.textContent = maxed ? "Maxed" : `Bless (${cost} Shards)`;
    btn.disabled = maxed || m.soulShards < cost;
    btn.addEventListener("click", () => {
      m.soulShards -= cost;
      m.upgrades[upg.id] = rank + 1;
      saveMeta();
      sfx.levelUp();
      renderTitleSanctum();
      document.getElementById("soul-shards-count").textContent = m.soulShards;
    });
    card.appendChild(btn);
    list.appendChild(card);
  }

  const forgeList = document.getElementById("soul-forge-list");
  if (forgeList) {
    forgeList.innerHTML = "";
    for (const upg of SOUL_FORGE_UPGRADES) {
      const rank = m.soulForge?.[upg.id] || 0;
      const cost = upg.baseCost + rank * (upg.stepCost || 0);
      const maxed = rank >= upg.maxRank;
      const card = document.createElement("div");
      card.className = "meta-card";
      card.innerHTML = `<strong>${upg.name} (${rank}/${upg.maxRank})</strong><span style="color:var(--muted)">${upg.desc}</span>`;
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "btn btn-secondary";
      btn.textContent = maxed ? "Unlocked" : `Forge (${cost} Shards)`;
      btn.disabled = maxed || m.soulShards < cost;
      btn.addEventListener("click", () => {
        if (!m.soulForge) m.soulForge = {};
        m.soulShards -= cost;
        m.soulForge[upg.id] = rank + 1;
        saveMeta();
        sfx.levelUp();
        renderTitleSanctum();
        document.getElementById("soul-shards-count").textContent = m.soulShards;
      });
      card.appendChild(btn);
      forgeList.appendChild(card);
    }
  }
}

export function renderCodex(activeTab = "lore") {
  const m = runtime.meta;
  const el = document.getElementById("codex-entries");
  el.innerHTML = "";
  el.scrollTop = 0;

  for (const tabBtn of document.querySelectorAll(".codex-tab")) {
    tabBtn.classList.toggle("active", tabBtn.dataset.codexTab === activeTab);
  }

  if (activeTab === "lore") {
    for (const entry of LORE_CODEX) {
      const unlocked = m.unlockedCodex.includes(entry.id);
      const div = document.createElement("div");
      div.className = "codex-item";
      div.innerHTML = unlocked
        ? `<h4>${entry.title}</h4><p>${entry.text}</p>`
        : `<h4>??? (Undiscovered)</h4><p>Explore deeper floors and speak with allies to uncover this chronicle.</p>`;
      el.appendChild(div);
    }
  } else if (activeTab === "bestiary") {
    for (const tpl of Object.values(ENEMIES)) {
      const rec = m.bestiary?.[tpl.id] || { seen: 0, kills: 0 };
      const discovered = rec.seen > 0 || rec.kills > 0;
      const div = document.createElement("div");
      div.className = "codex-item";
      div.innerHTML = discovered
        ? `<h4>${tpl.name}${tpl.isBoss ? " (Boss)" : ""}</h4><p>${tpl.lore || ""}</p><p style="color:var(--accent);margin-top:4px">Slain: ${rec.kills} · Base HP: ${tpl.hp} · ATK: ${tpl.atk}</p>`
        : `<h4>???</h4><p>Encounter this foe in the dungeon to record it in the Bestiary.</p>`;
      el.appendChild(div);
    }
  } else {
    const history = m.runHistory || [];
    const summary = document.createElement("div");
    summary.className = "codex-item";
    summary.innerHTML = `
      <h4 style="margin:0 0 8px">Sanctum Records</h4>
      <div class="stat-grid" style="grid-template-columns:repeat(4,minmax(0,1fr));gap:8px">
        <div class="stat-pill" style="display:flex;justify-content:space-between;align-items:center"><span>Runs</span><strong>${history.length}</strong></div>
        <div class="stat-pill" style="display:flex;justify-content:space-between;align-items:center"><span>Victories</span><strong>${m.victories || 0}</strong></div>
        <div class="stat-pill" style="display:flex;justify-content:space-between;align-items:center"><span>Best Floor</span><strong>${m.bestFloor || 1}</strong></div>
        <div class="stat-pill" style="display:flex;justify-content:space-between;align-items:center"><span>Endless</span><strong>${m.endlessBestFloor || 0}</strong></div>
      </div>
    `;
    el.appendChild(summary);

    const activeRun = (runtime.state && !runtime.state.isPvp && !runtime.state.runEnded && runtime.state.startedByUser)
      ? runtime.state
      : loadSavedRun();
    if (activeRun && activeRun.player) {
      const ap = activeRun.player;
      const aCls = HERO_CLASSES[ap.heroClass === "paladin" ? "gilded" : ap.heroClass]?.name || "Gilded Knight";
      const secs = Math.floor(activeRun.elapsed || 0);
      const aTime = `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, "0")}`;
      const aCrown = (ap.crownShards || []).filter(Boolean).length;
      const aFloor = `${activeRun.floor || 1}${activeRun.isEndless ? " (Endless)" : " / 16"}`;
      const curDiv = document.createElement("div");
      curDiv.className = "codex-item";
      curDiv.style.borderColor = "#38bdf8";
      curDiv.innerHTML = `
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:6px">
          <h4 style="margin:0">${escapeHtml(ap.name || "Sir Aldric")} (${escapeHtml(aCls)} · Lv ${ap.level || 1}) — <span style="color:#38bdf8;font-weight:800">IN PROGRESS</span></h4>
          <span style="font-size:0.72rem;color:var(--muted)">${escapeHtml(String(activeRun.difficulty || "normal").toUpperCase())} · Current</span>
        </div>
        <div class="stat-grid" style="grid-template-columns:repeat(2,minmax(0,1fr));gap:6px">
          <div class="stat-pill" style="display:flex;justify-content:space-between;align-items:center"><span>Floor Reached</span><strong>${aFloor}</strong></div>
          <div class="stat-pill" style="display:flex;justify-content:space-between;align-items:center"><span>Enemies Slain</span><strong>${activeRun.kills || 0}</strong></div>
          <div class="stat-pill" style="display:flex;justify-content:space-between;align-items:center"><span>Time Survived</span><strong>${aTime}</strong></div>
          <div class="stat-pill" style="display:flex;justify-content:space-between;align-items:center"><span>Crown Shards</span><strong>${aCrown}/4</strong></div>
        </div>
      `;
      el.appendChild(curDiv);
    }

    if (history.length === 0 && !activeRun) {
      const empty = document.createElement("div");
      empty.className = "codex-item";
      empty.innerHTML = `<p>No completed expeditions recorded yet. Finish or fall in a run to record your history.</p>`;
      el.appendChild(empty);
    } else {
      for (const run of history) {
        const div = document.createElement("div");
        div.className = "codex-item";
        const statusBadge = run.victory
          ? `<span style="color:#4ade80;font-weight:800">VICTORY</span>`
          : run.abandoned
            ? `<span style="color:#fb923c;font-weight:800">ABANDONED</span>`
            : `<span style="color:#f87171;font-weight:800">FALLEN</span>`;
        const lvTxt = run.level ? ` · Lv ${run.level}` : "";
        const floorVal = `${run.floor}${run.isEndless ? " (Endless)" : " / 16"}`;
        const shardVal = run.shards ? `+${run.shards} Soul` : "0 Soul";
        const crownVal = run.crownShards != null ? ` · ${run.crownShards}/4 Crown` : "";
        div.innerHTML = `
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:6px">
            <h4 style="margin:0">${escapeHtml(run.heroName)} (${escapeHtml(run.heroClass)}${lvTxt}) — ${statusBadge}</h4>
            <span style="font-size:0.72rem;color:var(--muted)">${escapeHtml(String(run.difficulty || "normal").toUpperCase())} · ${run.date}</span>
          </div>
          <div class="stat-grid" style="grid-template-columns:repeat(2,minmax(0,1fr));gap:6px">
            <div class="stat-pill" style="display:flex;justify-content:space-between;align-items:center"><span>Floor Reached</span><strong>${floorVal}</strong></div>
            <div class="stat-pill" style="display:flex;justify-content:space-between;align-items:center"><span>Enemies Slain</span><strong>${run.kills}</strong></div>
            <div class="stat-pill" style="display:flex;justify-content:space-between;align-items:center"><span>Time Survived</span><strong>${run.time}</strong></div>
            <div class="stat-pill" style="display:flex;justify-content:space-between;align-items:center"><span>Shards Claimed</span><strong>${shardVal}${crownVal}</strong></div>
          </div>
        `;
        el.appendChild(div);
      }
    }
  }
}

export function renderPatchNotes() {
  const badge = document.getElementById("menu-version-badge");
  if (badge) badge.textContent = GAME_VERSION;

  const isUnread = !runtime.meta?.lastSeenPatchVersion || runtime.meta.lastSeenPatchVersion !== GAME_VERSION;
  const patchBtn = document.getElementById("menu-btn-patch-notes");
  const patchNewBadge = document.getElementById("menu-patch-new-badge");
  if (patchBtn) patchBtn.classList.toggle("has-new-patch", isUnread);
  if (patchNewBadge) patchNewBadge.hidden = !isUnread;

  const isHeroUnread = !runtime.meta?.lastSeenHeroPatchVersion || runtime.meta.lastSeenHeroPatchVersion !== GAME_VERSION;
  const heroBtn = document.getElementById("menu-btn-hero-updates");
  const heroNewBadge = document.getElementById("menu-hero-new-badge");
  if (heroBtn) heroBtn.classList.toggle("has-new-patch", isHeroUnread);
  if (heroNewBadge) heroNewBadge.hidden = !isHeroUnread;

  const recEl = document.getElementById("menu-records-strip");
  if (recEl && runtime.meta) {
    const bestFl = runtime.meta.bestFloor || 1;
    const wins = runtime.meta.victories || 0;
    const shards = runtime.meta.soulShards || 0;
    recEl.textContent = wins > 0 ? `Best Floor ${bestFl} · ${wins} Clear · ${shards} Shards` : `Best Floor ${bestFl} · ${shards} Shards`;
  }

  const latest = PATCH_NOTES[0];
  const patchTitle = document.getElementById("menu-patch-title");
  if (patchTitle && latest) {
    patchTitle.textContent = `Latest Update (${latest.version}) — ${latest.title}`;
  }
  const highlightsEl = document.getElementById("menu-patch-highlights");
  if (highlightsEl && latest) {
    highlightsEl.innerHTML = "";
    for (const line of latest.notes.slice(0, 3)) {
      const li = document.createElement("li");
      li.textContent = line;
      highlightsEl.appendChild(li);
    }
  }

  const listEl = document.getElementById("patch-notes-list");
  if (listEl) {
    listEl.innerHTML = "";
    const renderReleaseCard = (release) => {
      const iconsHtml = Array.isArray(release.icons) && release.icons.length
        ? `<div class="patch-icon-strip">${release.icons
            .map((ic) => `<div class="patch-icon-chip"><img src="${ic.src}" alt="${escapeHtml(ic.label)}" /><span>${escapeHtml(ic.label)}</span></div>`)
            .join("")}</div>`
        : "";
      const itemsHtml = release.notes.map((n) => {
        const lower = n.toLowerCase();
        const matchedSpell = SPELLS.find((sp) => lower.includes(sp.name.toLowerCase()));
        const matchedItem = !matchedSpell ? Object.values(ITEMS).find((it) => it?.name && it.icon && lower.includes(it.name.toLowerCase())) : null;
        const iconSrc = matchedSpell?.icon || matchedItem?.icon;
        const iconAlt = matchedSpell?.name || matchedItem?.name || "";
        if (iconSrc) {
          return `<li class="hero-patch-note-row"><img src="${iconSrc}" class="hero-patch-skill-icon" alt="${escapeHtml(iconAlt)}" /><span>${n}</span></li>`;
        }
        return `<li>${n}</li>`;
      }).join("");
      return `<div class="codex-item"><h4>${release.version} — ${release.title}</h4>${iconsHtml}<ul class="menu-patch-list">${itemsHtml}</ul></div>`;
    };

    const betaReleases = PATCH_NOTES.filter((r) => !/alpha/i.test(r.version));
    const alphaReleases = PATCH_NOTES.filter((r) => /alpha/i.test(r.version));

    if (betaReleases.length > 0) {
      const betaDet = document.createElement("details");
      betaDet.className = "patch-accordion";
      betaDet.open = true;
      betaDet.innerHTML = `<summary>BETA (${betaReleases.length} updates)</summary><div class="patch-accordion-body">${betaReleases.map(renderReleaseCard).join("")}</div>`;
      listEl.appendChild(betaDet);
    }

    if (alphaReleases.length > 0) {
      const alphaDet = document.createElement("details");
      alphaDet.className = "patch-accordion patch-accordion-alpha";
      alphaDet.innerHTML = `<summary>ALPHA (${alphaReleases.length} builds)</summary><div class="patch-accordion-body">${alphaReleases.map(renderReleaseCard).join("")}</div>`;
      listEl.appendChild(alphaDet);
    }
  }

  const heroListEl = document.getElementById("hero-updates-list");
  if (heroListEl) {
    heroListEl.innerHTML = HERO_PATCH_NOTES.map((rel) => {
      const itemsHtml = rel.notes.map((n) => {
        const lower = n.toLowerCase();
        const matchedSpell = SPELLS.find((sp) => lower.includes(sp.name.toLowerCase()));
        if (matchedSpell?.icon) {
          return `<li class="hero-patch-note-row"><img src="${matchedSpell.icon}" class="hero-patch-skill-icon" alt="${escapeHtml(matchedSpell.name)}" /><span>${n}</span></li>`;
        }
        return `<li>${n}</li>`;
      }).join("");
      return `<div class="codex-item"><h4>${rel.version} — ${rel.title}</h4><ul class="menu-patch-list">${itemsHtml}</ul></div>`;
    }).join("");
  }
}

export function markHeroUpdatesSeen() {
  if (!runtime.meta) return;
  if (runtime.meta.lastSeenHeroPatchVersion !== GAME_VERSION) {
    runtime.meta.lastSeenHeroPatchVersion = GAME_VERSION;
    saveMeta();
  }
  renderPatchNotes();
}

export function markPatchNotesSeen() {
  if (!runtime.meta) return;
  if (runtime.meta.lastSeenPatchVersion !== GAME_VERSION) {
    runtime.meta.lastSeenPatchVersion = GAME_VERSION;
    saveMeta();
  }
  renderPatchNotes();
}

export function openHeroDialog(onSelectHero, onBack = null) {
  const dlg = document.getElementById("hero-dialog");
  const mageBtn = document.getElementById("btn-hero-mage");
  const gildedBtn = document.getElementById("btn-hero-gilded");
  const rangerBtn = document.getElementById("btn-hero-ranger");
  const reaverBtn = document.getElementById("btn-hero-reaver");
  const prevCardBtn = document.getElementById("btn-hero-prev");
  const nextCardBtn = document.getElementById("btn-hero-next-card");
  const randomBtn = document.getElementById("btn-hero-random");
  const nextBtn = document.getElementById("btn-hero-next");
  const backBtn = document.getElementById("btn-hero-back");

  const mageCtx = document.getElementById("hero-preview-mage")?.getContext("2d");
  const gildedCtx = document.getElementById("hero-preview-gilded")?.getContext("2d");
  const rangerCtx = document.getElementById("hero-preview-ranger")?.getContext("2d");
  const reaverCtx = document.getElementById("hero-preview-reaver")?.getContext("2d");

  const heroOrder = ["mage", "gilded", "ranger", "reaver"];
  const heroBtns = { mage: mageBtn, gilded: gildedBtn, ranger: rangerBtn, reaver: reaverBtn };
  let selectedHero = "reaver"; // Spotlight the NEW v1.4.0 hero in center on open
  const attackFlash = { mage: 0, gilded: 0, ranger: 0, reaver: 0 };
  let frame = 0;
  let lastTick = performance.now();
  let rafId = 0;

  function drawPreview(pCtx, prefix, isSel, now) {
    if (!pCtx) return;
    pCtx.clearRect(0, 0, 72, 72);
    pCtx.imageSmoothingEnabled = false;
    if (isSel) {
      pCtx.save();
      pCtx.strokeStyle = `rgba(250, 204, 21, ${0.55 + Math.sin(now * 0.008) * 0.25})`;
      pCtx.lineWidth = 2;
      pCtx.beginPath();
      pCtx.arc(36, 40, 28, 0, Math.PI * 2);
      pCtx.stroke();
      pCtx.restore();
    }
    let sheet = runtime.assets[`${prefix}_idle`];
    if (attackFlash[prefix] > 0) sheet = runtime.assets[`${prefix}_attack`] || sheet;
    else if (isSel) sheet = runtime.assets[`${prefix}_walk`] || sheet;
    if (sheet) {
      drawSheetFrame(pCtx, sheet, frame, 4, 4, 64, 64);
    }
  }

  function tickPreview(now) {
    if (!dlg.open) return;
    if (now - lastTick >= 110) {
      lastTick = now;
      frame = (frame + 1) % 24;
      if (attackFlash.mage > 0) attackFlash.mage -= 1;
      if (attackFlash.gilded > 0) attackFlash.gilded -= 1;
      if (attackFlash.ranger > 0) attackFlash.ranger -= 1;
      if (attackFlash.reaver > 0) attackFlash.reaver -= 1;
    }
    drawPreview(mageCtx, "mage", selectedHero === "mage", now);
    drawPreview(gildedCtx, "gilded", selectedHero === "gilded", now);
    drawPreview(rangerCtx, "ranger", selectedHero === "ranger", now);
    drawPreview(reaverCtx, "reaver", selectedHero === "reaver", now);
    rafId = requestAnimationFrame(tickPreview);
  }

  function updateSelection() {
    const centerIdx = Math.max(0, heroOrder.indexOf(selectedHero));
    const n = heroOrder.length;
    heroOrder.forEach((id, idx) => {
      const btn = heroBtns[id];
      if (!btn) return;
      let diff = idx - centerIdx;
      if (diff > n / 2) diff -= n;
      if (diff < -n / 2) diff += n;
      // Break 4-card tie (+2/-2) cleanly so both left and right wings stay balanced
      if (diff === 2 && centerIdx >= 2) diff = -2;
      btn.dataset.offset = String(diff);
      btn.classList.toggle("selected", selectedHero === id);
    });
    nextBtn.disabled = !selectedHero;
  }

  function focusHero(id) {
    selectedHero = id;
    attackFlash[id] = 5;
    frame = 0;
    if (id === "mage") sfx.magicOrb();
    else if (id === "ranger") sfx.arrow();
    else sfx.slash();
    updateSelection();
  }

  function stepCarousel(dir) {
    const cur = Math.max(0, heroOrder.indexOf(selectedHero));
    const next = (cur + dir + heroOrder.length) % heroOrder.length;
    focusHero(heroOrder[next]);
  }

  if (mageBtn) mageBtn.onclick = () => focusHero("mage");
  gildedBtn.onclick = () => focusHero("gilded");
  if (rangerBtn) rangerBtn.onclick = () => focusHero("ranger");
  if (reaverBtn) reaverBtn.onclick = () => focusHero("reaver");
  if (prevCardBtn) prevCardBtn.onclick = () => stepCarousel(-1);
  if (nextCardBtn) nextCardBtn.onclick = () => stepCarousel(1);
  if (randomBtn) {
    randomBtn.onclick = () => {
      const pool = heroOrder.filter((h) => h !== selectedHero);
      focusHero(pool[Math.floor(Math.random() * pool.length)] || "reaver");
    };
  }

  const onKeyNav = (ev) => {
    if (!dlg.open) return;
    if (ev.key === "ArrowLeft") { ev.preventDefault(); stepCarousel(-1); }
    else if (ev.key === "ArrowRight") { ev.preventDefault(); stepCarousel(1); }
  };
  document.addEventListener("keydown", onKeyNav);

  nextBtn.onclick = () => {
    if (!selectedHero) return;
    document.removeEventListener("keydown", onKeyNav);
    cancelAnimationFrame(rafId);
    dlg.close("next");
    onSelectHero(selectedHero);
  };
  backBtn.onclick = () => {
    document.removeEventListener("keydown", onKeyNav);
    cancelAnimationFrame(rafId);
    dlg.close("back");
    if (onBack) onBack();
    else document.getElementById("title-dialog").showModal();
  };
  dlg.addEventListener("close", () => {
    document.removeEventListener("keydown", onKeyNav);
    if (rafId) cancelAnimationFrame(rafId);
  }, { once: true });

  updateSelection();
  dlg.showModal();
  rafId = requestAnimationFrame(tickPreview);
}

export function openLoadoutDialog(onConfirm, onBack, initialLoadout = null, heroClass = "gilded") {
  const dlg = document.getElementById("loadout-dialog");
  if (!dlg) return;
  const slotLists = [
    document.getElementById("loadout-slot1-list"),
    document.getElementById("loadout-slot2-list"),
    document.getElementById("loadout-slot3-list"),
    document.getElementById("loadout-ult-list"),
  ];
  const badge = document.getElementById("loadout-count-badge");
  const confirmBtn = document.getElementById("btn-loadout-confirm");
  const cancelBtn = document.getElementById("btn-loadout-cancel");

  const resolvedClass = heroClass === "paladin" ? "gilded" : (heroClass || "gilded");
  const classSpells = SPELLS.filter((s) => !s.legacy && s.heroClass === resolvedClass);
  const slotPools = [1, 2, 3, 4].map((slotNum) => classSpells.filter((s) => s.slot === slotNum));
  const defaults = CLASS_DEFAULT_LOADOUTS[resolvedClass] || DEFAULT_LOADOUT;

  const selectedSlots = slotPools.map((pool, idx) => {
    const fromInit = Array.isArray(initialLoadout)
      ? pool.find((sp) => sp.id === initialLoadout[idx] || initialLoadout.includes(sp.id))
      : null;
    if (fromInit) return fromInit.id;
    const fromDef = pool.find((sp) => sp.id === defaults[idx]);
    return (fromDef || pool[0])?.id || null;
  });

  function renderLoadout() {
    const readyCount = selectedSlots.filter(Boolean).length;
    badge.textContent = `${readyCount}/4 Slots Ready`;
    confirmBtn.disabled = readyCount !== 4;

    slotPools.forEach((pool, idx) => {
      const container = slotLists[idx];
      if (!container) return;
      container.innerHTML = "";
      const isUltSlot = idx === 3;
      for (const sp of pool) {
        const isSel = selectedSlots[idx] === sp.id;
        const card = document.createElement("button");
        card.type = "button";
        card.className = `loadout-card ${isUltSlot ? "ult " : ""}${isSel ? "selected" : ""}`;
        card.innerHTML = `<img src="${sp.icon}" alt="" /><div class="loadout-card-body"><strong>${sp.name}${isUltSlot ? " (ULT)" : ""} · ${sp.mpCost} MP</strong><span>${sp.desc}</span></div>`;
        card.addEventListener("click", () => {
          selectedSlots[idx] = sp.id;
          renderLoadout();
        });
        container.appendChild(card);
      }
    });
  }

  confirmBtn.onclick = () => {
    if (selectedSlots.some((id) => !id)) return;
    dlg.close("confirm");
    onConfirm([...selectedSlots]);
  };
  cancelBtn.onclick = () => {
    dlg.close("cancel");
    if (onBack) onBack();
    else document.getElementById("title-dialog").showModal();
  };

  renderLoadout();
  dlg.showModal();
}


export { openPvpDialog } from "./pvpLobby.js";

// Wire hooks
combatHooks.openSkillDialog = openSkillDialog;
uiHooks.useShortcut = useShortcut;
uiHooks.useInventoryItem = useInventoryItem;
uiHooks.openItemActionDialog = openItemActionDialog;
uiHooks.openEquippedActionDialog = openEquippedActionDialog;
uiHooks.openConfirmDialog = openConfirmDialog;
worldHooks.openStairsDialog = openStairsDialog;
worldHooks.openShopDialog = openShopDialog;
worldHooks.openStoryDialog = openStoryDialog;
worldHooks.openShrineDialog = openShrineDialog;
worldHooks.openForgeDialog = openForgeDialog;
