// combat system.js
(function (CSB) {
  const U = CSB.U;
  const W = 1000,
    H = 600,
    GROUND_Y = 528,
    CEILING_Y = 44,
    GRAVITY = 1280;

  function nearestOnRect(o, x, y) {
    return { x: U.clamp(x, o.x, o.x + o.w), y: U.clamp(y, o.y, o.y + o.h) };
  }

  function pushOutRect(f, o) {
    if (o.oneWay) return;
    const n = nearestOnRect(o, f.x, f.y);
    const dx = f.x - n.x,
      dy = f.y - n.y,
      d = Math.hypot(dx, dy);
    if (d >= f.radius) return;
    if (d > 0) {
      f.x = n.x + (dx / d) * f.radius;
      f.y = n.y + (dy / d) * f.radius;
      return;
    }
    const l = f.x - o.x,
      r = o.x + o.w - f.x,
      t = f.y - o.y,
      b = o.y + o.h - f.y,
      m = Math.min(l, r, t, b);
    if (m === l) f.x = o.x - f.radius;
    else if (m === r) f.x = o.x + o.w + f.radius;
    else if (m === t) f.y = o.y - f.radius;
    else f.y = o.y + o.h + f.radius;
  }

  function rectHitsPoint(o, x, y, r) {
    if (o.oneWay) return false;
    const n = nearestOnRect(o, x, y);
    return Math.hypot(x - n.x, y - n.y) < r;
  }

  class Arena {
    constructor(settings, mgr) {
      this.s = settings || CSB.defaultSettings;
      this.mgr = mgr;
      this.w = W;
      this.h = H;
      this.groundY = GROUND_Y;
      this.ceilingY = CEILING_Y;
      this.gravity = GRAVITY;
      this.fighters = [];
      this.projectiles = [];
      this.obstacles = [];
      this.effects = [];
      this.time = 0;
      this.fightTime = 0;
      this.fightActive = false;
      this.ended = false;
      this.winnerTeam = null;
      this.winnerNames = [];
      this.listeners = [];
      this.log = [];
      this.logSeq = 0;
      this.aiPaused = false;
      this.rematchIn = 0;
      this.hitstop = 0;
      this.shake = 0;
      this.matchCount = 0;
      this.makeObstacles();
    }

    on(fn) {
      this.listeners.push(fn);
      return () => {
        this.listeners = this.listeners.filter((l) => l !== fn);
      };
    }

    emit(type, d = {}) {
      d.type = type;
      d.t = this.time;
      this.listeners.forEach((l) => l(d));
    }

    devLog(msg, cat) {
      this.log.push({ t: this.time, fightT: this.fightTime, msg, cat: cat || 'combat' });
      if (this.log.length > 400) this.log.shift();
      this.logSeq++;
    }

    addEffect(fx) {
      this.effects.push(Object.assign({ t: 0, dur: 0.25 }, fx));
      if (this.effects.length > 180) this.effects.shift();
    }

    byId(id) {
      return this.fighters.find((f) => f.id === id);
    }

    byChar(c) {
      return this.fighters.find((f) => f.c === c);
    }

    teamOf(f) {
      return f.c.team === 'ffa' ? f.id : f.c.team;
    }

    enemiesOf(f) {
      return this.fighters.filter((o) => !o.dead && o !== f && this.teamOf(o) !== this.teamOf(f));
    }

    alliesOf(f) {
      return this.fighters.filter((o) => !o.dead && o !== f && this.teamOf(o) === this.teamOf(f));
    }

    makeObstacles() {
      this.obstacles = [];
      if (!this.s.obstacles) return;
      // Side-view one-way battle platforms for aerial combos, resets, and high ground
      this.obstacles.push(
        { x: 145, y: 392, w: 190, h: 12, oneWay: true },
        { x: 405, y: 298, w: 190, h: 12, oneWay: true },
        { x: 665, y: 392, w: 190, h: 12, oneWay: true }
      );
    }

    lineBlocked(a, b) {
      const steps = 12;
      for (let i = 1; i < steps; i++) {
        const x = a.x + ((b.x - a.x) * i) / steps;
        const y = a.y + ((b.y - a.y) * i) / steps;
        for (const o of this.obstacles) {
          if (o.oneWay) continue;
          if (x > o.x - 8 && x < o.x + o.w + 8 && y > o.y - 8 && y < o.y + o.h + 8) return true;
        }
      }
      return false;
    }

    getMove(f, moveId) {
      if (!f || !f.def || !f.def.moves) return null;
      const allowed = f.form && Array.isArray(f.form.moves) ? f.form.moves : Object.keys(f.def.moves);
      if (!allowed.includes(moveId)) return null;
      return f.def.moves[moveId] || null;
    }

    getMoves(f) {
      if (!f || !f.def) return [];
      return CSB.Characters.getFormMoves(f.def, f.formId || 'base');
    }

    // ---------- roster ----------
    syncFighters() {
      const activeChars = this.mgr.list();
      const ids = new Set(activeChars.map((c) => c.id));
      this.fighters = this.fighters.filter((f) => ids.has(f.id));
      activeChars.forEach((c) => {
        if (!this.byChar(c)) this.spawn(c);
      });
      if (!this.fightActive) this.placeFighters();
    }

    spawn(c) {
      const def = CSB.Characters.defs[c.defId] || CSB.Characters.defs.sonic;
      const radius = 20;
      const f = {
        c,
        def,
        id: c.id,
        name: c.name,
        formId: 'base',
        form: CSB.Characters.getForm(def, 'base'),
        x: 500,
        y: GROUND_Y - radius,
        vx: 0,
        vy: 0,
        face: 0,
        aimAng: 0,
        radius,
        grounded: true,
        airJumps: 1,
        dropThroughT: 0,
        state: 'idle',
        stateT: 0,
        act: null,
        dodge: null,
        blockT: 0,
        hurtT: 0,
        noStagger: 0,
        cd: { dodge: 0, burst: 0, jump: 0 },
        counterT: 0,
        dead: false,
        energy: 25,
        burst: 40,
        comboCount: 0,
        comboTimer: 0,
        comboAirHits: 0,
        comboHitsTaken: 0,
        comboTakenTimer: 0,
        lastAttackerId: null,
        hiccupWindow: 0,
        hiccupAttackerId: null,
        intent: { mode: 'hold' },
        pendingForm: null,
        transformDur: 0,
        avoidSide: Math.random() < 0.5 ? 1 : -1,
        hitFlash: 0,
        trail: [],
        stats: null,
        st: null,
        maxHp: 150,
        hp: 150,
        stamina: 100,
        lastEvadeTime: -10,
        lastBlockTime: -10,
        matchStats: {
          dmgDealt: 0,
          dmgTaken: 0,
          hitsLanded: 0,
          evades: 0,
          blocks: 0,
          counters: 0,
          interrupts: 0,
          bursts: 0,
          hiccupFlips: 0,
          maxCombo: 0,
          airHits: 0,
        },
      };
      this.recalc(f, true);
      f.hp = f.maxHp;
      f.stamina = f.st.maxStamina;
      f.ai = new CSB.CharacterAI(f, this);
      this.fighters.push(f);
      return f;
    }

    recalc(f, init) {
      const oldMax = f.maxHp || 1;
      f.form = CSB.Characters.getForm(f.def, f.formId || 'base');
      f.stats = CSB.Progression.computeFormStats(f.c, f.def, f.formId || 'base', this.s);
      f.st = CSB.Progression.deriveCombatStats(f.stats, f.form, f.c.level);
      f.maxHp = f.st.maxHp;
      if (init) {
        f.hp = f.maxHp;
        f.stamina = f.st.maxStamina;
      } else {
        const ratio = U.clamp((f.hp || 0) / oldMax, 0, 1);
        f.hp = Math.max(1, Math.min(f.maxHp, ratio * f.maxHp));
        f.stamina = Math.min(f.st.maxStamina, f.stamina ?? f.st.maxStamina);
      }
    }

    maxAirJumps(f) {
      const highTier = f.formId === 'super' || f.formId === 'hyper' || f.formId === 'ssj' || f.formId === 'ssjg' || f.formId === 'ssb';
      return highTier ? 2 : 1;
    }

    placeFighters() {
      const list = this.fighters;
      if (!list.length) return;
      const teams = {};
      list.forEach((f) => {
        const tm = this.teamOf(f);
        if (!teams[tm]) teams[tm] = [];
        teams[tm].push(f);
      });
      const teamKeys = Object.keys(teams);
      if (teamKeys.length === 2 && !list.some((f) => f.c.team === 'ffa')) {
        const left = teams[teamKeys[0]];
        const right = teams[teamKeys[1]];
        left.forEach((f, idx) => {
          f.x = 240 - idx * 70;
          f.y = GROUND_Y - f.radius;
          f.face = 0;
          f.aimAng = 0;
          f.grounded = true;
        });
        right.forEach((f, idx) => {
          f.x = W - 240 + idx * 70;
          f.y = GROUND_Y - f.radius;
          f.face = Math.PI;
          f.aimAng = Math.PI;
          f.grounded = true;
        });
      } else {
        const span = 640;
        list.forEach((f, idx) => {
          const frac = list.length === 1 ? 0.5 : idx / (list.length - 1);
          f.x = 180 + frac * span;
          f.y = GROUND_Y - f.radius;
          f.face = f.x < W / 2 ? 0 : Math.PI;
          f.aimAng = f.face;
          f.grounded = true;
        });
      }
      list.forEach((f) => {
        f.x = U.clamp(f.x, f.radius + 16, W - f.radius - 16);
        f.y = U.clamp(f.y, CEILING_Y + f.radius, GROUND_Y - f.radius);
      });
    }

    startFight() {
      this.syncFighters();
      this.projectiles = [];
      this.effects = [];
      this.fightTime = 0;
      this.ended = false;
      this.winnerTeam = null;
      this.winnerNames = [];
      this.rematchIn = 0;
      this.hitstop = 0;
      this.shake = 0;

      if (this.s.obstacles && !this.obstacles.length) this.makeObstacles();
      if (!this.s.obstacles) this.obstacles = [];

      this.fighters.forEach((f) => {
        f.formId = 'base';
        f.dead = false;
        f.vx = 0;
        f.vy = 0;
        f.grounded = true;
        f.airJumps = 1;
        f.dropThroughT = 0;
        f.state = 'idle';
        f.stateT = 0;
        f.act = null;
        f.dodge = null;
        f.blockT = 0;
        f.hurtT = 0;
        f.noStagger = 0;
        f.counterT = 0;
        f.cd = { dodge: 0, burst: 0, jump: 0 };
        f.energy = 25;
        f.burst = 40;
        f.comboCount = 0;
        f.comboTimer = 0;
        f.comboAirHits = 0;
        f.comboHitsTaken = 0;
        f.comboTakenTimer = 0;
        f.lastAttackerId = null;
        f.hiccupWindow = 0;
        f.hiccupAttackerId = null;
        f.intent = { mode: 'hold' };
        f.pendingForm = null;
        f.transformDur = 0;
        f.hitFlash = 0;
        f.trail = [];
        f.lastEvadeTime = -10;
        f.lastBlockTime = -10;
        f.matchStats = {
          dmgDealt: 0,
          dmgTaken: 0,
          hitsLanded: 0,
          evades: 0,
          blocks: 0,
          counters: 0,
          interrupts: 0,
          bursts: 0,
          hiccupFlips: 0,
          maxCombo: 0,
          airHits: 0,
        };
        this.recalc(f, true);
      });

      this.placeFighters();

      // Check new opponents and notify AIs
      this.fighters.forEach((f) => {
        const enemies = this.enemiesOf(f);
        enemies.forEach((e) => {
          const seen = CSB.Memory.peek(f.c, e.c);
          if (!seen) {
            CSB.Memory.getOpp(f.c, e.c);
            this.grantExp(f, 'newOpponent', 1, `Encountered new opponent ${e.name}`);
          }
        });
        if (f.ai && f.ai.onFightStart) f.ai.onFightStart();
      });

      this.fightActive = this.fighters.length >= 2;
      if (this.fightActive) {
        this.matchCount += 1;
        this.devLog(`Match #${this.matchCount} started (${this.fighters.map((f) => `${f.name} Lv.${f.c.level}`).join(' vs ')})`, 'combat');
      }
      this.emit('fight_start', { matchCount: this.matchCount });
    }

    rematch() {
      if (this.s.obstacles) this.makeObstacles();
      this.startFight();
    }

    grantExp(f, reason, mult = 1, logContext = '') {
      if (!f || !f.c) return null;
      const res = CSB.Progression.awardExp(f.c, reason, mult, this.s, f.def);
      if (res && res.leveledUp) {
        this.recalc(f, false);
        this.addEffect({ kind: 'levelup', x: f.x, y: f.y, color: '#f5c518', r: 44, dur: 0.65, label: `LV ${res.newLevel}!` });
        this.devLog(`${f.name} reached Level ${res.newLevel}! Base stats permanently increased.`, 'progression');
        if (res.unlockedForms.length) {
          res.unlockedForms.forEach((fm) => {
            this.devLog(`${f.name} unlocked transformation: ${fm.name}!`, 'progression');
          });
        }
        this.emit('level_up', { fighter: f, level: res.newLevel, unlockedForms: res.unlockedForms });
      } else if (logContext && res && res.gained > 0 && reason === 'technique') {
        this.devLog(logContext, 'progression');
      }
      return res;
    }

    // ---------- action triggers ----------
    beginTransform(f, formId) {
      if (f.dead || f.state === 'hurt' || f.state === 'transform' || f.state === 'dodge') return false;
      const form = CSB.Characters.getForm(f.def, formId);
      if (!form || form.id === f.formId) return false;
      if (!f.c.unlockedForms.includes(form.id)) return false;
      if (f.energy < (form.enterEnergy || 0)) return false;

      f.pendingForm = form.id;
      f.transformDur = 0.42;
      f.state = 'transform';
      f.stateT = 0;
      f.act = null;
      f.blockT = 0;
      f.vx *= 0.2;
      f.vy *= 0.2;
      f.noStagger = Math.max(f.noStagger, 0.5);
      this.addEffect({ kind: 'ring', x: f.x, y: f.y, color: form.color, r: 72, dur: 0.45 });
      this.devLog(`${f.name} initiated transformation into ${form.name}.`, 'combat');
      return true;
    }

    finishTransform(f) {
      const formId = f.pendingForm;
      f.pendingForm = null;
      if (!formId) return;
      const form = CSB.Characters.getForm(f.def, formId);
      if (!form) return;
      f.formId = form.id;
      f.energy = Math.max(18, f.energy - Math.min(18, (form.enterEnergy || 0) * 0.25));
      this.recalc(f, false);
      f.stamina = Math.min(f.st.maxStamina, f.stamina + 25);
      f.state = 'idle';
      f.stateT = 0;

      // Shockwave pushback on nearby enemies
      this.enemiesOf(f).forEach((e) => {
        const d = U.dist(f, e);
        if (d < 105) {
          const a = U.ang(f, e);
          e.vx += Math.cos(a) * 240;
          e.vy = Math.min(e.vy, -240);
          e.grounded = false;
        }
      });

      this.addEffect({ kind: 'burst', x: f.x, y: f.y, color: form.color, r: 95, dur: 0.45, label: form.name.toUpperCase() });
      this.grantExp(f, 'technique', 1, `${f.name} transformed into ${form.name} (+${this.s.expRewards.technique} EXP)`);
      this.emit('transform', { fighter: f, form });
    }

    revertToBase(f, reason) {
      if (f.formId === 'base') return;
      f.formId = 'base';
      this.recalc(f, false);
      this.addEffect({ kind: 'ring', x: f.x, y: f.y, color: '#94a3b8', r: 48, dur: 0.35 });
      this.devLog(`${f.name} reverted to Base form (${reason || 'energy depleted'}).`, 'combat');
    }

    beginDodge(f, dir) {
      if (f.dead || f.state === 'hurt' || f.state === 'transform' || f.state === 'dodge') return false;
      if ((f.cd.dodge || 0) > 0) return false;
      if (f.stamina < f.st.dodgeCost) return false;

      const angle = Number.isFinite(dir) ? dir : f.face + Math.PI;
      f.stamina -= f.st.dodgeCost;
      f.cd.dodge = f.st.dodgeCd;
      f.act = null;
      f.blockT = 0;
      f.state = 'dodge';
      f.stateT = 0;
      f.dodge = {
        vx: Math.cos(angle) * f.st.dodgeSpeed,
        vy: Math.sin(angle) * f.st.dodgeSpeed * 0.72,
        dur: f.st.dodgeDur,
        t: 0,
        dir: angle,
        evadedAny: false,
      };
      this.addEffect({ kind: 'afterimage', x: f.x, y: f.y, color: f.form.color, r: f.radius, dur: 0.22 });
      return true;
    }

    beginJump(f, vxHint = 0, powerMult = 1) {
      if (f.dead || f.state === 'hurt' || f.state === 'transform' || f.state === 'dodge') return false;
      if ((f.cd.jump || 0) > 0) return false;
      const canLauncherCancel = Boolean(
        f.act &&
          f.act.hitConfirmed &&
          (f.state === 'recover' || f.state === 'active') &&
          (f.act.move.launcherVy || 0) < 0
      );
      if ((f.state === 'windup' || f.state === 'active' || f.state === 'recover') && !canLauncherCancel) {
        return false;
      }
      if (!f.grounded && (f.airJumps || 0) <= 0 && !canLauncherCancel) return false;

      if (!f.grounded && !canLauncherCancel) {
        f.airJumps = Math.max(0, (f.airJumps || 0) - 1);
        this.addEffect({ kind: 'ring', x: f.x, y: f.y + f.radius * 0.5, color: f.form.accent || '#38bdf8', r: 28, dur: 0.24 });
      } else {
        this.addEffect({ kind: 'spark', x: f.x, y: f.y + f.radius * 0.85, color: '#94a3b8', r: 18, dur: 0.18 });
      }

      f.act = null;
      f.blockT = 0;
      f.grounded = false;
      f.dropThroughT = 0;
      f.state = 'move';
      f.stateT = 0;
      f.cd.jump = 0.24;
      const jumpSpd = (545 + (f.stats?.speed || 10) * 6) * powerMult;
      f.vy = -jumpSpd;
      if (Number.isFinite(vxHint) && Math.abs(vxHint) > 10) {
        f.vx = U.clamp(vxHint, -f.st.moveSpeed * 1.15, f.st.moveSpeed * 1.15);
        f.face = f.vx < 0 ? Math.PI : 0;
      }
      this.emit('jump', { fighter: f });
      return true;
    }

    beginBurst(f, fromHiccup = false) {
      if (f.dead || f.state === 'ko' || f.state === 'transform') return false;
      if ((f.cd.burst || 0) > 0) return false;

      const hiccupReady = fromHiccup && f.hiccupWindow > 0 && f.comboHitsTaken >= 2;
      const meterReady = !fromHiccup && f.burst >= 80 && (f.state === 'hurt' || f.comboHitsTaken >= 2);
      if (!hiccupReady && !meterReady) return false;

      const attId = f.hiccupAttackerId || f.lastAttackerId;
      const att = attId ? this.byId(attId) : null;

      f.hurtT = 0;
      f.act = null;
      f.blockT = 0;
      f.dodge = null;
      f.state = 'idle';
      f.stateT = 0;
      f.noStagger = Math.max(f.noStagger, 0.55);
      f.counterT = Math.max(f.counterT, 0.9);
      f.comboHitsTaken = 0;
      f.comboTakenTimer = 0;
      f.hiccupWindow = 0;
      f.hiccupAttackerId = null;
      f.stamina = Math.min(f.st.maxStamina, f.stamina + 26);

      if (hiccupReady) {
        f.cd.burst = 3.2;
        f.burst = Math.min(100, f.burst + 14);
        f.matchStats.hiccupFlips += 1;
      } else {
        f.cd.burst = 6.0;
        f.burst = Math.max(0, f.burst - 80);
      }
      f.matchStats.bursts += 1;

      if (att && !att.dead) {
        f.face = att.x >= f.x ? 0 : Math.PI;
        f.aimAng = U.ang(f, att);
        if (hiccupReady) {
          // Flip momentum around attacker for immediate reversal angle
          const flipDir = att.x >= f.x ? 1 : -1;
          f.vx = flipDir * 290;
          f.vy = -260;
          f.grounded = false;
        } else {
          f.vy = -200;
          f.grounded = false;
        }
      } else {
        f.vy = -220;
        f.grounded = false;
      }

      const burstColor = hiccupReady ? '#38bdf8' : f.form.accent || '#f5c518';
      const label = hiccupReady ? 'HICCUP FLIP!' : 'COMBO BURST!';
      this.addEffect({ kind: 'burst', x: f.x, y: f.y, color: burstColor, r: 128, dur: 0.48, label });
      this.hitstop = Math.max(this.hitstop, 0.045);
      this.shake = Math.min(1, this.shake + 0.4);

      this.enemiesOf(f).forEach((e) => {
        const d = U.dist(f, e);
        if (d <= 145) {
          const dirX = e.x >= f.x ? 1 : -1;
          const burstDmg = hiccupReady ? 9 : 13;
          e.hp = Math.max(0, e.hp - burstDmg);
          e.hitFlash = 0.09;
          e.vx = dirX * 330;
          e.vy = -310;
          e.grounded = false;
          e.act = null;
          e.blockT = 0;
          e.state = 'hurt';
          e.stateT = 0;
          e.hurtT = 0.42;
          e.comboCount = 0;
          e.comboTimer = 0;
          e.matchStats.dmgTaken += burstDmg;
          f.matchStats.dmgDealt += burstDmg;
          this.addEffect({ kind: 'spark', x: e.x, y: e.y, color: burstColor, r: 34, dur: 0.25 });
          if (e.hp <= 0) this.koFighter(e, f);
        }
      });

      this.grantExp(f, 'burst', 1, `${f.name} ${hiccupReady ? 'flipped a combo hiccup!' : 'triggered a Combo Burst!'}`);
      this.devLog(
        hiccupReady
          ? `${f.name} caught ${att ? att.name + "'s" : 'the'} combo hiccup and flipped the exchange!`
          : `${f.name} unleashed a Combo Burst shockwave to break the combo!`,
        'combat'
      );
      this.emit('burst', { fighter: f, attacker: att, fromHiccup: hiccupReady });
      return true;
    }

    beginBlock(f, dur, faceAng) {
      if (f.dead || f.state === 'hurt' || f.state === 'transform' || f.state === 'dodge' || f.state === 'windup' || f.state === 'active') {
        return false;
      }
      if (f.stamina < 4) return false;
      f.act = null;
      f.state = 'block';
      f.stateT = 0;
      f.blockT = U.clamp(dur || 0.25, 0.14, 0.55);
      if (Number.isFinite(faceAng)) {
        f.face = Math.cos(faceAng) < 0 ? Math.PI : 0;
        f.aimAng = faceAng;
      }
      return true;
    }

    beginAttack(f, moveId, target) {
      if (f.dead || f.state === 'hurt' || f.state === 'transform' || f.state === 'dodge' || f.state === 'windup') {
        return false;
      }
      const m = this.getMove(f, moveId);
      if (!m) return false;

      const inChainWindow =
        f.act &&
        f.act.hitConfirmed &&
        (f.state === 'recover' || (f.state === 'active' && f.act.t >= f.act.move.active * 0.52));
      const allowedFollowup =
        inChainWindow &&
        f.act.move.id !== m.id &&
        ((f.act.move.cancelInto || []).includes(m.id) || !f.grounded || m.kind === 'homing');

      if ((f.state === 'active' || f.state === 'recover') && !allowedFollowup) {
        return false;
      }
      if ((f.cd[m.id] || 0) > 0 && !allowedFollowup) return false;
      if (f.stamina < m.cost) return false;

      f.stamina -= m.cost;
      f.blockT = 0;
      const aimAng = target && !target.dead ? U.ang(f, target) : f.face;
      f.aimAng = aimAng;
      f.face = Math.cos(aimAng) < 0 ? Math.PI : 0;
      f.state = 'windup';
      f.stateT = 0;
      f.act = {
        move: m,
        targetId: target ? target.id : null,
        phase: 'windup',
        t: 0,
        hitIds: new Set(),
        evadedIds: new Set(),
        hitConfirmed: false,
        spawnedProj: false,
        wasCounter: f.counterT > 0,
        wasChainCancel: Boolean(allowedFollowup),
        wasInterruptAttempt: Boolean(target && target.state === 'windup'),
        startX: f.x,
        startY: f.y,
        outcomeRecorded: false,
      };
      f.counterT = 0;

      // Check if an attacker starts a slow follow-up during a live combo -> combo hiccup opportunity!
      if (target && !target.dead && target.comboHitsTaken >= 2 && m.windup >= 0.22 && target.hurtT <= m.windup * 0.8) {
        target.hiccupWindow = Math.max(target.hiccupWindow, 0.48);
        target.hiccupAttackerId = f.id;
      }

      // Notify observing enemies immediately about the windup tell
      this.fighters.forEach((other) => {
        if (other !== f && !other.dead && other.ai && other.ai.onEnemyWindup) {
          other.ai.onEnemyWindup(f, m);
        }
      });
      return true;
    }

    // ---------- step ----------
    step(rawDt) {
      if (this.aiPaused) return;
      const simSpeed = U.clamp(Number(this.s.simSpeed) || 1, 0.25, 4);
      const clampedRaw = Math.min(Math.max(0, Number(rawDt) || 0), 0.05);
      const dt = clampedRaw * simSpeed;
      if (dt <= 0) return;

      this.time += dt;

      // Update visual effects & camera shake
      for (let i = this.effects.length - 1; i >= 0; i--) {
        this.effects[i].t += clampedRaw;
        if (this.effects[i].t >= this.effects[i].dur) {
          this.effects.splice(i, 1);
        }
      }
      this.shake = Math.max(0, this.shake - clampedRaw * 3.5);

      if (this.hitstop > 0) {
        this.hitstop = Math.max(0, this.hitstop - clampedRaw);
        return;
      }

      if (this.ended) {
        if (this.s.autoRematch) {
          this.rematchIn = Math.max(0, this.rematchIn - dt);
          if (this.rematchIn <= 0) {
            this.rematch();
          }
        }
        return;
      }

      if (!this.fightActive) return;

      this.fightTime += dt;

      // Update each fighter
      for (const f of this.fighters) {
        if (f.dead) continue;

        f.hitFlash = Math.max(0, f.hitFlash - clampedRaw);
        for (const k of Object.keys(f.cd)) {
          if (f.cd[k] > 0) f.cd[k] = Math.max(0, f.cd[k] - dt);
        }
        if (f.noStagger > 0) f.noStagger = Math.max(0, f.noStagger - dt);
        if (f.counterT > 0) f.counterT = Math.max(0, f.counterT - dt);
        if (f.dropThroughT > 0) f.dropThroughT = Math.max(0, f.dropThroughT - dt);
        if (f.hiccupWindow > 0) f.hiccupWindow = Math.max(0, f.hiccupWindow - dt);

        if (f.comboTimer > 0) {
          f.comboTimer -= dt;
          if (f.comboTimer <= 0) {
            f.comboCount = 0;
            f.comboAirHits = 0;
          }
        }
        if (f.comboTakenTimer > 0) {
          f.comboTakenTimer -= dt;
          if (f.comboTakenTimer <= 0) {
            f.comboHitsTaken = 0;
          }
        }

        // Energy & Burst passive build
        if (f.form && f.form.drain > 0) {
          f.energy = Math.max(0, f.energy - f.form.drain * dt);
          if (f.energy <= 0) {
            this.revertToBase(f, 'energy depleted');
          }
        } else {
          f.energy = Math.min(100, f.energy + f.st.energyRegen * dt);
        }
        f.burst = Math.min(100, f.burst + 2.4 * dt);

        // Stamina regen
        if (f.state === 'idle' || f.state === 'move') {
          f.stamina = Math.min(f.st.maxStamina, f.stamina + f.st.staminaRegen * dt);
        } else if (f.state === 'block') {
          f.stamina = Math.min(f.st.maxStamina, f.stamina + f.st.staminaRegen * 0.25 * dt);
        }

        // Run Fighter AI
        if (f.ai) {
          f.ai.update(dt);
        }

        // Execute intent (allows Burst during hurt, combo cancels, jumps, attacks)
        this.applyIntent(f);

        // Update fighter state machine
        this.updateFighterState(f, dt);

        // Gravity for 2D Side-View Stage
        if (!f.grounded && f.state !== 'dodge' && f.state !== 'transform') {
          let gMult = 1;
          if (f.state === 'hurt') {
            gMult = 0.56; // floatier juggle arc during combos
          } else if (f.state === 'active' || (f.state === 'windup' && !f.grounded)) {
            gMult = 0.22; // aerial strike suspension so air combos connect crisply
          }
          f.vy += GRAVITY * gMult * dt;
        }

        // Trail for high speed / transformed states
        const speed = Math.hypot(f.vx, f.vy);
        if (speed > 260 || f.state === 'dodge' || f.state === 'active' || f.formId !== 'base') {
          f.trail.push({ x: f.x, y: f.y, a: 0.45, color: f.form ? f.form.color : f.def.color });
          if (f.trail.length > 8) f.trail.shift();
        } else if (f.trail.length) {
          f.trail.shift();
        }
        for (const tr of f.trail) tr.a *= 0.86;
      }

      // Integrate 2D side-view physics & resolve ground / one-way platform collisions
      for (const f of this.fighters) {
        if (f.dead) continue;
        const prevY = f.y;
        f.x += f.vx * dt;
        f.y += f.vy * dt;

        // Guard against NaN
        if (!Number.isFinite(f.x) || !Number.isFinite(f.y)) {
          f.x = W / 2;
          f.y = GROUND_Y - f.radius;
          f.vx = 0;
          f.vy = 0;
        }

        f.grounded = false;

        // Check one-way platform landing when descending
        if (f.vy >= 0 && f.dropThroughT <= 0 && f.state !== 'dodge') {
          for (const o of this.obstacles) {
            if (!o.oneWay) continue;
            if (f.x >= o.x - 6 && f.x <= o.x + o.w + 6) {
              const prevBottom = prevY + f.radius;
              const curBottom = f.y + f.radius;
              if (prevBottom <= o.y + 6 && curBottom >= o.y) {
                f.y = o.y - f.radius;
                f.vy = 0;
                f.grounded = true;
                f.airJumps = this.maxAirJumps(f);
                break;
              }
            }
          }
        }

        // Stage Ground collision & ground bounce on heavy spikes
        if (f.y >= GROUND_Y - f.radius) {
          f.y = GROUND_Y - f.radius;
          if (f.state === 'hurt' && f.vy > 360) {
            f.vy = -f.vy * 0.42;
            f.grounded = false;
            this.addEffect({ kind: 'spark', x: f.x, y: GROUND_Y, color: '#fbbf24', r: 28, dur: 0.22 });
          } else {
            f.vy = 0;
            f.grounded = true;
            f.airJumps = this.maxAirJumps(f);
          }
        }

        // Ceiling & Arena side boundaries
        if (f.y < CEILING_Y + f.radius) {
          f.y = CEILING_Y + f.radius;
          if (f.vy < 0) f.vy = 0;
        }
        f.x = U.clamp(f.x, f.radius + 10, W - f.radius - 10);
      }

      // Fighter-to-fighter soft separation
      for (let i = 0; i < this.fighters.length; i++) {
        const a = this.fighters[i];
        if (a.dead) continue;
        for (let j = i + 1; j < this.fighters.length; j++) {
          const b = this.fighters[j];
          if (b.dead) continue;
          const dx = b.x - a.x,
            dy = b.y - a.y;
          const d = Math.hypot(dx, dy);
          const minD = a.radius + b.radius + 2;
          if (d < minD) {
            const nx = d > 0.001 ? dx / d : 1;
            const ny = d > 0.001 ? dy / d : 0;
            const push = (minD - d) * 0.5;
            a.x -= nx * push;
            a.y -= ny * push * 0.5;
            b.x += nx * push;
            b.y += ny * push * 0.5;
            a.x = U.clamp(a.x, a.radius + 10, W - a.radius - 10);
            a.y = U.clamp(a.y, CEILING_Y + a.radius, GROUND_Y - a.radius);
            b.x = U.clamp(b.x, b.radius + 10, W - b.radius - 10);
            b.y = U.clamp(b.y, CEILING_Y + b.radius, GROUND_Y - b.radius);
          }
        }
      }

      // Update projectiles
      this.updateProjectiles(dt);

      // Check match conclusion
      this.checkMatchEnd();
    }

    applyIntent(f) {
      const intent = f.intent || { mode: 'hold' };
      const free = f.state === 'idle' || f.state === 'move';
      const canReactiveCancel = f.state === 'block';
      const canComboCancel =
        f.act &&
        f.act.hitConfirmed &&
        (f.state === 'recover' || (f.state === 'active' && f.act.t >= f.act.move.active * 0.52));

      if (intent.mode === 'burst') {
        if (this.beginBurst(f, Boolean(intent.fromHiccup))) return;
      }
      if (intent.mode === 'dodge' && (free || canReactiveCancel)) {
        if (this.beginDodge(f, intent.dir)) return;
      }
      if (intent.mode === 'jump' && (free || canReactiveCancel || canComboCancel)) {
        if (this.beginJump(f, intent.vx || 0, intent.powerMult || 1)) return;
      }
      if (intent.mode === 'transform' && free) {
        if (this.beginTransform(f, intent.formId)) return;
      }
      if (intent.mode === 'attack' && (free || canReactiveCancel || canComboCancel)) {
        const target = intent.targetId ? this.byId(intent.targetId) : null;
        if (this.beginAttack(f, intent.moveId, target)) return;
      }
      if (intent.mode === 'block' && free) {
        if (this.beginBlock(f, intent.dur || 0.25, intent.faceAng)) return;
      }
    }

    updateFighterState(f, dt) {
      f.stateT += dt;

      if (f.state === 'transform') {
        f.vx *= Math.pow(0.05, dt);
        f.vy *= Math.pow(0.05, dt);
        if (f.stateT >= f.transformDur) {
          this.finishTransform(f);
        }
        return;
      }

      if (f.state === 'hurt') {
        f.hurtT -= dt;
        f.vx *= Math.pow(0.08, dt);
        if (f.hurtT <= 0) {
          f.hurtT = 0;
          f.state = 'idle';
          f.stateT = 0;
        }
        return;
      }

      if (f.state === 'dodge' && f.dodge) {
        f.dodge.t += dt;
        f.vx = f.dodge.vx;
        f.vy = f.dodge.vy;
        if (f.dodge.t >= f.dodge.dur) {
          f.dodge = null;
          f.vx *= 0.35;
          f.vy *= 0.2;
          f.state = 'idle';
          f.stateT = 0;
        }
        return;
      }

      if (f.state === 'block') {
        f.blockT -= dt;
        f.vx *= Math.pow(0.04, dt);
        if (f.blockT <= 0 || f.stamina <= 0) {
          f.blockT = 0;
          f.state = 'idle';
          f.stateT = 0;
        }
        return;
      }

      if (f.act && (f.state === 'windup' || f.state === 'active' || f.state === 'recover')) {
        this.updateAttackState(f, dt);
        return;
      }

      // Side-View Idle or Move (horizontal acceleration + jump/drop triggers)
      const intent = f.intent || { mode: 'hold' };
      if (intent.dropThrough && f.grounded && f.y < GROUND_Y - f.radius - 10) {
        f.dropThroughT = 0.22;
        f.grounded = false;
      }
      if (intent.mode === 'move' && Number.isFinite(intent.tx)) {
        const dx = intent.tx - f.x;
        const absDx = Math.abs(dx);
        if (absDx > 6) {
          f.state = 'move';
          const desiredSpeed = f.st.moveSpeed * U.clamp(intent.speedMult ?? 1, 0.2, 1.25);
          const dirX = dx > 0 ? 1 : -1;
          const dvx = dirX * desiredSpeed - f.vx;
          const maxDv = f.st.accel * (f.grounded ? 1 : 0.72) * dt;
          f.vx += U.clamp(dvx, -maxDv, maxDv);
          const refFace = Number.isFinite(intent.faceAng) ? intent.faceAng : dirX > 0 ? 0 : Math.PI;
          f.face = Math.cos(refFace) < 0 ? Math.PI : 0;
        } else {
          f.state = 'idle';
          f.vx *= Math.pow(f.grounded ? 0.002 : 0.15, dt);
          if (Number.isFinite(intent.faceAng)) f.face = Math.cos(intent.faceAng) < 0 ? Math.PI : 0;
        }
        // Auto-jump if AI sets jump flag while moving toward airborne or higher target
        if (intent.wantJump && (f.grounded || (f.airJumps || 0) > 0) && (f.cd.jump || 0) <= 0) {
          this.beginJump(f, dx * 2.4, 1);
        }
      } else {
        f.state = 'idle';
        f.vx *= Math.pow(f.grounded ? 0.002 : 0.15, dt);
        if (Number.isFinite(intent.faceAng)) f.face = Math.cos(intent.faceAng) < 0 ? Math.PI : 0;
      }
    }

    updateAttackState(f, dt) {
      const act = f.act;
      const m = act.move;
      act.t += dt;

      if (act.phase === 'windup') {
        const target = act.targetId ? this.byId(act.targetId) : null;
        if (target && !target.dead && act.t < m.windup * 0.78) {
          const aim = U.ang(f, target);
          const diff = U.angDiff(aim, f.aimAng);
          const maxTurn = (m.kind === 'homing' ? 8 : 4.5) * dt;
          f.aimAng += U.clamp(diff, -maxTurn, maxTurn);
          f.face = Math.cos(f.aimAng) < 0 ? Math.PI : 0;
        }
        f.vx *= Math.pow(0.05, dt);
        if (f.grounded) f.vy = 0;

        if (act.t >= m.windup) {
          act.phase = 'active';
          act.t = 0;
          f.state = 'active';
          f.stateT = 0;
          if (m.lunge > 0) {
            f.vx = Math.cos(f.aimAng) * m.lunge;
            f.vy = Math.sin(f.aimAng) * m.lunge;
            if (f.vy < -30) f.grounded = false;
          }
          if (m.kind === 'aoe') {
            this.addEffect({ kind: 'aoe', x: f.x, y: f.y, r: m.radius, color: f.form.accent || f.form.color, dur: m.active + 0.14 });
          } else if (m.kind === 'charge' || m.kind === 'homing') {
            this.addEffect({ kind: 'dash', x: f.x, y: f.y, ang: f.aimAng, color: f.form.accent || f.form.color, dur: m.active + 0.1 });
          } else if (m.kind === 'melee') {
            this.addEffect({
              kind: 'slash',
              x: f.x + Math.cos(f.aimAng) * (m.reach * 0.7),
              y: f.y + Math.sin(f.aimAng) * (m.reach * 0.7),
              ang: f.aimAng,
              r: m.radius,
              color: f.form.accent || f.form.color,
              dur: 0.18,
            });
          }
        }
        return;
      }

      if (act.phase === 'active') {
        if (m.kind === 'projectile') {
          if (!act.spawnedProj) {
            act.spawnedProj = true;
            this.spawnProjectile(f, m);
          }
          f.vx *= Math.pow(0.06, dt);
          if (!f.grounded) f.vy *= Math.pow(0.15, dt);
        } else if (m.kind === 'homing') {
          const target = act.targetId ? this.byId(act.targetId) : null;
          if (target && !target.dead) {
            const aim = U.ang(f, target);
            const diff = U.angDiff(aim, f.aimAng);
            const maxTurn = (m.turn || 6.5) * dt;
            f.aimAng += U.clamp(diff, -maxTurn, maxTurn);
            f.face = Math.cos(f.aimAng) < 0 ? Math.PI : 0;
          }
          f.vx = Math.cos(f.aimAng) * m.lunge;
          f.vy = Math.sin(f.aimAng) * m.lunge;
          this.checkMeleeHits(f, act);
        } else if (m.kind === 'charge') {
          f.vx = Math.cos(f.aimAng) * m.lunge;
          f.vy = Math.sin(f.aimAng) * m.lunge * 0.85;
          this.checkMeleeHits(f, act);
        } else {
          f.vx *= Math.pow(0.08, dt);
          if (!f.grounded) f.vy *= Math.pow(0.25, dt);
          this.checkMeleeHits(f, act);
        }

        if (act.t >= m.active) {
          if (m.kind !== 'projectile' && act.hitIds.size === 0 && !act.outcomeRecorded) {
            act.outcomeRecorded = true;
            const target = act.targetId ? this.byId(act.targetId) : null;
            const outcome = act.evadedIds.size > 0 ? 'evaded' : 'whiffed';
            if (f.ai && f.ai.onMyMoveOutcome) {
              f.ai.onMyMoveOutcome(m, target, outcome, act);
            }
            if (target && target.ai && target.ai.onEnemyAttackEnded) {
              target.ai.onEnemyAttackEnded(f, m, outcome === 'evaded' ? 'dodged' : 'whiffed');
            }
            // Whiffing a follow-up near a comboed opponent creates a Combo Hiccup opening!
            if (target && !target.dead && target.comboHitsTaken >= 2 && U.dist(f, target) < 135) {
              target.hiccupWindow = Math.max(target.hiccupWindow, 0.55);
              target.hiccupAttackerId = f.id;
            }
          }
          act.phase = 'recover';
          act.t = 0;
          f.state = 'recover';
          f.stateT = 0;
          f.cd[m.id] = Math.max(0.18, (m.windup + m.recover) * 0.82 * f.st.cooldownMult);

          // Recovery gap or low stamina mid-combo opens a Combo Hiccup!
          const recTarget = act.targetId ? this.byId(act.targetId) : null;
          if (
            recTarget &&
            !recTarget.dead &&
            recTarget.comboHitsTaken >= 2 &&
            (m.recover > recTarget.hurtT + 0.04 || f.stamina < 10)
          ) {
            recTarget.hiccupWindow = Math.max(recTarget.hiccupWindow, 0.5);
            recTarget.hiccupAttackerId = f.id;
          }
        }
        return;
      }

      if (act.phase === 'recover') {
        f.vx *= Math.pow(0.02, dt);
        if (act.t >= m.recover) {
          f.act = null;
          f.state = 'idle';
          f.stateT = 0;
        }
      }
    }

    spawnProjectile(f, m) {
      const speed = m.projSpeed || 600;
      const sx = f.x + Math.cos(f.aimAng) * (f.radius + 10);
      const sy = f.y + Math.sin(f.aimAng) * (f.radius + 10);
      this.projectiles.push({
        id: U.uid('proj'),
        ownerId: f.id,
        team: this.teamOf(f),
        move: m,
        moveId: m.id,
        tell: m.tell,
        beam: Boolean(m.beam),
        x: sx,
        y: sy,
        startX: sx,
        startY: sy,
        vx: Math.cos(f.aimAng) * speed,
        vy: Math.sin(f.aimAng) * speed,
        radius: m.radius || 16,
        dmg: m.dmg * f.st.dmgMult,
        stagger: m.stagger || 0.25,
        knock: m.knock || 120,
        life: 0,
        maxLife: m.projLife || 0.9,
        color: f.form.accent || f.form.color,
        evadedIds: new Set(),
      });
    }

    checkMeleeHits(f, act) {
      const m = act.move;
      const hx = m.kind === 'aoe' ? f.x : f.x + Math.cos(f.aimAng) * (m.reach || 0);
      const hy = m.kind === 'aoe' ? f.y : f.y + Math.sin(f.aimAng) * (m.reach || 0);
      const hitRange = m.radius;

      for (const e of this.enemiesOf(f)) {
        if (act.hitIds.has(e.id)) continue;
        const d = Math.hypot(e.x - hx, e.y - hy);
        if (d > hitRange + e.radius) continue;

        if (e.state === 'dodge' && e.dodge) {
          if (!act.evadedIds.has(e.id)) {
            act.evadedIds.add(e.id);
            this.handleEvade(e, f, m);
          }
          continue;
        }

        act.hitIds.add(e.id);
        act.hitConfirmed = true;
        this.applyHit(f, e, m, act.wasCounter);

        if (m.airFollowVy && (m.launcherVy || 0) < 0) {
          f.vy = Math.min(f.vy, m.airFollowVy);
          f.grounded = false;
        } else if (m.kind === 'homing' || m.kind === 'charge') {
          f.vx *= -0.18;
          f.vy = Math.min(f.vy * 0.25, -90);
        }
      }
    }

    updateProjectiles(dt) {
      for (let i = this.projectiles.length - 1; i >= 0; i--) {
        const p = this.projectiles[i];
        p.life += dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;

        if (
          p.life >= p.maxLife ||
          p.x < 0 ||
          p.x > W ||
          p.y < CEILING_Y - 12 ||
          p.y > GROUND_Y ||
          this.obstacles.some((o) => rectHitsPoint(o, p.x, p.y, p.radius * 0.7))
        ) {
          this.addEffect({ kind: 'spark', x: p.x, y: Math.min(p.y, GROUND_Y), color: p.color, r: p.radius * 1.4, dur: 0.18 });
          const owner = this.byId(p.ownerId);
          if (owner && owner.ai && owner.ai.onMyMoveOutcome) {
            owner.ai.onMyMoveOutcome(p.move, null, p.evadedIds.size > 0 ? 'evaded' : 'whiffed', null);
          }
          this.projectiles.splice(i, 1);
          continue;
        }

        let consumed = false;
        const owner = this.byId(p.ownerId);
        for (const e of this.fighters) {
          if (e.dead || this.teamOf(e) === p.team) continue;
          const d = Math.hypot(e.x - p.x, e.y - p.y);
          if (d <= e.radius + p.radius) {
            if (e.state === 'dodge' && e.dodge) {
              if (!p.evadedIds.has(e.id)) {
                p.evadedIds.add(e.id);
                this.handleEvade(e, owner, p.move);
              }
              continue;
            }
            this.applyHit(owner, e, p.move, false, p);
            consumed = true;
            break;
          }
        }
        if (consumed) {
          this.projectiles.splice(i, 1);
        }
      }
    }

    handleEvade(evader, attacker, move) {
      evader.lastEvadeTime = this.time;
      evader.counterT = Math.max(evader.counterT, 0.48);
      evader.energy = Math.min(100, evader.energy + 4);
      evader.burst = Math.min(100, evader.burst + 8);
      evader.matchStats.evades += 1;
      if (evader.dodge) evader.dodge.evadedAny = true;
      this.addEffect({ kind: 'callout', x: evader.x, y: evader.y - 26, text: 'EVADE', color: '#10b981', dur: 0.45 });
      this.grantExp(evader, 'evade', 1);
      if (evader.ai && evader.ai.onEnemyAttackEnded && attacker) {
        evader.ai.onEnemyAttackEnded(attacker, move, 'dodged');
      }
      this.emit('evade', { evader, attacker, move });
    }

    applyHit(attacker, target, move, wasCounter, proj) {
      if (!target || target.dead) return;

      const attDmg = proj ? proj.dmg : move.dmg * (attacker ? attacker.st.dmgMult : 1);
      const isCrit = attacker && Math.random() < attacker.st.critChance;
      let rawDmg = attDmg * (isCrit ? 1.25 : 1);

      // Check block
      const hitAngleFromTarget = attacker ? U.ang(target, attacker) : Math.atan2(-proj.vy, -proj.vx);
      const facingAttacker = Math.abs(U.angDiff(target.face, hitAngleFromTarget)) < Math.PI * 0.68;
      const blocked = target.state === 'block' && facingAttacker && target.stamina > 2;

      if (blocked) {
        const chip = Math.max(1, rawDmg * (1 - target.st.blockMitigation));
        target.hp = Math.max(0, target.hp - chip);
        target.stamina = Math.max(0, target.stamina - Math.min(14, rawDmg * 0.6));
        target.energy = Math.min(100, target.energy + 3);
        target.burst = Math.min(100, target.burst + 7);
        target.lastBlockTime = this.time;
        target.counterT = Math.max(target.counterT, 0.38);
        target.matchStats.blocks += 1;
        target.matchStats.dmgTaken += chip;
        if (attacker) attacker.matchStats.dmgDealt += chip;

        const kb = (move.knock || 80) * 0.45;
        const ka = proj ? Math.atan2(proj.vy, proj.vx) : U.ang(attacker, target);
        target.vx += Math.cos(ka) * kb;

        this.addEffect({ kind: 'spark', x: target.x, y: target.y, color: '#60a5fa', r: 28, dur: 0.22 });
        this.addEffect({ kind: 'callout', x: target.x, y: target.y - 26, text: `BLOCK -${Math.round(chip)}`, color: '#93c5fd', dur: 0.45 });
        this.grantExp(target, 'block', 1);

        if (attacker && attacker.ai && attacker.ai.onMyMoveOutcome) {
          attacker.ai.onMyMoveOutcome(move, target, 'blocked', attacker.act);
        }
        if (target.ai && target.ai.onEnemyAttackEnded && attacker) {
          target.ai.onEnemyAttackEnded(attacker, move, 'blocked');
        }
        if (target.hp <= 0) this.koFighter(target, attacker);
        return;
      }

      // Check Interrupt or Counter-Punish
      const interrupted = target.state === 'windup' && target.noStagger <= 0;
      const targetWasRecovering = target.state === 'recover';
      const isCounter = wasCounter || targetWasRecovering || (attacker && this.time - attacker.lastEvadeTime < 0.75);

      if (interrupted) rawDmg *= 1.12;
      if (isCounter) rawDmg *= 1.15;

      // Combo Scaling & Counters
      if (attacker) {
        if (attacker.comboTimer > 0) attacker.comboCount += 1;
        else {
          attacker.comboCount = 1;
          attacker.comboAirHits = 0;
        }
        attacker.comboTimer = 1.65;
        if (!target.grounded) {
          attacker.comboAirHits += 1;
          attacker.matchStats.airHits += 1;
        }
        attacker.matchStats.maxCombo = Math.max(attacker.matchStats.maxCombo || 0, attacker.comboCount);
        const scale = Math.max(0.55, 1 - Math.max(0, attacker.comboCount - 2) * 0.06);
        rawDmg *= scale;
      }

      target.comboHitsTaken = target.comboTakenTimer > 0 ? target.comboHitsTaken + 1 : 1;
      target.comboTakenTimer = 1.7;
      target.lastAttackerId = attacker ? attacker.id : null;

      // Combo Hiccup chance when attacker hits rapidly on low stamina or awkward angle mid-combo
      if (attacker && target.comboHitsTaken >= 3 && attacker.stamina < 12) {
        target.hiccupWindow = Math.max(target.hiccupWindow, 0.5);
        target.hiccupAttackerId = attacker.id;
      }

      const finalDmg = Math.max(1, Math.round(rawDmg));
      target.hp = Math.max(0, target.hp - finalDmg);
      target.hitFlash = 0.08;
      target.energy = Math.min(100, target.energy + 4);
      target.burst = Math.min(100, target.burst + 14);
      target.matchStats.dmgTaken += finalDmg;

      if (attacker) {
        attacker.energy = Math.min(100, attacker.energy + 6);
        attacker.burst = Math.min(100, attacker.burst + 4);
        attacker.matchStats.dmgDealt += finalDmg;
        attacker.matchStats.hitsLanded += 1;
      }

      // Apply 2D Side-View Knockback, Launchers, Meteor Dunks & Juggle Lift
      const ka = proj ? Math.atan2(proj.vy, proj.vx) : attacker ? U.ang(attacker, target) : 0;
      const dirX = Math.cos(ka) >= 0 ? 1 : -1;
      const kb = move.knock || 90;
      target.vx = dirX * Math.max(kb * 0.85, Math.abs(target.vx) * 0.35 + kb * 0.65);

      if ((move.launcherVy || 0) < 0) {
        target.vy = move.launcherVy;
        target.grounded = false;
        this.addEffect({ kind: 'callout', x: target.x, y: target.y - 46, text: 'LAUNCH!', color: '#38bdf8', dur: 0.45 });
      } else if ((move.meteorVy || 0) > 0 && !target.grounded) {
        target.vy = move.meteorVy;
      } else if (!target.grounded) {
        // Air-juggle bounce keeps target suspended briefly for multi-hit air combos!
        target.vy = Math.min(target.vy, -195);
      } else {
        target.vy = Math.min(target.vy, -85);
        if (target.vy < -30) target.grounded = false;
      }

      const armorReduction = (target.form && target.form.noStaggerBonus) || 0;
      if (target.noStagger <= 0 && armorReduction < 0.35) {
        const stag = Math.max(0.14, (move.stagger || 0.24) * (1 - armorReduction) + (!target.grounded ? 0.14 : 0));
        target.act = null;
        target.blockT = 0;
        target.state = 'hurt';
        target.stateT = 0;
        target.hurtT = stag;
      }

      // Visual juice & hitstop
      this.addEffect({ kind: 'spark', x: target.x, y: target.y, color: isCrit || isCounter ? '#f5c518' : '#f87171', r: 34, dur: 0.24 });
      if (attacker && attacker.comboCount >= 2) {
        this.addEffect({
          kind: 'callout',
          x: attacker.x,
          y: attacker.y - 54,
          text: `${attacker.comboCount}x${!target.grounded ? ' AIR' : ''} COMBO`,
          color: !target.grounded ? '#38bdf8' : '#facc15',
          dur: 0.55,
        });
      }
      if (interrupted) {
        this.addEffect({ kind: 'callout', x: target.x, y: target.y - 34, text: `INTERRUPT -${finalDmg}`, color: '#fbbf24', dur: 0.55 });
        this.hitstop = Math.max(this.hitstop, 0.045);
        this.shake = Math.min(1, this.shake + 0.35);
      } else if (isCounter) {
        this.addEffect({ kind: 'callout', x: target.x, y: target.y - 34, text: `COUNTER -${finalDmg}`, color: '#f97316', dur: 0.55 });
        this.hitstop = Math.max(this.hitstop, 0.04);
        this.shake = Math.min(1, this.shake + 0.3);
      } else {
        this.addEffect({ kind: 'callout', x: target.x, y: target.y - 24, text: `-${finalDmg}${isCrit ? '!' : ''}`, color: '#fca5a5', dur: 0.42 });
        if (finalDmg >= 16) {
          this.hitstop = Math.max(this.hitstop, 0.035);
          this.shake = Math.min(1, this.shake + 0.25);
        }
      }

      // EXP & Memory updates
      if (attacker) {
        this.grantExp(attacker, 'hitLanded', 1);
        if (interrupted) {
          attacker.matchStats.interrupts += 1;
          this.grantExp(attacker, 'interrupt', 1);
          this.devLog(`${attacker.name} interrupted ${target.name}'s ${target.act ? target.act.move.name : 'attack'} with ${move.name}!`, 'combat');
        }
        if (isCounter) {
          attacker.matchStats.counters += 1;
          this.grantExp(attacker, 'counter', 1);
        }
        if (attacker.ai && attacker.ai.onMyMoveOutcome) {
          attacker.ai.onMyMoveOutcome(move, target, 'landed', attacker.act, { interrupted, isCounter });
        }
      }
      if (target.ai && target.ai.onEnemyAttackEnded && attacker) {
        target.ai.onEnemyAttackEnded(attacker, move, interrupted ? 'interrupted' : 'hitMe');
      }

      this.emit('hit', { attacker, target, move, dmg: finalDmg, interrupted, isCounter });

      if (target.hp <= 0) {
        this.koFighter(target, attacker);
      }
    }

    koFighter(target, killer) {
      if (target.dead) return;
      target.dead = true;
      target.hp = 0;
      target.state = 'ko';
      target.act = null;
      this.hitstop = 0.07;
      this.shake = 0.7;
      this.addEffect({ kind: 'burst', x: target.x, y: target.y, color: '#ef4444', r: 90, dur: 0.55, label: 'K.O.' });
      this.devLog(`${target.name} was knocked out${killer ? ' by ' + killer.name : ''}!`, 'combat');
      this.emit('ko', { target, killer });
    }

    checkMatchEnd() {
      if (this.ended || !this.fightActive) return;

      const alive = this.fighters.filter((f) => !f.dead);
      const aliveTeams = new Set(alive.map((f) => this.teamOf(f)));

      const timedOut = this.fightTime >= 120;
      if (aliveTeams.size > 1 && !timedOut) return;

      this.ended = true;
      this.fightActive = false;

      let winTeam = null;
      if (aliveTeams.size === 1) {
        winTeam = Array.from(aliveTeams)[0];
      } else if (timedOut && alive.length > 0) {
        // Tiebreak by highest average team HP%
        const teamScores = {};
        alive.forEach((f) => {
          const tm = this.teamOf(f);
          if (!teamScores[tm]) teamScores[tm] = { sum: 0, n: 0 };
          teamScores[tm].sum += f.hp / f.maxHp;
          teamScores[tm].n += 1;
        });
        let bestAvg = -1;
        for (const tm of Object.keys(teamScores)) {
          const avg = teamScores[tm].sum / teamScores[tm].n;
          if (avg > bestAvg) {
            bestAvg = avg;
            winTeam = tm;
          }
        }
      }

      this.winnerTeam = winTeam;
      const winners = winTeam ? this.fighters.filter((f) => this.teamOf(f) === winTeam) : [];
      this.winnerNames = winners.map((f) => f.name);

      this.fighters.forEach((f) => {
        const won = winTeam !== null && this.teamOf(f) === winTeam;
        const draw = winTeam === null;
        if (won) {
          f.c.wins = (f.c.wins || 0) + 1;
          this.grantExp(f, 'win', 1);
        } else if (draw) {
          f.c.draws = (f.c.draws || 0) + 1;
        } else {
          f.c.losses = (f.c.losses || 0) + 1;
        }
        if (!f.dead) {
          this.grantExp(f, 'survive', 1);
        }

        // Update long-term opponent records
        this.fighters.forEach((o) => {
          if (o === f || this.teamOf(o) === this.teamOf(f)) return;
          const opp = CSB.Memory.getOpp(f.c, o.c);
          opp.encounters += 1;
          if (won) {
            opp.wins += 1;
            opp.lastResult = 'win';
          } else if (!draw) {
            opp.losses += 1;
            opp.lastResult = 'loss';
          } else {
            opp.lastResult = 'draw';
          }
          opp.rivalry = U.clamp(opp.rivalry * 0.85 + 0.18, 0, 1);
        });

        if (f.ai && f.ai.onFightEnd) f.ai.onFightEnd(won);
      });

      this.devLog(
        winners.length
          ? `Match #${this.matchCount} won by ${this.winnerNames.join(' & ')} in ${this.fightTime.toFixed(1)}s.`
          : `Match #${this.matchCount} ended in a draw.`,
        'combat'
      );

      this.rematchIn = this.s.autoRematch ? 2.2 : 0;
      this.emit('fight_end', { winnerTeam: winTeam, winners: this.winnerNames, duration: this.fightTime });
    }
  }

  CSB.Arena = Arena;
})((globalThis.CSB = globalThis.CSB || {}));
