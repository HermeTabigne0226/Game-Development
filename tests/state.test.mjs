import { describe, it, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { installDomStub } from "./helpers/dom-stub.mjs";

installDomStub();

const {
  runtime,
  getActiveSetBonuses,
  getItemRarityEffect,
  getPlayerStats,
  isItemAllowedForClass,
  isBetterEquipmentItem,
} = await import("../src/state.js");
const { EQUIPMENT_SETS } = await import("../src/data.js");

function makeTestPlayer(overrides = {}) {
  return {
    heroClass: "gilded",
    level: 1,
    xp: 0,
    xpToNext: 20,
    hp: 60,
    maxHp: 60,
    mp: 30,
    maxMp: 30,
    baseAtk: 10,
    baseDef: 5,
    baseCrit: 10,
    gold: 0,
    relics: [],
    equipment: {},
    ...overrides,
  };
}

describe("state.js — Equipment, Set Bonuses & Player Stats", () => {
  beforeEach(() => {
    runtime.state = {
      isPvp: false,
      player: makeTestPlayer(),
      level: { enemies: [] },
    };
  });

  it("getItemRarityEffect returns null for common/uncommon and slot-based effects for rare+", () => {
    assert.equal(getItemRarityEffect({ slot: "armor", rarity: "common" }), null);
    assert.equal(getItemRarityEffect({ slot: "armor", rarity: "uncommon" }), null);

    const armorLeg = getItemRarityEffect({ slot: "armor", rarity: "legendary" });
    assert.equal(armorLeg.kind, "dmgReduce");
    assert.equal(armorLeg.value, 14);

    const helmetUnique = getItemRarityEffect({ slot: "helmet", rarity: "unique" });
    assert.equal(helmetUnique.kind, "flatBlock");
    assert.equal(helmetUnique.value, 4);

    const bootsRare = getItemRarityEffect({ slot: "boots", rarity: "rare" });
    assert.equal(bootsRare.kind, "dodge");
    assert.equal(bootsRare.value, 6);

    const shieldLeg = getItemRarityEffect({ slot: "subweapon", subType: "shield", rarity: "legendary" });
    assert.equal(shieldLeg.kind, "thorns");
    assert.equal(shieldLeg.value, 30);

    const mageWeapon = getItemRarityEffect({ slot: "weapon", weaponType: "wand", rarity: "rare" }, "mage");
    assert.equal(mageWeapon.kind, "burn");
    assert.equal(mageWeapon.dmg, 3);

    const knightWeapon = getItemRarityEffect({ slot: "weapon", weaponType: "sword", rarity: "unique" }, "gilded");
    assert.equal(knightWeapon.kind, "bleed");
    assert.equal(knightWeapon.dmg, 5);
  });

  it("getActiveSetBonuses activates 2pc and 4pc tiers and collects passives", () => {
    const setIds = Object.keys(EQUIPMENT_SETS);
    assert.ok(setIds.length > 0, "EQUIPMENT_SETS should not be empty");
    const firstSetId = setIds[0];
    const setDef = EQUIPMENT_SETS[firstSetId];

    const p2 = makeTestPlayer({
      equipment: {
        weapon: { slot: "weapon", setId: firstSetId },
        armor: { slot: "armor", setId: firstSetId },
      },
    });
    const res2 = getActiveSetBonuses(p2);
    assert.equal(res2.counts[firstSetId], 2);
    assert.equal(res2.activeLabels.length, 1);

    const p4 = makeTestPlayer({
      equipment: {
        weapon: { slot: "weapon", setId: firstSetId },
        armor: { slot: "armor", setId: firstSetId },
        helmet: { slot: "helmet", setId: firstSetId },
        boots: { slot: "boots", setId: firstSetId },
      },
    });
    const res4 = getActiveSetBonuses(p4);
    assert.equal(res4.counts[firstSetId], 4);
    const fourPc = setDef.bonuses.find((b) => b.count === 4);
    if (fourPc?.passiveId) {
      assert.ok(res4.passives.has(fourPc.passiveId));
    }
  });

  it("getPlayerStats sums gear, enforces caps, and applies greedy_idol + PvP crit cap", () => {
    const p = makeTestPlayer({
      heroClass: "gilded",
      baseAtk: 10,
      baseDef: 5,
      baseCrit: 50,
      gold: 1500, // greedy_idol caps at +10 ATK
      relics: ["greedy_idol"],
      equipment: {
        weapon: { slot: "weapon", atk: 8, crit: 20, rarity: "legendary" },
        boots: { slot: "boots", def: 2, speed: 0.2, rarity: "legendary" },
        armor: { slot: "armor", def: 6, maxHp: 20, rarity: "legendary" },
      },
    });

    const statsPve = getPlayerStats(p);
    // 10 base + 8 weapon + 10 greedy_idol = 28
    assert.equal(statsPve.atk, 28);
    // 5 base + 2 boots + 6 armor = 13
    assert.equal(statsPve.def, 13);
    // PvE crit cap is 55
    assert.equal(statsPve.crit, 55);
    assert.equal(statsPve.maxHp, 80);
    // Boots add +0.55 implicit + 0.2 item speed on top of 4.5 base
    assert.ok(Math.abs(statsPve.moveSpeed - (4.5 + 0.55 + 0.2)) < 1e-6);
    assert.equal(statsPve.dmgReducePct, 14);
    assert.equal(statsPve.dodgePct, 15);
    assert.equal(statsPve.onHitEffects.length, 1);

    runtime.state.isPvp = true;
    const statsPvp = getPlayerStats(p);
    // 50 + 20 = 70, allowed up to PvP crit cap 75
    assert.equal(statsPvp.crit, 70);
  });

  it("isItemAllowedForClass allows accessories for all classes and restricts class weapons", () => {
    const ring = { slot: "ring", heroClass: "mage", atk: 3 };
    const necklace = { slot: "necklace", heroClass: "ranger", mp: 5 };
    assert.equal(isItemAllowedForClass(ring, "gilded"), true);
    assert.equal(isItemAllowedForClass(necklace, "gilded"), true);

    const bow = { slot: "weapon", weaponType: "bow", heroClass: "ranger" };
    assert.equal(isItemAllowedForClass(bow, "ranger"), true);
    assert.equal(isItemAllowedForClass(bow, "mage"), false);
    assert.equal(isItemAllowedForClass(bow, "reaver"), false);

    const sword = { slot: "weapon", weaponType: "melee" };
    assert.equal(isItemAllowedForClass(sword, "reaver"), false);
    assert.equal(isItemAllowedForClass(sword, "gilded"), true);

    const scythe = { slot: "weapon", weaponType: "melee", heroClass: "reaver", setId: "reaver" };
    assert.equal(isItemAllowedForClass(scythe, "reaver"), true);
    assert.equal(isItemAllowedForClass(scythe, "gilded"), false);

    const shield = { slot: "subweapon", subType: "shield" };
    assert.equal(isItemAllowedForClass(shield, "gilded"), true);
    assert.equal(isItemAllowedForClass(shield, "reaver"), false);
  });

  it("isBetterEquipmentItem detects strict upgrades over equipped slot", () => {
    const p = makeTestPlayer({
      heroClass: "gilded",
      equipment: {
        weapon: { slot: "weapon", atk: 5, def: 0, crit: 0, rarity: "common" },
      },
    });
    const betterSword = { slot: "weapon", weaponType: "sword", atk: 12, def: 1, crit: 4, rarity: "rare" };
    const worseSword = { slot: "weapon", weaponType: "sword", atk: 2, def: 0, crit: 0, rarity: "common" };
    assert.equal(isBetterEquipmentItem(betterSword, p), true);
    assert.equal(isBetterEquipmentItem(worseSword, p), false);
  });
});
