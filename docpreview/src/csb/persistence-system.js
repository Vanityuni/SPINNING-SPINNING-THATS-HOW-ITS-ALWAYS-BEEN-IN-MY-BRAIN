// persistence system.js
(function (CSB) {
  const KEY = 'cis_save_v1';

  CSB.defaultSettings = {
    aiInterval: 0.15,
    learningSpeed: 1,
    expBase: 100,
    expGrowth: 1.25,
    maxLevel: 50,
    formEvery: 2,
    growthMult: 1,
    simSpeed: 1,
    autoRematch: true,
    obstacles: true,
    expRewards: {
      hitLanded: 2,
      evade: 3,
      block: 2.5,
      counter: 6,
      interrupt: 4,
      burst: 6,
      win: 40,
      newOpponent: 12,
      technique: 15,
      survive: 10,
    },
  };

  function sanitizeCharacter(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const defId = typeof raw.defId === 'string' && raw.defId ? raw.defId : 'sonic';
    const level = Math.max(1, Math.min(999, Math.floor(Number(raw.level) || 1)));
    const exp = Math.max(0, Number(raw.exp) || 0);
    const totalExp = Math.max(exp, Number(raw.totalExp) || 0);
    const unlockedForms = Array.isArray(raw.unlockedForms) && raw.unlockedForms.length
      ? Array.from(new Set(['base', ...raw.unlockedForms.filter((f) => typeof f === 'string')]))
      : ['base'];

    const c = {
      id: typeof raw.id === 'string' && raw.id ? raw.id : CSB.U.uid(defId),
      defId,
      name: typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim() : 'Sonic',
      team: typeof raw.team === 'string' && raw.team ? raw.team : 'A',
      color: typeof raw.color === 'string' ? raw.color : null,
      active: raw.active !== false,
      level,
      exp,
      totalExp,
      wins: Math.max(0, Math.floor(Number(raw.wins) || 0)),
      losses: Math.max(0, Math.floor(Number(raw.losses) || 0)),
      draws: Math.max(0, Math.floor(Number(raw.draws) || 0)),
      unlockedForms,
      preferredForm: typeof raw.preferredForm === 'string' ? raw.preferredForm : 'auto',
      permBonusStats: raw.permBonusStats && typeof raw.permBonusStats === 'object' ? raw.permBonusStats : {},
      personality: raw.personality && typeof raw.personality === 'object' ? raw.personality : null,
      intel: raw.intel && typeof raw.intel === 'object' ? raw.intel : null,
      memory: CSB.Memory && CSB.Memory.ensureMemory ? CSB.Memory.ensureMemory(raw.memory) : raw.memory,
      encounterHistory: Array.isArray(raw.encounterHistory) ? raw.encounterHistory.slice(-50) : [],
      createdAt: Number(raw.createdAt) || Date.now(),
    };
    return c;
  }

  function migrate(d) {
    if (!d || typeof d !== 'object') d = {};
    d.version = Number(d.version) || 1;
    const rawSettings = d.settings && typeof d.settings === 'object' ? d.settings : {};
    d.settings = Object.assign({}, CSB.defaultSettings, rawSettings);
    d.settings.aiInterval = CSB.U.clamp(Number(d.settings.aiInterval) || 0.15, 0.04, 0.5);
    d.settings.learningSpeed = CSB.U.clamp(Number(d.settings.learningSpeed) || 1, 0.1, 5);
    d.settings.expBase = Math.max(20, Number(d.settings.expBase) || 100);
    d.settings.expGrowth = CSB.U.clamp(Number(d.settings.expGrowth) || 1.25, 1.05, 2.5);
    d.settings.maxLevel = Math.max(2, Math.floor(Number(d.settings.maxLevel) || 50));
    d.settings.formEvery = Math.max(1, Math.floor(Number(d.settings.formEvery) || 2));
    d.settings.growthMult = CSB.U.clamp(Number(d.settings.growthMult) || 1, 0.2, 5);
    d.settings.simSpeed = CSB.U.clamp(Number(d.settings.simSpeed) || 1, 0.25, 4);
    d.settings.autoRematch = Boolean(d.settings.autoRematch);
    d.settings.obstacles = Boolean(d.settings.obstacles);
    d.settings.expRewards = Object.assign({}, CSB.defaultSettings.expRewards, rawSettings.expRewards || {});

    const rawChars = Array.isArray(d.characters) ? d.characters : [];
    d.characters = rawChars.map(sanitizeCharacter).filter(Boolean);
    if (d.gokuSeeded) d.gokuSeeded = true;
    return d;
  }

  CSB.Persistence = {
    KEY,
    migrate,
    load() {
      try {
        if (typeof localStorage === 'undefined') return null;
        const raw = localStorage.getItem(KEY);
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== 'object') return null;
        return migrate(parsed);
      } catch (e) {
        console.warn('Load failed', e);
        return null;
      }
    },
    save(state) {
      try {
        if (typeof localStorage === 'undefined') return false;
        const payload = migrate(CSB.U.clone(state || {}));
        payload.version = 1;
        payload.gokuSeeded = true;
        payload.savedAt = Date.now();
        localStorage.setItem(KEY, JSON.stringify(payload));
        return true;
      } catch (e) {
        console.warn('Save failed', e);
        return false;
      }
    },
    exportText(state) {
      const payload = migrate(CSB.U.clone(state || {}));
      payload.version = 1;
      payload.exportedAt = Date.now();
      return JSON.stringify(payload, null, 2);
    },
    importText(txt) {
      const parsed = JSON.parse(txt);
      if (!parsed || typeof parsed !== 'object') {
        throw new Error('Invalid save file format.');
      }
      return migrate(parsed);
    },
    wipe() {
      try {
        if (typeof localStorage !== 'undefined') localStorage.removeItem(KEY);
      } catch (e) {
        console.warn('Wipe failed', e);
      }
    },
  };
})((globalThis.CSB = globalThis.CSB || {}));
