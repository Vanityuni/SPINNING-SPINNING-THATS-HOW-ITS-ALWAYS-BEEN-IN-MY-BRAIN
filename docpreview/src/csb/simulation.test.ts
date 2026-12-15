import test from 'node:test';
import assert from 'node:assert/strict';
import CSB from './index';

test('CSB.U utility functions work accurately', () => {
  const U = CSB.U;
  assert.equal(U.clamp(15, 0, 10), 10);
  assert.equal(U.clamp(-3, 0, 10), 0);
  assert.equal(U.lerp(10, 20, 0.25), 12.5);
  assert.equal(U.dist({ x: 0, y: 0 }, { x: 3, y: 4 }), 5);
  assert.ok(Math.abs(U.angDiff(Math.PI * 0.9, -Math.PI * 0.9) - -Math.PI * 0.2) < 1e-6);
  assert.equal(U.esc('<a & "b">'), '&lt;a &amp; &quot;b&quot;&gt;');
  assert.deepEqual(U.clone({ a: 1, b: [2] }), { a: 1, b: [2] });
});

test('CSB.Persistence migrates legacy/partial saves safely and validates imports', () => {
  const migrated = CSB.Persistence.migrate({
    settings: { simSpeed: 2, formEvery: 3 },
    characters: [{ defId: 'sonic', name: 'SonicTest', level: 4 }],
  });
  assert.equal(migrated.version, 1);
  assert.equal(migrated.settings.simSpeed, 2);
  assert.equal(migrated.settings.formEvery, 3);
  assert.equal(migrated.settings.expRewards.win, 40);
  assert.equal(migrated.characters.length, 1);
  assert.equal(migrated.characters[0].level, 4);
  assert.ok(migrated.characters[0].memory.long.opponents);
  assert.throws(() => CSB.Persistence.importText('not json'));
});

test('CSB.Progression preserves permanent base-form growth across transformation unlocks', () => {
  const def = CSB.Characters.defs.sonic;
  const settings = Object.assign({}, CSB.defaultSettings, { formEvery: 2, growthMult: 1 });
  const sonic = CSB.Characters.createCharacter('sonic', { name: 'Sonic', level: 1, settings });

  const lv1Base = CSB.Progression.computeBaseStats(sonic, def, settings);
  assert.deepEqual(sonic.unlockedForms, ['base']);

  // Award enough EXP to reach Level 2 (unlocks Super Sonic)
  CSB.Progression.awardExp(sonic, 'win', 3, settings, def);
  assert.ok(sonic.level >= 2);
  assert.ok(sonic.unlockedForms.includes('super'));

  const lv2Base = CSB.Progression.computeBaseStats(sonic, def, settings);
  assert.ok(lv2Base.speed > lv1Base.speed);

  // Level up to Level 5 (unlocks Werehog at 4, and Base continues growing at 3 & 5)
  while (sonic.level < 5) {
    CSB.Progression.awardExp(sonic, 'win', 2, settings, def);
  }
  assert.ok(sonic.unlockedForms.includes('werehog'));

  const lv5Base = CSB.Progression.computeBaseStats(sonic, def, settings);
  const lv5Super = CSB.Progression.computeFormStats(sonic, def, 'super', settings);
  assert.ok(lv5Base.speed > lv2Base.speed, 'Base Sonic keeps growing at levels 3, 4, 5');
  assert.ok(lv5Super.speed > lv5Base.speed, 'Super Sonic stacks multipliers on top of permanent base growth');

  // Verify Sonic's 12 moves remain intact in map format
  assert.equal(Object.keys(def.moves).length, 12);
  assert.equal(def.moves.jab.dmg, 7);
  assert.equal(def.moves.spin_dash.recover, 0.5);
});

