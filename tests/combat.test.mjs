import { describe, it, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { installDomStub } from "./helpers/dom-stub.mjs";

installDomStub();

const { runtime } = await import("../src/state.js");
const { damageEnemy, hurtPlayer, grantXP } = await import("../src/combat.js");

function resetCombatState(playerOverrides = {}, stateOverrides = {}) {
  runtime.meta = {
    codexUnlocked: {},
    bestiary: {},
    totalKills: 0,
    totalGold: 0,
    totalRuns: 0,
    bestFloor: 1,
    upgrades: {},
    soulForge: {},
    history: [],
  };
  runtime.state = {
    isPvp: false,
    runEnded: false,
    dyingTimer: 0,
    floor: 1,
    difficulty: "normal",
    shake: 0,
    spellCooldowns: {},
    floats: [],
    floatingTexts: [],
    particles: [],
    rings: [],
    decals: [],
    vfxAnims: [],
    log: [],
    kills: 0,
    damageDealt: 0,
    player: {
      heroClass: "gilded",
      level: 1,
      xp: 0,
      xpNext: 20,
      hp: 100,
      maxHp: 100,
      mp: 40,
      maxMp: 40,
      baseAtk: 15,
      baseDef: 10,
      baseCrit: 10,
      x: 5,
      y: 5,
      kbX: 0,
      kbY: 0,
      iFrames: 0,
      gold: 0,
      relics: [],
      equipment: {},
      skillPoints: 0,
      ...playerOverrides,
    },
    level: {
      enemies: [],
      props: [],
      groundItems: [],
      tiles: [],
    },
    ...stateOverrides,
  };
}

describe("combat.js — Damage, Passives, Mitigation & Leveling", () => {
  beforeEach(() => {
    resetCombatState();
  });

  it("damageEnemy reduces enemy HP, applies sunder DEF penalty, and frost_core relic bonus", () => {
    const enemy = {
      id: "goblin_1",
      name: "Goblin",
      hp: 100,
      maxHp: 100,
      def: 10,
      x: 6,
      y: 5,
      kbX: 0,
      kbY: 0,
      chilled: 0,
      sunderTimer: 0,
    };
    runtime.state.level.enemies.push(enemy);

    // Raw 30 vs 10 DEF
    damageEnemy(enemy, 30, false, "strike", 0, 0, { noOnHit: true });
    const hpAfterNormal = enemy.hp;
    assert.ok(hpAfterNormal < 100 && hpAfterNormal > 70, `Expected DEF mitigation, got hp=${hpAfterNormal}`);

    // Now apply chilled + frost_core (+20% dmg) and sunderTimer (-35% DEF)
    enemy.hp = 100;
    enemy.chilled = 2.0;
    enemy.sunderTimer = 2.0;
    runtime.state.player.relics = ["frost_core"];

    damageEnemy(enemy, 30, false, "strike", 0, 0, { noOnHit: true });
    const dmgNormal = 100 - hpAfterNormal;
    const dmgBoosted = 100 - enemy.hp;
    assert.ok(dmgBoosted > dmgNormal, `Expected frost_core + sunder (${dmgBoosted}) > normal (${dmgNormal})`);
  });

  it("Clockwork Sentinel frontal shield reduces frontal single-target hits to 0.4x unless bypassed/AoE", () => {
    const sentinel = {
      id: "sentinel_1",
      name: "Clockwork Sentinel",
      role: "shielded",
      facingLeft: true,
      hp: 200,
      maxHp: 200,
      def: 0,
      x: 8, // player is at x=5 (left of sentinel, which is facingLeft=true -> frontal!)
      y: 5,
      kbX: 0,
      kbY: 0,
    };
    runtime.state.level.enemies.push(sentinel);

    damageEnemy(sentinel, 50, false, "strike", 0, 0, { noOnHit: true });
    const frontalDmg = 200 - sentinel.hp;
    assert.equal(frontalDmg, 20); // 50 * 0.4 = 20

    sentinel.hp = 200;
    damageEnemy(sentinel, 50, false, "aoe", 0, 0, { isAoe: true, noOnHit: true });
    const aoeDmg = 200 - sentinel.hp;
    assert.equal(aoeDmg, 50); // AoE bypasses frontal shield
  });

  it("Malakor Dark Mending channel is interrupted on crit or canInterrupt", () => {
    const malakor = {
      id: "void_king",
      name: "Malakor",
      isBoss: true,
      hp: 300,
      maxHp: 300,
      def: 0,
      x: 6,
      y: 5,
      kbX: 0,
      kbY: 0,
      bossAction: { type: "dark_mend" },
      stunTimer: 0,
    };
    runtime.state.level.enemies.push(malakor);

    damageEnemy(malakor, 20, true, "Holy Smite", 0, 0, { noOnHit: true });
    assert.equal(malakor.bossAction, null);
    assert.ok(malakor.stunTimer >= 1.2);
  });

  it("hurtPlayer applies DEF, flatBlock, armor dmgReduce, iFrames, and triggers Heart of Bastion below 40% HP", () => {
    runtime.state.player.hp = 45;
    runtime.state.player.maxHp = 100;
    runtime.state.player.relics = ["aegis_heart"];
    runtime.state.player.equipment = {
      armor: { slot: "armor", def: 5, rarity: "legendary" }, // -14% incoming dmg
      helmet: { slot: "helmet", def: 0, rarity: "legendary" }, // +7 flat block
    };

    hurtPlayer(30, "Goblin", 0, 0);
    assert.ok(runtime.state.player.hp < 45, "Player should take at least 1 damage");
    assert.ok(runtime.state.player.iFrames > 0, "iFrames should be set after taking damage");
    assert.equal(runtime.state.player.tempDef, 8, "Heart of Bastion should grant +8 tempDef below 40% HP");

    const hpAfterFirstHit = runtime.state.player.hp;
    // Second hit while iFrames > 0 should be ignored
    hurtPlayer(30, "Goblin", 0, 0);
    assert.equal(runtime.state.player.hp, hpAfterFirstHit);
  });

  it("grantXP levels up player and respects the Level 30 cap", () => {
    runtime.state.player.level = 29;
    runtime.state.player.xp = 0;
    runtime.state.player.xpNext = 50;

    grantXP(60);
    assert.equal(runtime.state.player.level, 30);

    // Further XP at Level 30 must not exceed Level 30
    grantXP(5000);
    assert.equal(runtime.state.player.level, 30);
  });

  it("Crimson Reaver Sanguine Reap deals AoE damage and heals player", async () => {
    const { castSpell } = await import("../src/combat.js");
    runtime.state.player.heroClass = "reaver";
    runtime.state.player.hp = 50;
    runtime.state.player.maxHp = 100;
    runtime.state.player.mp = 40;
    runtime.state.player.maxMp = 40;
    runtime.state.player.skillRanks = { sanguine_reap: 1 };
    runtime.state.slashes = [];
    const enemy = {
      id: "goblin_reap",
      name: "Goblin",
      hp: 100,
      maxHp: 100,
      def: 0,
      x: 6.2,
      y: 5,
      kbX: 0,
      kbY: 0,
    };
    runtime.state.level.enemies.push(enemy);
    runtime.state.player.aimAngle = 0;

    castSpell("sanguine_reap");
    assert.ok(enemy.hp < 100, "Sanguine Reap should damage nearby enemy");
    assert.ok(runtime.state.player.hp > 50, "Sanguine Reap should heal Reaver on hit");
  });

  it("Crimson Reaver Blood Magic consumes remaining MP + HP when out of MP", async () => {
    const { castSpell } = await import("../src/combat.js");
    runtime.state.player.heroClass = "reaver";
    runtime.state.player.hp = 60;
    runtime.state.player.maxHp = 100;
    runtime.state.player.mp = 3;
    runtime.state.player.maxMp = 20;
    runtime.state.player.skillRanks = { feast_of_the_warlock: 1 }; // costs 13 MP -> 3 MP + 10 HP

    castSpell("feast_of_the_warlock");
    assert.equal(runtime.state.player.mp, 0, "Remaining MP should be consumed");
    assert.equal(runtime.state.player.hp, 50, "Should spend 10 HP via Blood Magic when 10 MP short");
    assert.ok(runtime.state.player.feastWarlock, "Should trigger Feast of the Warlock via Blood Magic");
  });
});
