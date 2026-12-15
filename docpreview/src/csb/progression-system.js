// progression system.js
(function (CSB) {
  const U = CSB.U;

  const STAT_KEYS = [
    'speed',
    'acceleration',
    'reaction',
    'proficiency',
    'evasion',
    'endurance',
    'precision',
    'technique',
    'adaptability',
  ];

  const P = (CSB.Progression = {
    STAT_KEYS,

    expForLevel(level, settings) {
      const s = settings || CSB.defaultSettings;
      const base = Math.max(20, Number(s.expBase) || 100);
      const growth = Math.max(1.05, Number(s.expGrowth) || 1.25);
      return Math.round(base * Math.pow(growth, Math.max(0, (level || 1) - 1)));
    },

    formUnlockLevel(formIndex, form, settings) {
      if (formIndex === 0) return 1;
      const s = settings || CSB.defaultSettings;
      const every = Math.max(1, Math.floor(Number(s.formEvery) || 2));
      return formIndex * every;
    },

    syncUnlocks(c, def, settings) {
      if (!c || !def || !Array.isArray(def.forms)) return [];
      if (!Array.isArray(c.unlockedForms)) c.unlockedForms = ['base'];
      const newlyUnlocked = [];
      def.forms.forEach((form, idx) => {
        const req = P.formUnlockLevel(idx, form, settings);
        if (c.level >= req && !c.unlockedForms.includes(form.id)) {
          c.unlockedForms.push(form.id);
          newlyUnlocked.push(form);
        }
      });
      if (!c.unlockedForms.includes('base') && def.forms[0]) {
        c.unlockedForms.unshift(def.forms[0].id);
      }
      return newlyUnlocked;
    },

    // Permanent base-form stats always grow every level regardless of unlocked transformations
    computeBaseStats(c, def, settings) {
      const s = settings || CSB.defaultSettings;
      const gMult = Math.max(0.1, Number(s.growthMult) || 1);
      const lvlOffset = Math.max(0, (c.level || 1) - 1);
      const out = {};
      STAT_KEYS.forEach((k) => {
        const base = (def.baseStats && def.baseStats[k]) ?? 10;
        const growth = (def.growth && def.growth[k]) ?? 0.35;
        const permBonus = (c.permBonusStats && c.permBonusStats[k]) || 0;
        out[k] = Number((base + lvlOffset * growth * gMult + permBonus).toFixed(2));
      });
      return out;
    },

    // Transformations apply multipliers on top of permanent base stats
    computeFormStats(c, def, formId, settings) {
      const base = P.computeBaseStats(c, def, settings);
      const form =
        (def.forms && def.forms.find((fm) => fm.id === formId)) ||
        (def.forms && def.forms[0]) ||
        { id: 'base', statMult: {}, hpMult: 1 };
      const mults = form.statMult || {};
      const out = {};
      STAT_KEYS.forEach((k) => {
        out[k] = Number((base[k] * (mults[k] ?? 1)).toFixed(2));
      });
      return out;
    },

    deriveCombatStats(stats, form, level) {
      const f = form || { hpMult: 1, drain: 0 };
      const lvl = Math.max(1, level || 1);
      const maxHp = Math.round((95 + stats.endurance * 9 + (lvl - 1) * 3.5) * (f.hpMult || 1));
      const moveSpeed = 130 + stats.speed * 11.5;
      const accel = 540 + stats.acceleration * 58;
      const reactionTime = U.clamp(0.32 - stats.reaction * 0.011, 0.06, 0.32);
      const dmgMult = 1 + stats.proficiency * 0.034;
      const dodgeSpeed = 370 + stats.evasion * 17;
      const dodgeDur = U.clamp(0.19 + stats.evasion * 0.0035, 0.18, 0.32);
      const dodgeCd = U.clamp(1.02 - stats.evasion * 0.025, 0.34, 1.05);
      const dodgeCost = U.clamp(11 - stats.evasion * 0.14, 6, 12);
      const maxStamina = Math.round(78 + stats.endurance * 5.2);
      const staminaRegen = 14 + stats.endurance * 1.05;
      const blockMitigation = U.clamp(0.48 + stats.endurance * 0.014, 0.48, 0.84);
      const aimAcc = U.clamp(0.74 + stats.precision * 0.016, 0.72, 0.99);
      const critChance = U.clamp(0.04 + stats.precision * 0.008, 0.04, 0.32);
      const energyRegen = 4.2 + stats.technique * 0.38;
      const cooldownMult = U.clamp(1 - stats.technique * 0.014, 0.55, 1);
      const learnMult = 1 + stats.adaptability * 0.038;

      return {
        maxHp,
        moveSpeed,
        accel,
        reactionTime,
        dmgMult,
        dodgeSpeed,
        dodgeDur,
        dodgeCd,
        dodgeCost,
        maxStamina,
        staminaRegen,
        blockMitigation,
        aimAcc,
        critChance,
        energyRegen,
        cooldownMult,
        learnMult,
      };
    },

    awardExp(c, reason, mult = 1, settings, def) {
      const s = settings || CSB.defaultSettings;
      const rewards = s.expRewards || CSB.defaultSettings.expRewards;
      const baseAmt = rewards[reason] ?? 0;
      const gained = Math.max(0, baseAmt * (Number(mult) || 1));
      if (!c || gained <= 0) {
        return { gained: 0, leveledUp: false, newLevel: c ? c.level : 1, unlockedForms: [] };
      }

      const maxLevel = Math.max(1, Number(s.maxLevel) || 50);
      c.totalExp = (c.totalExp || 0) + gained;

      if (c.level >= maxLevel) {
        const cap = P.expForLevel(maxLevel, s);
        c.exp = Math.min(cap, (c.exp || 0) + gained);
        return { gained, leveledUp: false, newLevel: c.level, unlockedForms: [] };
      }

      c.exp = (c.exp || 0) + gained;
      let leveledUp = false;
      const unlockedForms = [];

      while (c.level < maxLevel) {
        const needed = P.expForLevel(c.level, s);
        if (c.exp < needed) break;
        c.exp -= needed;
        c.level += 1;
        leveledUp = true;
        if (def) {
          const unlocked = P.syncUnlocks(c, def, s);
          unlocked.forEach((fm) => unlockedForms.push(fm));
        }
      }

      if (c.level >= maxLevel) {
        c.exp = 0;
      }

      return {
        gained,
        leveledUp,
        newLevel: c.level,
        unlockedForms,
      };
    },
  });
})((globalThis.CSB = globalThis.CSB || {}));