test('CSB.Memory grows confidence gradually and adapts move rates per opponent', () => {
  const s = CSB.defaultSettings;
  const sonic = CSB.Characters.createCharacter('sonic', { id: 'c_sonic', name: 'Sonic', settings: s });
  const titan = CSB.Characters.createCharacter('titan', { id: 'c_titan', name: 'Titan', settings: s });
  const volt = CSB.Characters.createCharacter('volt', { id: 'c_volt', name: 'Volt', settings: s });

  assert.equal(CSB.Memory.knowledge(sonic, titan), 0);

  CSB.Memory.recordTellObservation(sonic, titan, 'fist_overhead', { windup: 0.54, reach: 96 }, 1);
  const info1 = CSB.Memory.tellInfo(sonic, titan, 'fist_overhead');
  assert.ok(info1.conf > 0 && info1.conf < 0.6, 'Single observation should not yield full certainty');

  for (let i = 0; i < 6; i++) {
    CSB.Memory.recordTellObservation(sonic, titan, 'fist_overhead', { windup: 0.54, reach: 96 }, 1);
  }
  const infoMany = CSB.Memory.tellInfo(sonic, titan, 'fist_overhead');
  assert.ok(infoMany.conf > info1.conf && infoMany.conf > 0.9);
  assert.equal(CSB.Memory.knowledge(sonic, volt), 0, 'Unseen opponent must remain unknown');

  // Record Spin Dash failing repeatedly against Titan
  for (let i = 0; i < 4; i++) {
    CSB.Memory.recordMyMove(sonic, titan, 'spin_dash', 'evaded', 1);
  }
  const prof = CSB.Memory.moveProfile(sonic, titan, 'spin_dash');
  assert.ok(prof.evadeRate > 0.7);
  assert.ok(prof.rate < 0.4);
});

test('Arena combat & AI simulate complete multi-fighter matches without NaN or stuck state', () => {
  const settings = CSB.U.clone(CSB.defaultSettings);
  const mgr = CSB.Characters.createManager(settings);
  // Enable 3 fighters (Sonic vs Titan & Volt) to test simultaneous multi-fighter AI
  const chars = mgr.all();
  chars[2].active = true; // Volt
  const arena = new CSB.Arena(settings, mgr);
  arena.startFight();

  assert.equal(arena.fighters.length, 3);
  assert.equal(arena.fightActive, true);

  // Simulate up to 60 seconds of combat at 30Hz
  const dt = 1 / 30;
  for (let i = 0; i < 60 * 30 && !arena.ended; i++) {
    arena.step(dt);
  }

  for (const f of arena.fighters) {
    assert.ok(Number.isFinite(f.x) && Number.isFinite(f.y), `${f.name} coordinates finite`);
    assert.ok(Number.isFinite(f.hp) && Number.isFinite(f.stamina), `${f.name} vitals finite`);
    assert.ok(f.ai.debug.intention.length > 0, `${f.name} AI produced tactical intention`);
  }

  // Verify EXP was earned during combat
  const totalExpEarned = arena.fighters.reduce((sum: number, f: any) => sum + f.c.totalExp, 0);
  assert.ok(totalExpEarned > 0, 'Fighters should earn EXP from combat actions and new opponents');

  // Verify rematch resets cleanly and retains memory
  arena.rematch();
  assert.equal(arena.ended, false);
  assert.equal(arena.fightActive, true);
  assert.equal(arena.fighters[0].hp, arena.fighters[0].maxHp);
});

test('Level 1 AI makes smart tactical decisions (threat evasion, recovery punish, obstacle awareness)', () => {
  const settings = CSB.U.clone(CSB.defaultSettings);
  const mgr = CSB.Characters.createManager(settings);
  const titanChar = mgr.all().find((c: any) => c.defId === 'titan');
  assert.ok(titanChar);
  titanChar.active = true;

  const arena = new CSB.Arena(settings, mgr);
  arena.obstacles = [];
  arena.startFight();

  const sonic = arena.fighters.find((f: any) => f.def.id === 'sonic');
  const titan = arena.fighters.find((f: any) => f.def.id === 'titan');
  assert.ok(sonic && titan);

  // Place Titan directly in front of Sonic on stage floor winding up Seismic Slam
  sonic.x = 300;
  sonic.y = arena.groundY - sonic.radius;
  titan.x = 340;
  titan.y = arena.groundY - titan.radius;
  titan.face = Math.PI;
  arena.beginAttack(titan, 'seismic_slam', sonic);

  sonic.ai.decide();
  assert.ok(
    sonic.ai.debug.intention === 'Evade' ||
      sonic.ai.debug.intention === 'Block' ||
      sonic.ai.debug.intention === 'Interrupt' ||
      sonic.ai.debug.intention === 'Jump Evade',
    `Expected defensive or interrupt reaction to imminent Seismic Slam, got ${sonic.ai.debug.intention}`
  );

  // Now put Titan in recover right next to Sonic with no incoming threat
  titan.state = 'recover';
  titan.act = { move: titan.def.moves.seismic_slam, t: 0.05 };
  sonic.state = 'idle';
  sonic.stamina = sonic.st.maxStamina;
  sonic.cd = { dodge: 0, burst: 0, jump: 0 };
  sonic.ai.decide();
  assert.ok(
    sonic.intent.mode === 'attack',
    `Expected Sonic to punish recovering opponent, got ${sonic.ai.debug.intention}`
  );
});

