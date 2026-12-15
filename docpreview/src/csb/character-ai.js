// character ai.js
(function (CSB) {
  const U = CSB.U,
    M = CSB.Memory;

  class CharacterAI {
    constructor(fighter, arena) {
      this.f = fighter;
      this.arena = arena;
      this.c = fighter.c;
      this.timer = Math.random() * 0.06;
      this.currentStrat = 'Skirmish';
      this.stratT = 0;
      this.stratSuccesses = 0;
      this.stratFails = 0;
      this.recentMoves = []; // last 4 move IDs used to avoid mindless spam
      this.enemyTrackers = {}; // per-fight live tracking (combos, observed moves, approaches)
      this.lastInsightMsg = '';
      this.lastInsightTime = -10;
      this.insights = [];
      this.debug = {
        intention: 'Assess',
        strategy: 'Skirmish',
        targetId: null,
        targetName: 'None',
        selectedMoveId: null,
        selectedMoveName: null,
        scores: [],
        threat: {
          level: 0,
          incomingTell: null,
          hitProb: 0,
          projIncoming: false,
          oppVuln: false,
          oppState: 'idle',
        },
        knowledge: 0,
        oppSummary: null,
        recentInsights: [],
      };
    }

    onFightStart() {
      this.timer = Math.random() * 0.04;
      this.enemyTrackers = {};
      this.recentMoves = [];
      this.stratT = 0;
      this.stratSuccesses = 0;
      this.stratFails = 0;
      this.logInsight(`${this.f.name} entered combat analyzing opponent patterns.`, 'ai');
    }

    onFightEnd(won) {
      const target = this.debug.targetId ? this.arena.byId(this.debug.targetId) : null;
      if (target) {
        const learn = this.learnRate();
        M.bump(M.getOpp(this.c, target.c).strat, this.currentStrat, won ? 'landed' : 'whiffed', learn);
        M.bump(this.c.memory.long.general.strat, this.currentStrat, won ? 'landed' : 'whiffed', learn);
        M.recordNote(
          this.c,
          target.c,
          `${won ? 'Won' : 'Lost'} using ${this.currentStrat} (knowledge ${(M.knowledge(this.c, target.c) * 100).toFixed(0)}%).`
        );
      }
    }

    learnRate() {
      const sLearn = (this.arena.s && this.arena.s.learningSpeed) || 1;
      const cLearn = (this.c.intel && this.c.intel.learning) || 1;
      const statBonus = (this.f.st && this.f.st.learnMult) || 1;
      return U.clamp(sLearn * cLearn * statBonus, 0.2, 4);
    }

    logInsight(msg, cat = 'ai') {
      if (!msg) return;
      if (msg === this.lastInsightMsg && this.arena.time - this.lastInsightTime < 2.2) return;
      if (this.arena.time - this.lastInsightTime < 0.75 && cat === 'ai') return;
      this.lastInsightMsg = msg;
      this.lastInsightTime = this.arena.time;
      this.insights.unshift({ t: this.arena.time, msg, cat });
      if (this.insights.length > 24) this.insights.pop();
      this.debug.recentInsights = this.insights.slice(0, 12);
      this.arena.devLog(msg, cat);
    }

    getTracker(enemy) {
      if (!this.enemyTrackers[enemy.id]) {
        this.enemyTrackers[enemy.id] = {
          lastTell: null,
          prevTell: null,
          seqTime: 0,
          approachCount: 0,
          lastDist: U.dist(this.f, enemy),
          startWindupDist: 0,
        };
      }
      return this.enemyTrackers[enemy.id];
    }

    // ---------- event hooks for real learning ----------
    onEnemyWindup(enemy, move) {
      if (!enemy || !move || this.arena.teamOf(enemy) === this.arena.teamOf(this.f)) return;
      const d = U.dist(this.f, enemy);
      const tr = this.getTracker(enemy);
      tr.startWindupDist = d;

      // Gradually record observed tell statistics
      const learn = this.learnRate();
      M.recordTellObservation(
        this.c,
        enemy.c,
        move.tell,
        {
          windup: move.windup,
          reach: (move.reach || 0) + (move.radius || 20),
          travel: move.lunge ? move.lunge * (move.active || 0.2) : move.projSpeed ? move.projSpeed * (move.projLife || 0.8) : 0,
          speed: move.projSpeed || move.lunge || 0,
          kind: move.kind,
        },
        learn
      );

      // Track opponent combo sequences
      if (this.arena.time - tr.seqTime < 2.1 && tr.lastTell) {
        const seqKey = tr.lastTell + '>' + move.tell;
        M.recordCombo(this.c, enemy.c, seqKey, false);
      }
      tr.prevTell = tr.lastTell;
      tr.lastTell = move.tell;
      tr.seqTime = this.arena.time;

      // Reaction trigger: if incoming attack is a real threat and AI is free, re-evaluate promptly!
      const foresight = (this.c.intel && this.c.intel.foresight) || 0.5;
      const reactDelay = this.f.st.reactionTime * (1.25 - foresight * 0.45);
      this.timer = Math.min(this.timer, reactDelay);
    }

    onEnemyAttackEnded(enemy, move, outcome) {
      if (!enemy || !move) return;
      const learn = this.learnRate();
      // outcome: 'hitMe' | 'dodged' | 'blocked' | 'interrupted' | 'whiffed'
      M.recordTellOutcome(this.c, enemy.c, move.tell, outcome, learn);
      const opp = M.getOpp(this.c, enemy.c);
      opp.behavior.samples += 1;

      if (outcome === 'hitMe') {
        const tr = this.getTracker(enemy);
        if (tr.prevTell && this.arena.time - tr.seqTime < 2.2) {
          M.recordCombo(this.c, enemy.c, tr.prevTell + '>' + move.tell, true);
        }
        this.stratFails += 1;
        if (this.debug.intention === 'Approach') opp.approach.intercepted += 1;
        if (this.debug.intention === 'Flank') opp.flank.intercepted += 1;
        M.recordNote(this.c, enemy.c, `Hit by ${move.name} (${move.tell}) — need tighter spacing or evade.`);
      } else if (outcome === 'dodged') {
        this.stratSuccesses += 1;
        M.recordNote(this.c, enemy.c, `Evaded ${move.name} (${move.tell}) cleanly.`);
      } else if (outcome === 'blocked') {
        this.stratSuccesses += 0.6;
      } else if (outcome === 'interrupted') {
        this.stratSuccesses += 1.2;
        opp.interrupts[move.tell] = (opp.interrupts[move.tell] || 0) + 1;
      }
    }

    onMyMoveOutcome(move, target, outcome, act, extra = {}) {
      if (!move) return;
      const learn = this.learnRate();
      const targetEnemy = target || (this.debug.targetId ? this.arena.byId(this.debug.targetId) : null);
      if (targetEnemy && targetEnemy.c) {
        M.recordMyMove(this.c, targetEnemy.c, move.id, outcome, learn);
        const opp = M.getOpp(this.c, targetEnemy.c);

        if (outcome === 'landed') {
          this.stratSuccesses += 1;
          opp.behavior.samples += 1;
          opp.behavior.dodgeRate = U.lerp(opp.behavior.dodgeRate, 0.05, 0.14);
          if (act && act.wasCounter && targetEnemy.ai && targetEnemy.ai.debug.threat) {
            M.recordCounter(this.c, targetEnemy.c, targetEnemy.ai.getLastTell() || 'attack', move.id, true, learn);
          }
          if (extra.interrupted) {
            M.recordNote(this.c, targetEnemy.c, `${move.name} interrupted opponent's startup.`);
          }
        } else if (outcome === 'evaded') {
          this.stratFails += 0.8;
          opp.behavior.samples += 1;
          opp.behavior.dodgeRate = U.lerp(opp.behavior.dodgeRate, 0.92, 0.24);
          M.recordNote(this.c, targetEnemy.c, `${targetEnemy.name} evaded ${move.name}; mixing up timing/angle.`);
          this.logInsight(`${this.f.name} noted ${targetEnemy.name} evaded ${move.name} and is adjusting move selection.`, 'learning');
        } else if (outcome === 'blocked') {
          opp.behavior.samples += 1;
          opp.behavior.blockRate = U.lerp(opp.behavior.blockRate, 0.88, 0.22);
        } else if (outcome === 'whiffed') {
          this.stratFails += 0.6;
        }
      }
    }

    getLastTell() {
      const enemy = this.debug.targetId ? this.arena.byId(this.debug.targetId) : null;
      if (!enemy || !this.enemyTrackers[enemy.id]) return null;
      return this.enemyTrackers[enemy.id].lastTell;
    }

    // ---------- main update ----------
    update(dt) {
      this.timer -= dt;
      this.stratT += dt;

      const f = this.f;
      const urgentBurst =
        (f.hiccupWindow > 0 && f.comboHitsTaken >= 2 && (f.cd.burst || 0) <= 0) ||
        (f.state === 'hurt' && f.comboHitsTaken >= 3 && f.burst >= 80 && (f.cd.burst || 0) <= 0);
      const urgentChain = Boolean(
        f.act &&
          f.act.hitConfirmed &&
          (f.state === 'recover' || (f.state === 'active' && f.act.t >= f.act.move.active * 0.5))
      );

      if (urgentBurst) {
        this.timer = Math.min(this.timer, 0.025);
      } else if (urgentChain) {
        this.timer = Math.min(this.timer, 0.035);
      }

      if (this.timer > 0) {
        // Keep moving smoothly between AI ticks if in move mode
        this.refreshContinuousSteer();
        return;
      }

      const baseInterval = (this.arena.s && this.arena.s.aiInterval) || 0.15;
      const reactionFactor = U.clamp(0.75 + this.f.st.reactionTime, 0.7, 1.15);
      this.timer = U.clamp(baseInterval * reactionFactor, 0.06, 0.28);

      this.decide();
    }

    refreshContinuousSteer() {
      const intent = this.f.intent;
      if (!intent || intent.mode !== 'move') return;
      const target = this.debug.targetId ? this.arena.byId(this.debug.targetId) : null;
      if (!target || target.dead) return;
      intent.faceAng = U.ang(this.f, target);
    }

    // ---------- tactical evaluation ----------
    decide() {
      const f = this.f;
      const enemies = this.arena.enemiesOf(f);
      if (!enemies.length) {
        f.intent = { mode: 'hold' };
        this.debug.intention = 'Hold';
        this.debug.targetName = 'None';
        return;
      }

      const allies = this.arena.alliesOf(f);
      const p = f.c.personality || CSB.Personality.normalize({});
      const intel = f.c.intel || { foresight: 0.5, noise: 0.12, vision: 650, learning: 1 };
      const foresight = U.clamp(intel.foresight ?? 0.55, 0.15, 0.98);
      const noiseAmp = U.clamp(intel.noise ?? 0.12, 0.02, 0.35);

      // 1. Choose primary target (weigh distance, low HP finish, ally protection, threat)
      let target = enemies[0];
      let bestTargetScore = -Infinity;
      let protectAlly = null;

      allies.forEach((ally) => {
        if (ally.hp / ally.maxHp < 0.55 || ally.state === 'hurt') {
          protectAlly = ally;
        }
      });

      for (const e of enemies) {
        const d = U.dist(f, e);
        let tScore = 500 - d;
        tScore += (1 - e.hp / e.maxHp) * 140;
        if (e.state === 'windup' || e.state === 'recover' || e.state === 'hurt') tScore += 65;
        if (protectAlly && U.dist(e, protectAlly) < 160) {
          tScore += 180 * (p.protectiveness ?? 0.5);
        }
        if (tScore > bestTargetScore) {
          bestTargetScore = tScore;
          target = e;
        }
      }

      const dist = U.dist(f, target);
      const absDx = Math.abs(target.x - f.x);
      const angToTarget = U.ang(f, target);
      const oppMem = M.peek(this.c, target.c);
      const knowledge = M.knowledge(this.c, target.c);
      M.recordRangeSample(this.c, target.c, dist);
      const oppPrefRange = M.preferredRangeOf(this.c, target.c);

      // Track relative velocity toward me
      const relVx = target.vx - f.vx;
      const relVy = target.vy - f.vy;
      const toMeX = (f.x - target.x) / Math.max(1, dist);
      const toMeY = (f.y - target.y) / Math.max(1, dist);
      const closingSpeed = relVx * toMeX + relVy * toMeY;
      const recklessApproach = closingSpeed > 180 && dist < 210 && target.state === 'move';

      // 2. Threat assessment (melee windups + projectiles)
      const threat = this.assessThreats(target, foresight);
      const hpPct = f.hp / Math.max(1, f.maxHp);
      const stamPct = f.stamina / Math.max(1, f.st.maxStamina);
      const targetHpPct = target.hp / Math.max(1, target.maxHp);

      // Opponent vulnerability window (recover or hurt)
      let oppVulnTime = 0;
      if (target.state === 'recover' && target.act) {
        oppVulnTime = Math.max(0, target.act.move.recover - target.act.t);
      } else if (target.state === 'hurt') {
        oppVulnTime = Math.max(0, target.hurtT);
      }
      const oppWindupLeft =
        target.state === 'windup' && target.act ? Math.max(0, target.act.move.windup - target.act.t) : 0;

      // Adaptability check: switch strategy if current strategy has stalled
      if (this.stratT > 4.5 && this.stratFails > this.stratSuccesses + 1.5) {
        const adaptShift = p.adaptability ?? 0.6;
        if (Math.random() < adaptShift) {
          this.stratT = 0;
          this.stratFails = 0;
          this.stratSuccesses = 0;
          f.avoidSide = -f.avoidSide || 1;
          this.logInsight(`${f.name} adapted strategy after repeated resistance from ${target.name}.`, 'learning');
        }
      }

      // 3. Build & Score all candidate tactical actions
      const candidates = [];
      const addCand = (action, label, score, meta = {}, why = '') => {
        const jitter = U.gauss() * noiseAmp * 8;
        candidates.push({
          action,
          label,
          score: Number((score + jitter).toFixed(2)),
          rawScore: score,
          meta,
          why,
        });
      };

      // --- 0. COMBO HICCUP FLIP & COMBO BURST ---
      if ((f.cd.burst || 0) <= 0) {
        if (f.hiccupWindow > 0 && f.comboHitsTaken >= 2) {
          const hiccupScore = 96 + foresight * 24 + (p.adaptability ?? 0.6) * 14;
          addCand(
            'burst',
            'Hiccup Flip',
            hiccupScore,
            { mode: 'burst', fromHiccup: true },
            `${f.name} spotted ${target.name}'s combo hiccup and flipped the exchange!`
          );
        } else if (f.burst >= 80 && (f.state === 'hurt' || f.comboHitsTaken >= 2)) {
          const burstScore = 84 + (1 - hpPct) * 20 + Math.min(18, f.comboHitsTaken * 5);
          addCand(
            'burst',
            'Combo Burst',
            burstScore,
            { mode: 'burst', fromHiccup: false },
            `${f.name} spent Burst gauge to shatter ${target.name}'s combo.`
          );
        }
      }

      // --- A. EVADE / DODGE ---
      if ((f.cd.dodge || 0) <= 0 && f.stamina >= f.st.dodgeCost) {
        let evadeScore = -12;
        let evadeWhy = '';
        if (threat.hitProb > 0.25) {
          evadeScore = 36 + threat.hitProb * 72 + (p.caution ?? 0.5) * 14 + (1 - hpPct) * 18;
          if (threat.tellInfo && threat.tellInfo.e) {
            const e = threat.tellInfo.e;
            const conf = threat.tellInfo.conf;
            const dodgedRatio = (e.dodged + 0.5) / (e.dodged + e.hitMe + 1);
            const blockFail = e.hitMe / Math.max(1, e.hitMe + e.blocked + 1);
            evadeScore += conf * (dodgedRatio * 22 + blockFail * 15);
          }
          if (threat.projIncoming) evadeScore += 18;
          if (f.def.id === 'sonic' || f.st.dodgeSpeed > 520) evadeScore += 10;
          evadeWhy = `${f.name} chose to evade because ${target.name}'s ${threat.incomingName || 'attack'} has a ${Math.round(threat.hitProb * 100)}% predicted hit probability.`;
        } else if (hpPct < 0.28 && dist < 95 && target.state === 'active') {
          evadeScore = 52;
          evadeWhy = `${f.name} evaded out of close danger at critical health.`;
        }

        if (evadeScore > 5) {
          const dodgeDir = this.pickSmartDodgeDir(target, threat);
          addCand('dodge', 'Evade', evadeScore, { mode: 'dodge', dir: dodgeDir }, evadeWhy);
        }
      }

      // --- B. BLOCK ---
      if (f.stamina >= 8 && threat.hitProb > 0.28) {
        let blockScore = 22 + threat.hitProb * 54 + (p.patience ?? 0.5) * 16 + (p.caution ?? 0.5) * 16;
        if (stamPct < 0.25) blockScore -= 24;
        if ((f.cd.dodge || 0) > 0) blockScore += 22; // Dodge unavailable -> blocking becomes critical
        if (threat.tellInfo && threat.tellInfo.e) {
          const e = threat.tellInfo.e;
          const conf = threat.tellInfo.conf;
          const blockSuccess = (e.blocked + 0.5) / (e.blocked + e.hitMe + 1);
          blockScore += conf * (blockSuccess * 24 - (1 - blockSuccess) * 18);
        }
        const blockWhy = `${f.name} raised guard against ${threat.incomingName || 'incoming strike'} (${Math.round(threat.hitProb * 100)}% threat).`;
        addCand('block', 'Block', blockScore, { mode: 'block', dur: 0.26, faceAng: angToTarget }, blockWhy);
      }

      // --- C. TRANSFORM ---
      const unlockedForms = f.c.unlockedForms || ['base'];
      for (const fid of unlockedForms) {
        if (fid === 'base' || fid === f.formId) continue;
        const fm = CSB.Characters.getForm(f.def, fid);
        if (!fm) continue;
        // Require energy buffer so AI doesn't transform and immediately drop out
        if (f.energy < (fm.enterEnergy || 40) + 12) continue;

        let tScore = 10;
        const fightPressure = (1 - hpPct) * 35 + (target.formId !== 'base' ? 28 : 0) + (target.c.level > f.c.level ? 18 : 0);
        const oppIsHeavyClose = target.def.id === 'titan' || (oppPrefRange === 'close' && (oppMem?.behavior?.aggression ?? 0.5) > 0.6);

        if (fm.id === 'werehog') {
          tScore += fightPressure * 0.9 + (oppIsHeavyClose ? 24 : -6) + (hpPct < 0.6 ? 26 : 0);
        } else if (fm.id === 'super') {
          tScore += fightPressure * 0.85 + (f.energy >= 60 ? 22 : 0) + (p.confidence ?? 0.5) * 14;
        } else if (fm.id === 'hyper') {
          tScore += fightPressure + (f.energy >= 82 ? 32 : -22) + (targetHpPct > 0.4 ? 14 : -15);
        } else if (fm.id === 'kaioken') {
          tScore += fightPressure * 0.9 + (f.energy >= 42 ? 26 : 0) + (p.aggression ?? 0.5) * 14;
        } else if (fm.id === 'ssj') {
          tScore += fightPressure * 0.95 + (f.energy >= 58 ? 28 : 0) + (p.confidence ?? 0.5) * 14;
        } else if (fm.id === 'ssjg') {
          tScore += fightPressure + (f.energy >= 72 ? 30 : -12) + (targetHpPct > 0.3 ? 12 : -10);
        } else if (fm.id === 'ssb') {
          tScore += fightPressure + (f.energy >= 84 ? 36 : -24) + (targetHpPct > 0.38 ? 16 : -15);
        } else {
          tScore += fightPressure + (f.energy >= 60 ? 18 : 0);
        }

        // Don't transform when an attack is about to hit us right this instant!
        if (threat.hitProb > 0.55) tScore -= 55;
        // Don't transform when target is nearly dead
        if (targetHpPct < 0.16) tScore -= 35;

        if (tScore > 42) {
          addCand(
            'transform:' + fm.id,
            `Transform: ${fm.name}`,
            tScore,
            { mode: 'transform', formId: fm.id },
            `${f.name} transformed into ${fm.name} (${Math.round(f.energy)} energy) for ${fm.tacticalRole} advantage.`
          );
        }
      }

      // --- C2. JUMP / LAUNCHER AIR-CHASE ---
      const canJumpNow = (f.cd.jump || 0) <= 0 && (f.grounded || (f.airJumps || 0) > 0);
      const justLandedLauncher = Boolean(
        f.act &&
          f.act.hitConfirmed &&
          (f.state === 'recover' || f.state === 'active') &&
          (f.act.move.launcherVy || 0) < 0 &&
          (!target.grounded || target.vy < -40)
      );
      if (justLandedLauncher && (f.cd.jump || 0) <= 0) {
        addCand(
          'jump_chase',
          'Air Chase Jump',
          98,
          { mode: 'jump', vx: (target.x - f.x) * 2.5, powerMult: 1.05 },
          `${f.name} launched ${target.name} and jumped immediately to extend an air combo!`
        );
      } else if (canJumpNow && target.y < f.y - 46 && absDx < 260) {
        const airJumpScore =
          50 +
          (target.state === 'hurt' ? 28 : 0) +
          (p.aggression ?? 0.5) * 14 +
          (f.def.id === 'goku' ? 10 : 0);
        addCand(
          'jump',
          'Jump Engage',
          airJumpScore,
          { mode: 'jump', vx: (target.x - f.x) * 2.1, powerMult: 1 },
          `${f.name} leaped into the air to intercept ${target.name}.`
        );
      } else if (canJumpNow && f.grounded && threat.projIncoming && Math.abs(threat.projSource?.vy || 0) < 120) {
        addCand(
          'jump',
          'Jump Evade',
          56 + foresight * 22,
          { mode: 'jump', vx: (target.x - f.x) * 1.6, powerMult: 1 },
          `${f.name} vaulted over incoming projectile fire.`
        );
      }

      // --- D. SPECIFIC ATTACK MOVES ---
      const moves = this.arena.getMoves(f);
      const lineBlocked = this.arena.lineBlocked(f, target);
      const oppDodgeRate = oppMem ? oppMem.behavior.dodgeRate : 0.2;
      const bestLearnedCounter = target.state === 'windup' && target.act ? M.bestCounterFor(this.c, target.c, target.act.move.tell) : null;
      const inChainWindow = Boolean(
        f.act &&
          f.act.hitConfirmed &&
          (f.state === 'recover' || (f.state === 'active' && f.act.t >= f.act.move.active * 0.52))
      );

      for (const m of moves) {
        const canChain =
          inChainWindow &&
          f.act.move.id !== m.id &&
          ((f.act.move.cancelInto || []).includes(m.id) || !f.grounded || m.kind === 'homing');

        if (inChainWindow && !canChain) continue;
        if ((f.cd[m.id] || 0) > 0 && !canChain) continue;
        if (f.stamina < m.cost) continue;

        const effRange = this.moveEffectiveRange(m);
        const minRange = m.minRange || 0;

        // Predict target position at windup completion if intelligent
        const leadT = m.windup * foresight;
        const predX = target.x + target.vx * leadT;
        const predY = target.y + target.vy * leadT;
        const predDist = Math.hypot(predX - f.x, predY - f.y);

        // Feasibility check
        if (predDist > effRange + 22 && dist > effRange + 16) continue;
        if (dist < minRange * 0.72 && m.kind !== 'aoe') continue;
        if (lineBlocked && (m.kind === 'projectile' || m.kind === 'charge')) continue;

        let score = 26;
        let reasonTag = 'tactical spacing';

        // Damage & Speed efficiency
        score += m.dmg * 1.15;
        score += (0.45 - Math.min(0.45, m.windup)) * 34;

        // Range fit
        if (m.kind === 'projectile') {
          if (dist >= (m.minRange || 100)) {
            score += 24 + (p.caution ?? 0.5) * 12;
            if (m.beam && dist > 140) score += 10;
            reasonTag = 'ranged zoning';
          } else {
            score -= 28;
          }
        } else if (m.kind === 'homing') {
          if (dist >= 60 && dist <= effRange) {
            score += 24 + (target.state === 'recover' || !target.grounded ? 16 : 0);
            reasonTag = 'homing gap-close';
          }
        } else if (m.kind === 'charge') {
          if (dist >= (m.minRange || 80) && dist <= effRange) {
            score += 18 + (p.aggression ?? 0.5) * 14;
            if (target.state === 'move' && closingSpeed < -80) score += 16; // catch retreating foe
            reasonTag = 'high-speed rush';
          }
        } else if (m.kind === 'aoe') {
          if (dist <= m.radius + target.radius - 4) {
            score += 22;
            if (enemies.filter((e) => U.dist(f, e) <= m.radius + 20).length > 1) score += 22;
            if (oppDodgeRate > 0.45) score += 12; // AOE catches dodgy targets better than linear strikes
            reasonTag = 'close-range burst';
          } else {
            score -= 24;
          }
        } else {
          // melee
          if (dist <= m.reach + m.radius + target.radius) {
            score += 22;
            if ((m.launcherVy || 0) < 0 && target.grounded && stamPct > 0.4) score += 12;
            if ((m.meteorVy || 0) > 0 && !target.grounded) score += 18;
            reasonTag = 'close exchange';
          } else {
            score -= 22;
          }
        }

        // Goku aggressive rushdown biases
        if (f.def.id === 'goku') {
          if (m.id === 'rising_upper' && target.grounded && dist < 85) score += 14;
          if ((m.id === 'vanish_strike' || m.id === 'kaioken_rush') && dist >= 65) score += 12;
          if (m.id === 'meteor_smash' && !target.grounded) score += 18;
          if (m.id === 'kamehameha' && (dist > 145 || canChain)) score += 12;
        }

        // Active combo chain continuation bonus
        if (canChain) {
          score += 38 + (f.def.id === 'goku' ? 12 : 0) + (!target.grounded ? 14 : 0);
          reasonTag = !target.grounded ? 'air combo link' : 'combo chain';
        }

        // Punish / Counter / Interrupt windows
        if (oppVulnTime > 0.08) {
          if (m.windup <= oppVulnTime + 0.14) {
            score += 36 * foresight + m.dmg * 0.6;
            if (reasonTag !== 'air combo link' && reasonTag !== 'combo chain') reasonTag = 'whiff/recovery punish';
          } else if (!canChain) {
            score -= 18;
          }
        }

        if (f.counterT > 0 && m.windup <= 0.24) {
          score += 34;
          reasonTag = 'counter-strike';
        }

        if (oppWindupLeft > 0.08) {
          if (m.windup + 0.04 < oppWindupLeft && target.noStagger <= 0 && dist <= effRange) {
            score += 34 * foresight;
            reasonTag = 'startup interrupt';
          } else if (threat.hitProb > 0.45 && !canChain) {
            score -= 32; // Don't trade blindly into an incoming hit we'll lose!
          }
        }

        if (bestLearnedCounter && bestLearnedCounter.moveId === m.id && target.state === 'windup') {
          score += 24 * bestLearnedCounter.score;
          reasonTag = 'learned counter';
        }

        // Reckless opponent approach -> counter with fast melee/AOE!
        if (recklessApproach && m.windup <= 0.22 && dist < 130) {
          score += 20;
          reasonTag = 'intercepting reckless approach';
        }

        // Learned Move Performance & Adaptation (avoid moves opponent repeatedly evades/punishes!)
        const mp = M.moveProfile(this.c, target.c, m.id);
        if (mp.n >= 2) {
          const adaptWeight = 0.5 + (p.adaptability ?? 0.6) * 0.7;
          score += (mp.rate - 0.5) * 32 * adaptWeight;
          if (mp.evadeRate > 0.45 && !canChain) {
            score -= mp.evadeRate * 36 * adaptWeight;
            if (m.id === 'spin_dash' || m.windup > 0.28) {
              this.logInsight(`${f.name} avoided ${m.name} because ${target.name} has repeatedly evaded or punished it.`, 'learning');
            }
          }
          if (mp.whiffRate > 0.5 && !canChain) score -= mp.whiffRate * 22 * adaptWeight;
          if (mp.blockRate > 0.6 && m.dmg < 12) score -= 12;
        } else {
          // Curiosity explores untested moves
          score += (p.curiosity ?? 0.5) * 10;
        }

        // Anti-spam variety decay
        const repeatCount = this.recentMoves.filter((id) => id === m.id).length;
        if (repeatCount > 0 && oppVulnTime <= 0.08 && !canChain) {
          score -= repeatCount * (11 + (p.unpredictability ?? 0.5) * 8);
        }

        // Stamina conservation
        if (stamPct < 0.28 && !canChain) {
          score -= m.cost * 2.2;
        } else if (f.stamina - m.cost < f.st.dodgeCost && threat.level > 0.35 && !canChain) {
          score -= 18; // keep enough stamina to dodge!
        }

        // Personality alignment
        score += (p.aggression ?? 0.5) * 10 + (p.confidence ?? 0.5) * 6 - (p.caution ?? 0.5) * 6;

        const why = `${f.name} selected ${m.name} for ${reasonTag} at ${Math.round(dist)}px.`;
        const intentLabel =
          reasonTag === 'air combo link'
            ? 'Air Combo'
            : reasonTag === 'combo chain'
            ? 'Combo Chain'
            : reasonTag === 'startup interrupt'
            ? 'Interrupt'
            : reasonTag === 'whiff/recovery punish'
            ? 'Punish'
            : reasonTag === 'counter-strike'
            ? 'Counter'
            : `Attack: ${m.name}`;
        addCand('attack:' + m.id, intentLabel, score, { mode: 'attack', moveId: m.id, targetId: target.id, moveName: m.name }, why);
      }

      // --- E. TACTICAL MOVEMENT & POSITIONING (Side-View Ground + Platforms) ---
      const prefIdealRange = this.computePreferredRange(f, moves, target, oppPrefRange);
      const steered = (tx, ty, speedMult, extra = {}) =>
        Object.assign(this.steerAroundObstacles(f, tx, ty, speedMult, angToTarget), extra);
      const needJumpUp = target.y < f.y - 52 && absDx < 230 && (f.cd.jump || 0) <= 0;
      const needDropDown = target.y > f.y + 62 && f.grounded && f.y < this.arena.groundY - f.radius - 10;

      // Approach / Chase
      if (dist > prefIdealRange + 14 || absDx > prefIdealRange + 14) {
        const approachPenalty = oppMem ? (oppMem.approach.intercepted / Math.max(3, oppMem.approach.tries + 3)) * 22 : 0;
        let appScore =
          28 +
          U.clamp((dist - prefIdealRange) * 0.14, 0, 32) +
          (p.aggression ?? 0.5) * 18 +
          (p.confidence ?? 0.5) * 10 -
          approachPenalty;
        if (target.state === 'hurt' || target.state === 'recover' || targetHpPct < 0.3) appScore += 18;
        if (f.def.id === 'goku') appScore += 14;
        if (stamPct < 0.2) appScore -= 24;

        const isChase = closingSpeed < -70 || targetHpPct < 0.3 || target.state === 'hurt';
        const pos = steered(target.x, target.y, isChase ? 1.04 : 0.94, {
          wantJump: needJumpUp,
          dropThrough: needDropDown,
        });
        addCand(
          isChase ? 'chase' : 'approach',
          isChase ? 'Chase' : 'Approach',
          appScore,
          pos,
          `${f.name} ${isChase ? 'chased' : 'approached'} ${target.name} to close into ${Math.round(prefIdealRange)}px range.`
        );
      }

      // Cross-Up / Flank (aerial cross-up or lateral pressure in 2D side-view)
      if (dist > 45 && dist < 300) {
        const crossSide = target.x >= f.x ? 1 : -1;
        const fx = U.clamp(target.x + crossSide * 72, 34, this.arena.w - 34);
        const interceptRate = oppMem ? oppMem.approach.intercepted / Math.max(2, oppMem.approach.tries + 2) : 0;
        let flankScore = 22 + interceptRate * 30 + (p.adaptability ?? 0.5) * 14 + (p.unpredictability ?? 0.5) * 10;
        if (f.def.id === 'sonic' || f.def.id === 'goku') flankScore += 8;
        addCand(
          'flank',
          'Cross-Up',
          flankScore,
          steered(fx, target.y, 0.96, { wantJump: absDx < 120 && f.grounded }),
          `${f.name} pressured with a cross-up angle against ${target.name}.`
        );
      }

      // Footsies / Spacing
      if (absDx >= 55 && absDx <= 260) {
        const dirAway = f.x >= target.x ? 1 : -1;
        const idealX = U.clamp(target.x + dirAway * prefIdealRange, 34, this.arena.w - 34);
        let circleScore = 18 + (p.patience ?? 0.5) * 16 + (p.caution ?? 0.5) * 10;
        if (stamPct < 0.45) circleScore += 14;
        if (this.arena.fightTime > 8 && Math.abs(f.vx) < 35) circleScore -= 10;
        if (threat.level < 0.15 && stamPct > 0.65 && (p.aggression ?? 0.5) > 0.5) circleScore -= 14;

        addCand(
          'circle',
          'Spacing',
          circleScore,
          steered(idealX, f.y, 0.78),
          `${f.name} adjusted spacing at ${Math.round(dist)}px to read ${target.name}'s openings.`
        );
      }

      // Maintain Distance (for zoners or projectile setups)
      if (moves.some((m) => m.kind === 'projectile') && dist < 170) {
        const backDir = f.x >= target.x ? 1 : -1;
        const mx = U.clamp(f.x + backDir * 125, 36, this.arena.w - 36);
        const maintScore = 24 + (p.caution ?? 0.5) * 18 + (p.patience ?? 0.5) * 12 + (oppPrefRange === 'close' ? 16 : 0) - (f.def.id === 'goku' ? 18 : 0);
        addCand(
          'maintain',
          'Maintain Range',
          maintScore,
          steered(mx, f.y, 0.85),
          `${f.name} created space to keep ranged tools viable.`
        );
      }

      // Retreat (low stamina / critical HP / high close threat)
      if (stamPct < 0.28 || (hpPct < 0.35 && dist < 130)) {
        const backDir = f.x >= target.x ? 1 : -1;
        const rx = U.clamp(f.x + backDir * 145, 36, this.arena.w - 36);
        let retScore = 24 + (1 - stamPct) * 42 + (1 - hpPct) * 28 + (p.caution ?? 0.5) * 16 - (p.riskTolerance ?? 0.5) * 14;
        if (dist < 100 && stamPct < 0.22) retScore += 20;
        addCand(
          'retreat',
          'Retreat',
          retScore,
          steered(rx, f.y, 0.95, { wantJump: f.grounded && dist < 90 }),
          `${f.name} disengaged to recover stamina (${Math.round(stamPct * 100)}%) and reset spacing.`
        );
      }

      // Protect Ally (team fights)
      if (protectAlly) {
        const threatToAlly = enemies.reduce((best, e) => (!best || U.dist(e, protectAlly) < U.dist(best, protectAlly) ? e : best), null);
        if (threatToAlly) {
          const midX = (protectAlly.x + threatToAlly.x) * 0.5;
          const midY = (protectAlly.y + threatToAlly.y) * 0.5;
          const protScore = 26 + (p.protectiveness ?? 0.5) * 42 + (1 - protectAlly.hp / protectAlly.maxHp) * 24;
          addCand(
            'protect',
            'Protect Ally',
            protScore,
            steered(midX, midY, 1.0, { wantJump: midY < f.y - 55 }),
            `${f.name} moved to screen vulnerable ally ${protectAlly.name}.`
          );
        }
      }

      // Wait / Bait (patient resource recovery when safe)
      if (dist > 140 && threat.level < 0.2 && stamPct < 0.75) {
        const waitScore = 14 + (p.patience ?? 0.5) * 22 + (1 - stamPct) * 24 - (p.aggression ?? 0.5) * 16;
        addCand('wait', 'Wait / Bait', waitScore, { mode: 'hold', faceAng: angToTarget }, `${f.name} held stance to recover stamina and bait ${target.name}.`);
      }

      // 4. Select best scored candidate
      candidates.sort((a, b) => b.score - a.score);
      const chosen = candidates[0] || {
        action: 'approach',
        label: 'Approach',
        score: 20,
        meta: steered(target.x, target.y, 0.9),
        why: `${f.name} closed distance.`,
      };

      // Record move selection & approach tracking
      if (chosen.action.startsWith('attack:')) {
        const mid = chosen.meta.moveId;
        this.recentMoves.push(mid);
        if (this.recentMoves.length > 4) this.recentMoves.shift();
      } else if (chosen.action === 'approach') {
        M.getOpp(this.c, target.c).approach.tries += 1;
      } else if (chosen.action === 'flank') {
        M.getOpp(this.c, target.c).flank.tries += 1;
      }

      // Determine high-level strategy label
      this.currentStrat = this.deriveStrategy(chosen, f, target, stamPct, oppPrefRange);

      // Apply intent to fighter
      f.intent = chosen.meta;

      // Update debug observability snapshot
      this.debug.intention = chosen.label;
      this.debug.strategy = this.currentStrat;
      this.debug.targetId = target.id;
      this.debug.targetName = target.name;
      this.debug.selectedMoveId = chosen.meta.moveId || null;
      this.debug.selectedMoveName = chosen.meta.moveName || null;
      this.debug.scores = candidates.slice(0, 6).map((c) => ({
        action: c.action,
        label: c.label,
        score: c.score,
      }));
      this.debug.threat = threat;
      this.debug.knowledge = knowledge;
      this.debug.oppSummary = this.buildOppSummary(target);

      if (
        chosen.why &&
        (chosen.action === 'burst' ||
          chosen.action === 'dodge' ||
          chosen.action.startsWith('transform') ||
          chosen.label === 'Interrupt' ||
          chosen.label === 'Punish' ||
          chosen.label === 'Counter')
      ) {
        this.logInsight(chosen.why, 'ai');
      }
    }

    assessThreats(primaryTarget, foresight) {
      const f = this.f;
      let maxHitProb = 0;
      let incomingTell = null;
      let incomingName = null;
      let tellInfo = null;
      let projIncoming = false;
      let projSource = null;

      // Check enemy melee/charge/aoe windups and actives
      for (const e of this.arena.enemiesOf(f)) {
        if ((e.state === 'windup' || e.state === 'active') && e.act && e.act.move) {
          const m = e.act.move;
          const d = U.dist(f, e);
          const effReach = this.moveEffectiveRange(m) + f.radius;
          const ti = M.tellInfo(this.c, e.c, m.tell);

          // Use observed tell memory if available, otherwise estimate visually by intelligence
          const estReach = ti.e && ti.conf > 0.35 ? U.lerp(effReach, ti.e.reach + ti.e.travel, ti.conf) : effReach;
          const attAng = Number.isFinite(e.aimAng) ? e.aimAng : e.face;
          const facingMe = m.kind === 'aoe' || Math.abs(U.angDiff(attAng, U.ang(e, f))) < 0.78;

          if (d <= estReach + 35 && facingMe) {
            const distFactor = U.clamp(1 - Math.max(0, d - estReach * 0.45) / Math.max(40, estReach), 0.15, 1);
            const memHitRate = ti.e ? (ti.e.hitMe + 0.5) / (ti.e.hitMe + ti.e.dodged + ti.e.blocked + 1) : 0.55;
            const prob = U.clamp(distFactor * (0.55 + foresight * 0.35) * (0.65 + memHitRate * 0.5), 0, 0.98);
            if (prob > maxHitProb) {
              maxHitProb = prob;
              incomingTell = m.tell;
              incomingName = m.name;
              tellInfo = ti;
            }
          }
        }
      }

      // Check incoming projectiles
      for (const p of this.arena.projectiles) {
        if (p.team === this.arena.teamOf(f)) continue;
        const dx = f.x - p.x;
        const dy = f.y - p.y;
        const pSpeed = Math.hypot(p.vx, p.vy) || 1;
        const dot = (dx * p.vx + dy * p.vy) / pSpeed;
        if (dot > -10 && dot < pSpeed * 0.65) {
          const perp = Math.abs(dx * p.vy - dy * p.vx) / pSpeed;
          if (perp <= p.radius + f.radius + 18) {
            const prob = U.clamp((1 - dot / (pSpeed * 0.7)) * (0.6 + foresight * 0.35), 0.35, 0.96);
            if (prob > maxHitProb) {
              maxHitProb = prob;
              projIncoming = true;
              projSource = p;
              incomingTell = p.tell;
              incomingName = p.move ? p.move.name : 'Projectile';
            }
          }
        }
      }

      return {
        level: U.clamp(maxHitProb, 0, 1),
        hitProb: maxHitProb,
        incomingTell,
        incomingName,
        tellInfo,
        projIncoming,
        projSource,
        oppVuln: primaryTarget.state === 'recover' || primaryTarget.state === 'hurt',
        oppState: primaryTarget.state,
      };
    }

    pickSmartDodgeDir(target, threat) {
      const f = this.f;
      let baseAngle;
      if (threat.projIncoming && threat.projSource) {
        // Dodge up or away from horizontal projectile in side-view
        baseAngle = f.grounded ? -Math.PI * 0.52 : Math.PI * (f.x < target.x ? 1 : 0);
      } else {
        const awayDir = f.x >= target.x ? 1 : -1;
        // Hop diagonally back or cross-up diagonally above
        baseAngle = awayDir > 0 ? -0.42 : -Math.PI + 0.42;
      }

      const testAngles = [baseAngle, baseAngle > -Math.PI * 0.5 ? 0 : Math.PI, -Math.PI * 0.5, 0, Math.PI];
      const maxY = (this.arena.groundY || this.arena.h) - f.radius;
      const minY = (this.arena.ceilingY || 44) + f.radius;
      for (const a of testAngles) {
        const tx = f.x + Math.cos(a) * 85;
        const ty = f.y + Math.sin(a) * 65;
        if (tx > 30 && tx < this.arena.w - 30 && ty > minY && ty < maxY) {
          return a;
        }
      }
      return baseAngle;
    }

    steerAroundObstacles(f, tx, ty, speedMult, faceAng) {
      const minY = (this.arena.ceilingY || 44) + f.radius;
      const maxY = (this.arena.groundY || this.arena.h) - f.radius;
      const dest = { x: U.clamp(tx, 26, this.arena.w - 26), y: U.clamp(ty, minY, maxY) };
      if (!this.arena.lineBlocked(f, dest)) {
        return { mode: 'move', tx: dest.x, ty: dest.y, speedMult, faceAng };
      }
      const directAng = U.ang(f, dest);
      const side = f.avoidSide || 1;
      for (const offset of [0.65 * side, -0.65 * side, 1.15 * side, -1.15 * side]) {
        const a = directAng + offset;
        const wx = U.clamp(f.x + Math.cos(a) * 90, 26, this.arena.w - 26);
        const wy = U.clamp(f.y + Math.sin(a) * 90, minY, maxY);
        if (!this.arena.lineBlocked(f, { x: wx, y: wy })) {
          return { mode: 'move', tx: wx, ty: wy, speedMult, faceAng };
        }
      }
      return { mode: 'move', tx: dest.x, ty: dest.y, speedMult, faceAng };
    }

    moveEffectiveRange(m) {
      if (!m) return 40;
      if (m.kind === 'projectile') return (m.projSpeed || 600) * (m.projLife || 0.8) * 0.82;
      if (m.kind === 'aoe') return m.radius + 10;
      if (m.kind === 'charge' || m.kind === 'homing') return (m.lunge || 450) * (m.active || 0.25) + m.radius + (m.reach || 10);
      return (m.reach || 30) + (m.radius || 22);
    }

    computePreferredRange(f, moves, target, oppPrefRange) {
      const hasProj = moves.some((m) => m.kind === 'projectile');
      const p = f.c.personality || {};
      if (f.def.id === 'goku') return 64;
      if (f.formId === 'werehog' || f.def.id === 'titan') return 58;
      if (f.def.id === 'volt' && hasProj) return 210;
      if (hasProj && (p.caution ?? 0.5) > 0.6) return 175;
      if (oppPrefRange === 'far' && f.def.id === 'sonic') return 62; // close down zoners!
      return f.def.id === 'sonic' ? 74 : 84;
    }

    deriveStrategy(chosen, f, target, stamPct, oppPrefRange) {
      if (chosen.action === 'burst') return 'Combo Reversal';
      if (f.formId === 'super' || f.formId === 'hyper' || f.formId === 'kaioken' || f.formId === 'ssj' || f.formId === 'ssjg' || f.formId === 'ssb') {
        return 'Overdrive Pressure';
      }
      if (chosen.label === 'Air Combo' || chosen.action === 'jump_chase' || (!f.grounded && !target.grounded && chosen.action.startsWith('attack:'))) {
        return 'Aerial Combo';
      }
      if (chosen.action === 'protect') return 'Ally Protection';
      if (chosen.action === 'retreat' || stamPct < 0.25) return 'Resource Recovery';
      if (chosen.label === 'Interrupt' || chosen.label === 'Punish' || chosen.label === 'Counter') return 'Counter-Punish';
      if (chosen.action === 'flank') return 'Cross-Up Pressure';
      if (chosen.action === 'dodge' || chosen.action === 'block') return 'Bait & Evade';
      if (chosen.meta && chosen.meta.moveId && this.arena.getMove(f, chosen.meta.moveId)?.kind === 'projectile') return 'Ranged Zoning';
      if (oppPrefRange === 'far' && (f.def.id === 'sonic' || f.def.id === 'goku')) return 'Gap-Close Rushdown';
      if (f.def.id === 'goku') return 'Saiyan Rushdown';
      return (f.c.personality?.aggression ?? 0.5) > 0.6 ? 'Rushdown' : 'Tactical Skirmish';
    }

    buildOppSummary(target) {
      const r = M.peek(this.c, target.c);
      if (!r) return null;
      const topTells = Object.entries(r.tells || {})
        .map(([tell, e]) => ({
          tell,
          seen: e.seen || e.n || 0,
          conf: M.conf(e),
          hitMe: Math.round(e.hitMe || 0),
          dodged: Math.round(e.dodged || 0),
          blocked: Math.round(e.blocked || 0),
          windup: Number((e.windup || 0).toFixed(2)),
        }))
        .sort((a, b) => b.seen - a.seen)
        .slice(0, 5);

      const moveRates = Object.keys(r.my || {})
        .map((id) => {
          const prof = M.moveProfile(this.c, target.c, id);
          return { id, tried: Math.round(prof.n), rate: Number(prof.rate.toFixed(2)), evadeRate: Number(prof.evadeRate.toFixed(2)) };
        })
        .sort((a, b) => b.tried - a.tried);

      const combos = Object.entries(r.combos || {})
        .filter(([, v]) => v.seen >= 2)
        .map(([seq, v]) => ({ seq, seen: v.seen, hitMe: v.hitMe }))
        .sort((a, b) => b.seen - a.seen)
        .slice(0, 3);

      return {
        encounters: r.encounters,
        wins: r.wins,
        losses: r.losses,
        rivalry: Number((r.rivalry || 0).toFixed(2)),
        preferredRange: M.preferredRangeOf(this.c, target.c) || 'observing',
        dodgeTendency: Number((r.behavior?.dodgeRate ?? 0.2).toFixed(2)),
        blockTendency: Number((r.behavior?.blockRate ?? 0.2).toFixed(2)),
        topTells,
        bestMoves: moveRates.filter((m) => m.rate >= 0.45).slice(0, 3),
        avoidedMoves: moveRates.filter((m) => m.tried >= 2 && m.evadeRate >= 0.4).slice(0, 3),
        combos,
        notes: (r.notes || []).slice(-4).reverse(),
      };
    }
  }

  CSB.CharacterAI = CharacterAI;
})((globalThis.CSB = globalThis.CSB || {}));
