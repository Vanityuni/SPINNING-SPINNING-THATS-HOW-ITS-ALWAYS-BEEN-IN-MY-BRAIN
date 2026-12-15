// character manager.js
(function (CSB) {
  const U = CSB.U,
    P = CSB.Progression;

  const mv = (o) =>
    Object.assign(
      {
        kind: 'melee',
        reach: 30,
        radius: 22,
        stagger: 0.22,
        knock: 80,
        cost: 4,
        lunge: 0,
        turn: 0,
        minRange: 0,
        active: 0.1,
        projSpeed: 0,
        projLife: 0,
        airUsable: true,
        launcherVy: 0,
        airFollowVy: 0,
        meteorVy: 0,
        cancelInto: [],
        beam: false,
      },
      o
    );

  const toMap = (arr) => {
    const m = {};
    arr.forEach((x) => (m[x.id] = mv(x)));
    return m;
  };

  const defs = {};

  // ---------- SONIC ----------
  defs.sonic = {
    id: 'sonic',
    name: 'Sonic',
    role: 'Speedster Tactician',
    color: '#2f6bff',
    baseStats: {
      speed: 16,
      acceleration: 14,
      reaction: 12,
      proficiency: 8,
      evasion: 14,
      endurance: 7,
      precision: 10,
      technique: 10,
      adaptability: 11,
    },
    growth: {
      speed: 0.5,
      acceleration: 0.4,
      reaction: 0.45,
      proficiency: 0.4,
      evasion: 0.4,
      endurance: 0.4,
      precision: 0.4,
      technique: 0.45,
      adaptability: 0.3,
    },
    personality: {
      aggression: 0.65,
      patience: 0.35,
      confidence: 0.85,
      caution: 0.35,
      riskTolerance: 0.7,
      curiosity: 0.75,
      adaptability: 0.7,
      persistence: 0.6,
      protectiveness: 0.8,
      unpredictability: 0.6,
    },
    intel: { foresight: 0.55, noise: 0.12, vision: 650, learning: 1 },
    moves: toMap([
      { id: 'jab', name: 'Jab', tell: 'quick_punch', dmg: 7, reach: 30, radius: 24, windup: 0.11, active: 0.08, recover: 0.18, stagger: 0.24, knock: 52, cost: 3, cancelInto: ['kick', 'spin_slash', 'homing', 'spin_dash', 'heavy_swipe', 'flash_strike'] },
      { id: 'kick', name: 'Kick', tell: 'leg_cock', dmg: 10, reach: 38, radius: 26, windup: 0.18, active: 0.11, recover: 0.26, stagger: 0.34, knock: 85, launcherVy: -520, airFollowVy: -420, cost: 5, cancelInto: ['jab', 'spin_slash', 'homing', 'flash_strike', 'chaos_blast'] },
      { id: 'spin_slash', name: 'Spin Slash', tell: 'spin_up', kind: 'aoe', dmg: 9, reach: 0, radius: 56, windup: 0.15, active: 0.18, recover: 0.28, stagger: 0.28, knock: 120, launcherVy: -220, cost: 6, cancelInto: ['homing', 'spin_dash', 'chaos_blast', 'chaos_burst'] },
      { id: 'spin_dash', name: 'Spin Dash', tell: 'curl_rev', kind: 'charge', dmg: 14, reach: 12, radius: 26, windup: 0.36, active: 0.3, recover: 0.5, lunge: 560, stagger: 0.35, knock: 185, cost: 10, minRange: 95, cancelInto: ['kick', 'homing'] },
      { id: 'homing', name: 'Homing Attack', tell: 'air_lock', kind: 'homing', dmg: 12, reach: 10, radius: 28, windup: 0.16, active: 0.28, recover: 0.34, lunge: 560, turn: 7, stagger: 0.34, knock: 120, launcherVy: -180, cost: 8, minRange: 55, cancelInto: ['jab', 'kick', 'spin_slash', 'flash_strike', 'chaos_blast'] },
      { id: 'chaos_blast', name: 'Chaos Blast', tell: 'charge_palm', kind: 'projectile', dmg: 15, radius: 16, windup: 0.28, active: 0.08, recover: 0.32, projSpeed: 640, projLife: 0.9, stagger: 0.3, knock: 120, cost: 12, minRange: 105 },
      { id: 'flash_strike', name: 'Flash Strike', tell: 'golden_flash', kind: 'charge', dmg: 18, reach: 14, radius: 28, windup: 0.13, active: 0.24, recover: 0.3, lunge: 880, stagger: 0.36, knock: 170, launcherVy: -260, cost: 12, minRange: 75, cancelInto: ['kick', 'homing', 'chaos_burst', 'prism_beam'] },
      { id: 'prism_beam', name: 'Prism Beam', tell: 'prism_charge', kind: 'projectile', beam: true, dmg: 22, radius: 22, windup: 0.38, active: 0.1, recover: 0.38, projSpeed: 820, projLife: 1.0, stagger: 0.4, knock: 180, cost: 16, minRange: 125 },
      { id: 'chaos_burst', name: 'Chaos Burst', tell: 'chaos_gather', kind: 'aoe', dmg: 26, radius: 115, windup: 0.32, active: 0.2, recover: 0.42, stagger: 0.5, knock: 260, launcherVy: -360, cost: 18 },
      { id: 'heavy_swipe', name: 'Heavy Swipe', tell: 'claw_raise', dmg: 20, reach: 52, radius: 34, windup: 0.3, active: 0.14, recover: 0.42, stagger: 0.4, knock: 190, launcherVy: -340, cost: 8, cancelInto: ['ground_pound', 'claw_rush'] },
      { id: 'ground_pound', name: 'Ground Pound', tell: 'beast_slam', kind: 'aoe', dmg: 22, radius: 85, windup: 0.44, active: 0.15, recover: 0.5, stagger: 0.5, knock: 240, meteorVy: 460, cost: 12 },
      { id: 'claw_rush', name: 'Claw Rush', tell: 'beast_crouch', kind: 'charge', dmg: 17, reach: 40, radius: 32, windup: 0.28, active: 0.32, recover: 0.46, lunge: 440, stagger: 0.4, knock: 200, cost: 10, minRange: 80, cancelInto: ['heavy_swipe', 'ground_pound'] },
    ]),
    forms: [
      {
        id: 'base',
        name: 'Base Sonic',
        color: '#2f6bff',
        accent: '#60a5fa',
        statMult: {},
        hpMult: 1,
        drain: 0,
        enterEnergy: 0,
        noStaggerBonus: 0,
        tacticalRole: 'skirmisher',
        moves: ['jab', 'kick', 'spin_slash', 'spin_dash', 'homing'],
      },
      {
        id: 'super',
        name: 'Super Sonic',
        color: '#f5c518',
        accent: '#fef08a',
        statMult: {
          speed: 1.35,
          acceleration: 1.3,
          reaction: 1.25,
          proficiency: 1.35,
          evasion: 1.25,
          precision: 1.2,
          technique: 1.35,
        },
        hpMult: 1.15,
        drain: 4.5,
        enterEnergy: 45,
        noStaggerBonus: 0.08,
        tacticalRole: 'hyper_offense',
        moves: ['jab', 'kick', 'spin_slash', 'spin_dash', 'homing', 'chaos_blast', 'flash_strike', 'chaos_burst'],
      },
      {
        id: 'werehog',
        name: 'Werehog Sonic',
        color: '#243b6b',
        accent: '#a855f7',
        statMult: {
          speed: 0.78,
          acceleration: 0.85,
          proficiency: 1.55,
          evasion: 0.78,
          endurance: 1.6,
          technique: 1.1,
        },
        hpMult: 1.45,
        drain: 3.0,
        enterEnergy: 35,
        noStaggerBonus: 0.25,
        tacticalRole: 'bruiser_armor',
        moves: ['jab', 'spin_slash', 'heavy_swipe', 'ground_pound', 'claw_rush'],
      },
      {
        id: 'hyper',
        name: 'Hyper Sonic',
        color: '#e2f4ff',
        accent: '#38bdf8',
        statMult: {
          speed: 1.6,
          acceleration: 1.5,
          reaction: 1.45,
          proficiency: 1.55,
          evasion: 1.45,
          endurance: 1.2,
          precision: 1.35,
          technique: 1.55,
          adaptability: 1.3,
        },
        hpMult: 1.25,
        drain: 7.0,
        enterEnergy: 75,
        noStaggerBonus: 0.14,
        tacticalRole: 'overdrive_apex',
        moves: ['jab', 'spin_slash', 'homing', 'chaos_blast', 'flash_strike', 'prism_beam', 'chaos_burst'],
      },
    ],
  };

  // ---------- GOKU ----------
  defs.goku = {
    id: 'goku',
    name: 'Goku',
    role: 'Aggressive Saiyan Martial Artist',
    color: '#f97316',
    baseStats: {
      speed: 15,
      acceleration: 14,
      reaction: 13,
      proficiency: 14,
      evasion: 12,
      endurance: 12,
      precision: 11,
      technique: 13,
      adaptability: 11,
    },
    growth: {
      speed: 0.45,
      acceleration: 0.4,
      reaction: 0.45,
      proficiency: 0.52,
      evasion: 0.38,
      endurance: 0.45,
      precision: 0.42,
      technique: 0.48,
      adaptability: 0.36,
    },
    personality: {
      aggression: 0.92,
      patience: 0.22,
      confidence: 0.9,
      caution: 0.18,
      riskTolerance: 0.84,
      curiosity: 0.65,
      adaptability: 0.78,
      persistence: 0.88,
      protectiveness: 0.72,
      unpredictability: 0.68,
    },
    intel: { foresight: 0.6, noise: 0.1, vision: 690, learning: 1.05 },
    moves: toMap([
      {
        id: 'quick_jab',
        name: 'Quick Jab',
        tell: 'goku_jab',
        dmg: 7,
        reach: 32,
        radius: 24,
        windup: 0.1,
        active: 0.08,
        recover: 0.16,
        stagger: 0.24,
        knock: 48,
        cost: 3,
        cancelInto: ['dragon_kick', 'rising_upper', 'vanish_strike', 'kaioken_rush', 'kamehameha'],
      },
      {
        id: 'dragon_kick',
        name: 'Dragon Kick',
        tell: 'roundhouse_snap',
        dmg: 11,
        reach: 42,
        radius: 26,
        windup: 0.16,
        active: 0.1,
        recover: 0.22,
        stagger: 0.32,
        knock: 105,
        cost: 5,
        cancelInto: ['rising_upper', 'vanish_strike', 'meteor_smash', 'kamehameha', 'dragon_burst'],
      },
      {
        id: 'rising_upper',
        name: 'Rising Dragon',
        tell: 'dragon_launcher',
        dmg: 12,
        reach: 36,
        radius: 26,
        windup: 0.15,
        active: 0.12,
        recover: 0.24,
        stagger: 0.4,
        knock: 68,
        launcherVy: -570,
        airFollowVy: -440,
        cost: 6,
        cancelInto: ['quick_jab', 'dragon_kick', 'vanish_strike', 'meteor_smash'],
      },
      {
        id: 'meteor_smash',
        name: 'Meteor Smash',
        tell: 'overhead_hammer',
        dmg: 16,
        reach: 38,
        radius: 28,
        windup: 0.21,
        active: 0.12,
        recover: 0.28,
        stagger: 0.42,
        knock: 170,
        meteorVy: 520,
        cost: 8,
        cancelInto: ['vanish_strike', 'kamehameha'],
      },
      {
        id: 'vanish_strike',
        name: 'Vanish Strike',
        tell: 'instant_step',
        kind: 'homing',
        dmg: 14,
        reach: 14,
        radius: 28,
        windup: 0.14,
        active: 0.26,
        recover: 0.26,
        lunge: 650,
        turn: 7.5,
        stagger: 0.34,
        knock: 120,
        launcherVy: -190,
        cost: 9,
        minRange: 60,
        cancelInto: ['quick_jab', 'dragon_kick', 'rising_upper', 'meteor_smash', 'kamehameha'],
      },
      {
        id: 'kaioken_rush',
        name: 'Kaioken Rush',
        tell: 'crimson_surge',
        kind: 'charge',
        dmg: 18,
        reach: 18,
        radius: 28,
        windup: 0.19,
        active: 0.28,
        recover: 0.3,
        lunge: 740,
        stagger: 0.38,
        knock: 185,
        launcherVy: -240,
        cost: 11,
        minRange: 75,
        cancelInto: ['rising_upper', 'meteor_smash', 'kamehameha'],
      },
      {
        id: 'kamehameha',
        name: 'Kamehameha',
        tell: 'kame_stance',
        kind: 'projectile',
        beam: true,
        dmg: 22,
        radius: 22,
        windup: 0.32,
        active: 0.12,
        recover: 0.34,
        projSpeed: 790,
        projLife: 0.95,
        stagger: 0.42,
        knock: 180,
        cost: 15,
        minRange: 100,
      },
      {
        id: 'god_fireball',
        name: 'God Bind Shot',
        tell: 'god_spark',
        kind: 'projectile',
        dmg: 17,
        radius: 18,
        windup: 0.23,
        active: 0.08,
        recover: 0.25,
        projSpeed: 730,
        projLife: 0.9,
        stagger: 0.34,
        knock: 130,
        cost: 11,
        minRange: 90,
      },
      {
        id: 'dragon_burst',
        name: 'Ki Eruption',
        tell: 'ki_eruption',
        kind: 'aoe',
        dmg: 25,
        reach: 0,
        radius: 112,
        windup: 0.28,
        active: 0.2,
        recover: 0.38,
        stagger: 0.5,
        knock: 260,
        launcherVy: -380,
        cost: 17,
      },
    ]),
    forms: [
      {
        id: 'base',
        name: 'Base Goku',
        color: '#f97316',
        accent: '#fdba74',
        statMult: {},
        hpMult: 1,
        drain: 0,
        enterEnergy: 0,
        noStaggerBonus: 0,
        tacticalRole: 'rushdown_striker',
        moves: ['quick_jab', 'dragon_kick', 'rising_upper', 'meteor_smash', 'vanish_strike', 'kamehameha'],
      },
      {
        id: 'kaioken',
        name: 'Kaioken Goku',
        color: '#ef4444',
        accent: '#fca5a5',
        statMult: {
          speed: 1.24,
          acceleration: 1.3,
          proficiency: 1.28,
          reaction: 1.2,
          technique: 1.2,
        },
        hpMult: 1.08,
        drain: 3.4,
        enterEnergy: 32,
        noStaggerBonus: 0.06,
        tacticalRole: 'hyper_rushdown',
        moves: ['quick_jab', 'dragon_kick', 'rising_upper', 'meteor_smash', 'vanish_strike', 'kaioken_rush', 'kamehameha'],
      },
      {
        id: 'ssj',
        name: 'Super Saiyan Goku',
        color: '#eab308',
        accent: '#fef08a',
        statMult: {
          speed: 1.34,
          acceleration: 1.32,
          proficiency: 1.4,
          reaction: 1.28,
          evasion: 1.24,
          technique: 1.35,
        },
        hpMult: 1.22,
        drain: 4.5,
        enterEnergy: 48,
        noStaggerBonus: 0.1,
        tacticalRole: 'saiyan_assault',
        moves: ['quick_jab', 'dragon_kick', 'rising_upper', 'meteor_smash', 'vanish_strike', 'kaioken_rush', 'kamehameha', 'dragon_burst'],
      },
      {
        id: 'ssjg',
        name: 'Super Saiyan God',
        color: '#f43f5e',
        accent: '#fecdd3',
        statMult: {
          speed: 1.46,
          acceleration: 1.4,
          reaction: 1.4,
          evasion: 1.38,
          proficiency: 1.45,
          precision: 1.35,
          endurance: 1.2,
          technique: 1.42,
        },
        hpMult: 1.3,
        drain: 5.6,
        enterEnergy: 64,
        noStaggerBonus: 0.12,
        tacticalRole: 'god_rushdown',
        moves: ['quick_jab', 'dragon_kick', 'rising_upper', 'meteor_smash', 'vanish_strike', 'god_fireball', 'kamehameha', 'dragon_burst'],
      },
      {
        id: 'ssb',
        name: 'Super Saiyan Blue',
        color: '#06b6d4',
        accent: '#67e8f9',
        statMult: {
          speed: 1.56,
          acceleration: 1.5,
          reaction: 1.48,
          proficiency: 1.58,
          evasion: 1.42,
          precision: 1.45,
          technique: 1.55,
          endurance: 1.25,
          adaptability: 1.3,
        },
        hpMult: 1.38,
        drain: 6.8,
        enterEnergy: 78,
        noStaggerBonus: 0.16,
        tacticalRole: 'blue_overdrive',
        moves: ['quick_jab', 'dragon_kick', 'rising_upper', 'meteor_smash', 'vanish_strike', 'kaioken_rush', 'god_fireball', 'kamehameha', 'dragon_burst'],
      },
    ],
  };

  // ---------- TITAN (Heavy Juggernaut Rival) ----------
  defs.titan = {
    id: 'titan',
    name: 'Titan',
    role: 'Heavy Juggernaut',
    color: '#dc4c46',
    baseStats: {
      speed: 9,
      acceleration: 8,
      reaction: 8,
      proficiency: 15,
      evasion: 7,
      endurance: 16,
      precision: 9,
      technique: 8,
      adaptability: 8,
    },
    growth: {
      speed: 0.25,
      acceleration: 0.25,
      reaction: 0.3,
      proficiency: 0.55,
      evasion: 0.2,
      endurance: 0.6,
      precision: 0.35,
      technique: 0.3,
      adaptability: 0.25,
    },
    personality: {
      aggression: 0.75,
      patience: 0.4,
      confidence: 0.8,
      caution: 0.25,
      riskTolerance: 0.78,
      curiosity: 0.4,
      adaptability: 0.5,
      persistence: 0.8,
      protectiveness: 0.65,
      unpredictability: 0.35,
    },
    intel: { foresight: 0.48, noise: 0.16, vision: 600, learning: 0.9 },
    moves: toMap([
      { id: 'heavy_knuckle', name: 'Heavy Knuckle', tell: 'shoulder_pull', dmg: 12, reach: 38, radius: 28, windup: 0.22, active: 0.1, recover: 0.28, stagger: 0.28, knock: 120, cost: 5, cancelInto: ['iron_lariat', 'seismic_slam', 'titan_charge'] },
      { id: 'iron_lariat', name: 'Iron Lariat', tell: 'arms_spread', kind: 'aoe', dmg: 16, reach: 0, radius: 66, windup: 0.28, active: 0.18, recover: 0.42, stagger: 0.36, knock: 190, launcherVy: -360, cost: 9 },
      { id: 'titan_charge', name: 'Bull Rush', tell: 'stomp_lean', kind: 'charge', dmg: 19, reach: 18, radius: 30, windup: 0.48, active: 0.34, recover: 0.56, lunge: 430, stagger: 0.42, knock: 240, cost: 11, minRange: 95 },
      { id: 'seismic_slam', name: 'Seismic Slam', tell: 'fist_overhead', kind: 'aoe', dmg: 25, reach: 0, radius: 96, windup: 0.54, active: 0.16, recover: 0.62, stagger: 0.55, knock: 280, launcherVy: -420, cost: 14 },
      { id: 'magma_boulder', name: 'Magma Toss', tell: 'earth_rip', kind: 'projectile', dmg: 17, radius: 20, windup: 0.42, active: 0.08, recover: 0.44, projSpeed: 480, projLife: 1.05, stagger: 0.35, knock: 170, cost: 12, minRange: 130 },
      { id: 'cataclysm', name: 'Cataclysm Burst', tell: 'core_flare', kind: 'aoe', dmg: 30, reach: 0, radius: 125, windup: 0.46, active: 0.22, recover: 0.55, stagger: 0.6, knock: 310, launcherVy: -440, cost: 20 },
    ]),
    forms: [
      {
        id: 'base',
        name: 'Base Titan',
        color: '#dc4c46',
        accent: '#fca5a5',
        statMult: {},
        hpMult: 1,
        drain: 0,
        enterEnergy: 0,
        noStaggerBonus: 0.1,
        tacticalRole: 'bruiser',
        moves: ['heavy_knuckle', 'iron_lariat', 'titan_charge', 'seismic_slam'],
      },
      {
        id: 'molten',
        name: 'Molten Titan',
        color: '#ea580c',
        accent: '#fdba74',
        statMult: { proficiency: 1.35, endurance: 1.35, speed: 1.12, reaction: 1.15 },
        hpMult: 1.25,
        drain: 4.0,
        enterEnergy: 45,
        noStaggerBonus: 0.25,
        tacticalRole: 'juggernaut',
        moves: ['heavy_knuckle', 'iron_lariat', 'titan_charge', 'seismic_slam', 'magma_boulder', 'cataclysm'],
      },
    ],
  };

  // ---------- VOLT (Agile Ranged Zoner) ----------
  defs.volt = {
    id: 'volt',
    name: 'Volt',
    role: 'Ranged Zoner',
    color: '#10b981',
    baseStats: {
      speed: 14,
      acceleration: 13,
      reaction: 13,
      proficiency: 10,
      evasion: 13,
      endurance: 8,
      precision: 15,
      technique: 14,
      adaptability: 12,
    },
    growth: {
      speed: 0.4,
      acceleration: 0.35,
      reaction: 0.45,
      proficiency: 0.4,
      evasion: 0.4,
      endurance: 0.3,
      precision: 0.55,
      technique: 0.5,
      adaptability: 0.4,
    },
    personality: {
      aggression: 0.42,
      patience: 0.72,
      confidence: 0.65,
      caution: 0.68,
      riskTolerance: 0.4,
      curiosity: 0.65,
      adaptability: 0.78,
      persistence: 0.55,
      protectiveness: 0.55,
      unpredictability: 0.52,
    },
    intel: { foresight: 0.64, noise: 0.1, vision: 740, learning: 1.05 },
    moves: toMap([
      { id: 'spark_jab', name: 'Spark Jab', tell: 'quick_snap', dmg: 6, reach: 30, radius: 20, windup: 0.12, active: 0.08, recover: 0.18, stagger: 0.18, knock: 75, cost: 3, cancelInto: ['repulse_kick', 'arc_shot', 'static_ring'] },
      { id: 'repulse_kick', name: 'Repulse Kick', tell: 'coil_kick', dmg: 9, reach: 38, radius: 26, windup: 0.18, active: 0.1, recover: 0.26, stagger: 0.25, knock: 165, launcherVy: -360, cost: 5, cancelInto: ['arc_shot', 'volt_lance'] },
      { id: 'arc_shot', name: 'Arc Shot', tell: 'finger_aim', kind: 'projectile', dmg: 11, radius: 14, windup: 0.22, active: 0.08, recover: 0.26, projSpeed: 680, projLife: 0.95, stagger: 0.22, knock: 95, cost: 7, minRange: 95 },
      { id: 'volt_lance', name: 'Volt Lance', tell: 'rail_charge', kind: 'projectile', beam: true, dmg: 18, radius: 18, windup: 0.38, active: 0.08, recover: 0.38, projSpeed: 860, projLife: 1.0, stagger: 0.36, knock: 160, cost: 14, minRange: 140 },
      { id: 'static_ring', name: 'Static Ring', tell: 'core_hum', kind: 'aoe', dmg: 12, reach: 0, radius: 68, windup: 0.2, active: 0.16, recover: 0.34, stagger: 0.3, knock: 185, launcherVy: -300, cost: 9 },
      { id: 'surge_dash', name: 'Surge Dash', tell: 'arc_crouch', kind: 'charge', dmg: 14, reach: 14, radius: 24, windup: 0.22, active: 0.24, recover: 0.34, lunge: 620, stagger: 0.28, knock: 150, cost: 10, minRange: 90 },
    ]),
    forms: [
      {
        id: 'base',
        name: 'Base Volt',
        color: '#10b981',
        accent: '#6ee7b7',
        statMult: {},
        hpMult: 1,
        drain: 0,
        enterEnergy: 0,
        noStaggerBonus: 0,
        tacticalRole: 'zoner',
        moves: ['spark_jab', 'repulse_kick', 'arc_shot', 'static_ring', 'volt_lance'],
      },
      {
        id: 'overcharge',
        name: 'Overcharge Volt',
        color: '#14b8a6',
        accent: '#a7f3d0',
        statMult: { speed: 1.25, precision: 1.35, technique: 1.4, reaction: 1.25, proficiency: 1.25 },
        hpMult: 1.15,
        drain: 4.5,
        enterEnergy: 45,
        noStaggerBonus: 0.08,
        tacticalRole: 'artillery',
        moves: ['spark_jab', 'repulse_kick', 'arc_shot', 'static_ring', 'volt_lance', 'surge_dash'],
      },
    ],
  };

  // ---------- SHADE (Counter-Striker Duelist) ----------
  defs.shade = {
    id: 'shade',
    name: 'Shade',
    role: 'Counter Duelist',
    color: '#a855f7',
    baseStats: {
      speed: 14,
      acceleration: 13,
      reaction: 16,
      proficiency: 11,
      evasion: 15,
      endurance: 9,
      precision: 13,
      technique: 12,
      adaptability: 14,
    },
    growth: {
      speed: 0.4,
      acceleration: 0.35,
      reaction: 0.55,
      proficiency: 0.45,
      evasion: 0.48,
      endurance: 0.35,
      precision: 0.45,
      technique: 0.45,
      adaptability: 0.5,
    },
    personality: {
      aggression: 0.48,
      patience: 0.78,
      confidence: 0.7,
      caution: 0.62,
      riskTolerance: 0.48,
      curiosity: 0.55,
      adaptability: 0.85,
      persistence: 0.62,
      protectiveness: 0.45,
      unpredictability: 0.65,
    },
    intel: { foresight: 0.72, noise: 0.08, vision: 680, learning: 1.15 },
    moves: toMap([
      { id: 'shadow_jab', name: 'Shadow Jab', tell: 'wrist_flick', dmg: 8, reach: 34, radius: 22, windup: 0.11, active: 0.08, recover: 0.18, stagger: 0.24, knock: 65, cost: 3, cancelInto: ['crescent_kick', 'eclipse_cut', 'blink_strike'] },
      { id: 'crescent_kick', name: 'Crescent Kick', tell: 'pivot_hip', dmg: 12, reach: 42, radius: 26, windup: 0.18, active: 0.11, recover: 0.26, stagger: 0.32, knock: 110, launcherVy: -480, airFollowVy: -380, cost: 5, cancelInto: ['blink_strike', 'phantom_flurry', 'eclipse_cut'] },
      { id: 'eclipse_cut', name: 'Eclipse Cut', tell: 'blade_draw', kind: 'aoe', dmg: 13, reach: 0, radius: 60, windup: 0.15, active: 0.16, recover: 0.28, stagger: 0.28, knock: 145, cost: 7, cancelInto: ['blink_strike', 'void_orb'] },
      { id: 'blink_strike', name: 'Blink Strike', tell: 'veil_fade', kind: 'homing', dmg: 15, reach: 14, radius: 26, windup: 0.18, active: 0.28, recover: 0.34, lunge: 600, turn: 6.5, stagger: 0.34, knock: 160, cost: 10, minRange: 70, cancelInto: ['crescent_kick', 'phantom_flurry'] },
      { id: 'void_orb', name: 'Void Orb', tell: 'sigil_open', kind: 'projectile', dmg: 14, radius: 17, windup: 0.28, active: 0.08, recover: 0.32, projSpeed: 540, projLife: 1.0, stagger: 0.3, knock: 110, cost: 11, minRange: 110 },
      { id: 'phantom_flurry', name: 'Phantom Rush', tell: 'stance_drop', kind: 'charge', dmg: 19, reach: 16, radius: 26, windup: 0.16, active: 0.26, recover: 0.34, lunge: 780, stagger: 0.35, knock: 180, launcherVy: -280, cost: 13, minRange: 95 },
    ]),
    forms: [
      {
        id: 'base',
        name: 'Base Shade',
        color: '#a855f7',
        accent: '#d8b4fe',
        statMult: {},
        hpMult: 1,
        drain: 0,
        enterEnergy: 0,
        noStaggerBonus: 0,
        tacticalRole: 'counter_duelist',
        moves: ['shadow_jab', 'crescent_kick', 'eclipse_cut', 'blink_strike', 'void_orb'],
      },
      {
        id: 'eclipse',
        name: 'Eclipse Shade',
        color: '#7e22ce',
        accent: '#f0abfc',
        statMult: { reaction: 1.35, evasion: 1.35, speed: 1.25, proficiency: 1.3, precision: 1.3 },
        hpMult: 1.15,
        drain: 4.5,
        enterEnergy: 45,
        noStaggerBonus: 0.1,
        tacticalRole: 'assassin',
        moves: ['shadow_jab', 'crescent_kick', 'eclipse_cut', 'blink_strike', 'void_orb', 'phantom_flurry'],
      },
    ],
  };

  function getForm(def, formId) {
    if (!def || !Array.isArray(def.forms) || !def.forms.length) return null;
    return def.forms.find((fm) => fm.id === formId) || def.forms[0];
  }

  function getFormMoves(def, formId) {
    if (!def || !def.moves) return [];
    const form = getForm(def, formId);
    const ids = form && Array.isArray(form.moves) ? form.moves : Object.keys(def.moves);
    return ids.map((id) => def.moves[id]).filter(Boolean);
  }

  function createCharacter(defId, opts = {}) {
    const def = defs[defId] || defs.sonic;
    const persBase = def.personality || {};
    let personality = opts.personality
      ? CSB.Personality.normalize(opts.personality)
      : CSB.Personality.jitter(persBase, opts.jitter ?? 0.05);
    if (opts.personalityBias) {
      personality = CSB.Personality.withBias(personality, opts.personalityBias);
    }

    const intel = Object.assign({}, def.intel || { foresight: 0.5, noise: 0.15, vision: 600, learning: 1 }, opts.intel || {});

    const c = {
      id: opts.id || U.uid(def.id),
      defId: def.id,
      name: opts.name || def.name,
      team: opts.team || 'A',
      color: opts.color || null,
      active: opts.active !== false,
      level: Math.max(1, Math.floor(Number(opts.level) || 1)),
      exp: Math.max(0, Number(opts.exp) || 0),
      totalExp: Math.max(0, Number(opts.totalExp) || 0),
      wins: 0,
      losses: 0,
      draws: 0,
      unlockedForms: ['base'],
      preferredForm: 'auto',
      permBonusStats: {},
      personality,
      intel,
      memory: CSB.Memory.newMemory(),
      encounterHistory: [],
      createdAt: Date.now(),
    };
    if (P && P.syncUnlocks) {
      P.syncUnlocks(c, def, opts.settings || CSB.defaultSettings);
    }
    return c;
  }

  class CharacterManager {
    constructor(settings, initialChars) {
      this.settings = settings || CSB.defaultSettings;
      this.chars = [];
      if (Array.isArray(initialChars) && initialChars.length) {
        this.load(initialChars);
      } else {
        this.seedDefaultRoster();
      }
    }

    seedDefaultRoster() {
      const sonic = createCharacter('sonic', {
        id: 'char_sonic_prime',
        name: 'Sonic',
        team: 'A',
        jitter: 0.02,
        settings: this.settings,
      });
      const goku = createCharacter('goku', {
        id: 'char_goku_prime',
        name: 'Goku',
        team: 'B',
        jitter: 0.02,
        settings: this.settings,
      });
      const titan = createCharacter('titan', {
        id: 'char_titan_prime',
        name: 'Titan',
        team: 'B',
        active: false,
        jitter: 0.03,
        settings: this.settings,
      });
      const volt = createCharacter('volt', {
        id: 'char_volt_prime',
        name: 'Volt',
        team: 'B',
        active: false,
        jitter: 0.03,
        settings: this.settings,
      });
      const shade = createCharacter('shade', {
        id: 'char_shade_prime',
        name: 'Shade',
        team: 'B',
        active: false,
        jitter: 0.03,
        settings: this.settings,
      });
      this.chars = [sonic, goku, titan, volt, shade];
    }

    list() {
      return this.chars.filter((c) => c.active !== false);
    }

    all() {
      return this.chars.slice();
    }

    get(id) {
      return this.chars.find((c) => c.id === id) || null;
    }

    add(defId, opts = {}) {
      const c = createCharacter(defId, Object.assign({ settings: this.settings }, opts));
      this.chars.push(c);
      return c;
    }

    remove(id) {
      this.chars = this.chars.filter((c) => c.id !== id);
    }

    setActive(id, active) {
      const c = this.get(id);
      if (c) c.active = Boolean(active);
    }

    setTeam(id, team) {
      const c = this.get(id);
      if (c) c.team = team;
    }

    ensureGokuInArena() {
      let goku = this.chars.find((c) => c.defId === 'goku');
      if (!goku) {
        goku = createCharacter('goku', {
          id: 'char_goku_prime',
          name: 'Goku',
          team: 'B',
          active: true,
          jitter: 0.02,
          settings: this.settings,
        });
        const sonicIdx = this.chars.findIndex((c) => c.defId === 'sonic');
        if (sonicIdx >= 0) this.chars.splice(sonicIdx + 1, 0, goku);
        else this.chars.push(goku);
      } else {
        goku.active = true;
        if (!goku.team || goku.team === 'A') goku.team = 'B';
      }

      // If legacy default Sonic vs Titan Lv.1 matchup was active, swap Titan to bench so Sonic vs Goku opens cleanly
      const activeList = this.chars.filter((c) => c.active !== false);
      const titan = this.chars.find((c) => c.id === 'char_titan_prime');
      if (
        titan &&
        titan.active !== false &&
        activeList.length >= 3 &&
        titan.level === 1 &&
        titan.wins === 0 &&
        titan.losses === 0
      ) {
        titan.active = false;
      }
      return goku;
    }

    load(chars) {
      const loaded = [];
      for (const raw of chars || []) {
        if (!raw || !defs[raw.defId]) continue;
        const def = defs[raw.defId];
        const c = Object.assign(
          createCharacter(raw.defId, { id: raw.id, name: raw.name, team: raw.team, settings: this.settings }),
          raw
        );
        c.personality = CSB.Personality.normalize(raw.personality || def.personality);
        c.intel = Object.assign({}, def.intel, raw.intel || {});
        c.memory = CSB.Memory.ensureMemory(raw.memory);
        c.permBonusStats = raw.permBonusStats || {};
        P.syncUnlocks(c, def, this.settings);
        loaded.push(c);
      }
      if (!loaded.length) {
        this.seedDefaultRoster();
      } else {
        this.chars = loaded;
      }
    }

    serialize() {
      return this.chars.map((c) => U.clone(c));
    }
  }

  CSB.Characters = {
    defs,
    mv,
    toMap,
    getForm,
    getFormMoves,
    createCharacter,
    CharacterManager,
    createManager(settings, initialChars) {
      return new CharacterManager(settings, initialChars);
    },
  };
})((globalThis.CSB = globalThis.CSB || {}));