test('Transformations activate with sufficient energy and revert cleanly without losing base stats', () => {
  const settings = CSB.U.clone(CSB.defaultSettings);
  const mgr = CSB.Characters.createManager(settings);
  const sonicChar = mgr.all().find((c: any) => c.defId === 'sonic');
  sonicChar.level = 4; // unlocks Super (Lv 2) and Werehog (Lv 4)
  CSB.Progression.syncUnlocks(sonicChar, CSB.Characters.defs.sonic, settings);

  const arena = new CSB.Arena(settings, mgr);
  arena.startFight();
  const sonic = arena.fighters.find((f: any) => f.def.id === 'sonic');
  const baseSpeed = sonic.st.moveSpeed;

  sonic.energy = 85;
  assert.equal(arena.beginTransform(sonic, 'super'), true);
  // Step past transform duration
  for (let i = 0; i < 20; i++) arena.step(0.03);
  assert.equal(sonic.formId, 'super');
  assert.ok(sonic.st.moveSpeed > baseSpeed);

  // Drain energy to 0 -> reverts cleanly to base while keeping Lv 4 permanent stats
  sonic.energy = 0.01;
  arena.step(0.05);
  assert.equal(sonic.formId, 'base');
  assert.equal(sonic.st.moveSpeed, baseSpeed);
});

test('Goku spawns with aggressive rushdown profile and 5 unlockable Saiyan forms', () => {
  const settings = CSB.U.clone(CSB.defaultSettings);
  const def = CSB.Characters.defs.goku;
  assert.ok(def);
  assert.ok(def.personality.aggression >= 0.88, 'Goku must be highly aggressive');
  assert.equal(def.forms.length, 5);
  assert.deepEqual(
    def.forms.map((f: any) => f.id),
    ['base', 'kaioken', 'ssj', 'ssjg', 'ssb']
  );

  const gokuChar = CSB.Characters.createCharacter('goku', { name: 'Goku', level: 8, settings });
  CSB.Progression.syncUnlocks(gokuChar, def, settings);
  assert.deepEqual(gokuChar.unlockedForms, ['base', 'kaioken', 'ssj', 'ssjg', 'ssb']);

  const mgr = CSB.Characters.createManager(settings);
  const arena = new CSB.Arena(settings, mgr);
  arena.startFight();
  const activeNames = arena.fighters.map((f: any) => f.def.id);
  assert.deepEqual(activeNames, ['sonic', 'goku']);

  // Verify legacy pre-Goku save automatically gets Goku inserted and activated
  const legacySave = [
    CSB.Characters.createCharacter('sonic', { id: 'char_sonic_prime', name: 'Sonic', team: 'A', level: 3, settings }),
    CSB.Characters.createCharacter('titan', { id: 'char_titan_prime', name: 'Titan', team: 'B', level: 1, settings }),
  ];
  const legacyMgr = CSB.Characters.createManager(settings, legacySave);
  legacyMgr.ensureGokuInArena();
  assert.ok(legacyMgr.all().some((c: any) => c.defId === 'goku'), 'Legacy roster receives Goku');
  assert.deepEqual(
    legacyMgr.list().map((c: any) => c.defId),
    ['sonic', 'goku']
  );
});

test('2D side-view physics handles jumping, gravity, and one-way platforms', () => {
  const settings = CSB.U.clone(CSB.defaultSettings);
  const mgr = CSB.Characters.createManager(settings);
  const arena = new CSB.Arena(settings, mgr);
  arena.startFight();

  const sonic = arena.fighters.find((f: any) => f.def.id === 'sonic');
  const goku = arena.fighters.find((f: any) => f.def.id === 'goku');
  assert.equal(sonic.grounded, true);
  assert.equal(sonic.y, arena.groundY - sonic.radius);

  // Jump over center platform and fall back onto it
  sonic.x = 500;
  sonic.y = 260;
  sonic.grounded = false;
  sonic.vy = 20;
  goku.x = 900;
  sonic.ai = null;
  goku.ai = null;

  for (let i = 0; i < 20; i++) arena.step(1 / 60);
  const centerPlat = arena.obstacles[1];
  assert.equal(sonic.grounded, true);
  assert.equal(sonic.y, centerPlat.y - sonic.radius);

  // Jump from ground moves fighter upward then gravity returns to groundY
  arena.obstacles = [];
  sonic.y = arena.groundY - sonic.radius;
  sonic.grounded = true;
  sonic.cd.jump = 0;
  assert.equal(arena.beginJump(sonic, 0, 1), true);
  assert.equal(sonic.grounded, false);
  assert.ok(sonic.vy < -400);

  for (let i = 0; i < 80; i++) arena.step(1 / 60);
  assert.equal(sonic.grounded, true);
  assert.equal(sonic.y, arena.groundY - sonic.radius);
});

test('Launcher air combos & Combo Hiccup Burst reversals work accurately', () => {
  const settings = CSB.U.clone(CSB.defaultSettings);
  const mgr = CSB.Characters.createManager(settings);
  const arena = new CSB.Arena(settings, mgr);
  arena.obstacles = [];
  arena.startFight();

  const goku = arena.fighters.find((f: any) => f.def.id === 'goku');
  const sonic = arena.fighters.find((f: any) => f.def.id === 'sonic');
  goku.ai = null;
  sonic.ai = null;

  goku.x = 460;
  goku.y = arena.groundY - goku.radius;
  sonic.x = 500;
  sonic.y = arena.groundY - sonic.radius;

  // Goku lands Rising Dragon launcher -> launches Sonic airborne
  assert.equal(arena.beginAttack(goku, 'rising_upper', sonic), true);
  for (let i = 0; i < 17; i++) arena.step(1 / 60);
  assert.equal(sonic.grounded, false);
  assert.ok(sonic.y < arena.groundY - sonic.radius - 10, 'Target should be airborne after launcher');
  assert.equal(goku.comboCount, 1);

  // Chain into Vanish Strike mid-combo to connect an air juggle hit
  goku.stamina = goku.st.maxStamina;
  assert.equal(arena.beginAttack(goku, 'vanish_strike', sonic), true);
  for (let i = 0; i < 18; i++) arena.step(1 / 60);
  assert.ok(goku.comboCount >= 2, `Expected air combo >= 2, got ${goku.comboCount}`);
  assert.ok(goku.matchStats.airHits >= 1, 'Air combo should increment airHits');

  // Now simulate a Combo Hiccup opening on Sonic (2+ hits taken and hiccupWindow > 0)
  sonic.comboHitsTaken = 2;
  sonic.hiccupWindow = 0.45;
  sonic.hiccupAttackerId = goku.id;
  sonic.cd.burst = 0;
  const burstBefore = sonic.burst;

  // Place Goku within reversal shockwave range
  goku.x = sonic.x + 48;
  goku.y = sonic.y;

  assert.equal(arena.beginBurst(sonic, true), true);
  assert.equal(sonic.matchStats.hiccupFlips, 1);
  assert.equal(sonic.state, 'idle');
  assert.ok(sonic.counterT > 0.5, 'Hiccup Flip grants counter-attack window');
  assert.ok(sonic.burst >= burstBefore, 'Hiccup Flip does not spend 80 Burst meter');
  assert.equal(goku.state, 'hurt', 'Hiccup Flip shockwave reverses attacker into hurt state');

  // Also test regular Combo Burst spending 80 meter
  goku.burst = 90;
  goku.cd.burst = 0;
  goku.comboHitsTaken = 3;
  goku.state = 'hurt';
  goku.hiccupWindow = 0;
  assert.equal(arena.beginBurst(goku, false), true);
  assert.equal(Math.round(goku.burst), 10);
});


