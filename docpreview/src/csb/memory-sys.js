// memory sys.js
(function (CSB) {
  const U = CSB.U;

  function ensureOpp(opp, fallbackId) {
    const r = opp && typeof opp === 'object' ? opp : {};
    return {
      id: r.id || fallbackId || 'unknown',
      name: r.name || 'Opponent',
      defId: r.defId || 'sonic',
      firstSeen: Number(r.firstSeen) || Date.now(),
      encounters: Math.max(0, Number(r.encounters) || 0),
      wins: Math.max(0, Number(r.wins) || 0),
      losses: Math.max(0, Number(r.losses) || 0),
      lastResult: r.lastResult || null,
      rivalry: U.clamp(Number(r.rivalry) || 0, 0, 1),
      tells: r.tells && typeof r.tells === 'object' ? r.tells : {},
      my: r.my && typeof r.my === 'object' ? r.my : {},
      strat: r.strat && typeof r.strat === 'object' ? r.strat : {},
      approach: r.approach && typeof r.approach === 'object' ? { tries: r.approach.tries || 0, intercepted: r.approach.intercepted || 0 } : { tries: 0, intercepted: 0 },
      flank: r.flank && typeof r.flank === 'object' ? { tries: r.flank.tries || 0, intercepted: r.flank.intercepted || 0 } : { tries: 0, intercepted: 0 },
      counters: r.counters && typeof r.counters === 'object' ? r.counters : {},
      combos: r.combos && typeof r.combos === 'object' ? r.combos : {},
      interrupts: r.interrupts && typeof r.interrupts === 'object' ? r.interrupts : {},
      rangeProfile:
        r.rangeProfile && typeof r.rangeProfile === 'object'
          ? {
              close: Number(r.rangeProfile.close) || 0,
              mid: Number(r.rangeProfile.mid) || 0,
              far: Number(r.rangeProfile.far) || 0,
              avgDist: Number(r.rangeProfile.avgDist) || 0,
              n: Number(r.rangeProfile.n) || 0,
            }
          : { close: 0, mid: 0, far: 0, avgDist: 0, n: 0 },
      behavior:
        r.behavior && typeof r.behavior === 'object'
          ? {
              dodgeRate: U.clamp(Number(r.behavior.dodgeRate) || 0.2, 0, 1),
              blockRate: U.clamp(Number(r.behavior.blockRate) || 0.2, 0, 1),
              aggression: U.clamp(Number(r.behavior.aggression) || 0.5, 0, 1),
              samples: Number(r.behavior.samples) || 0,
            }
          : { dodgeRate: 0.2, blockRate: 0.2, aggression: 0.5, samples: 0 },
      notes: Array.isArray(r.notes) ? r.notes.slice(-24) : [],
    };
  }

  const M = (CSB.Memory = {
    newMemory() {
      return {
        long: {
          opponents: {},
          general: {
            my: {},
            strat: {},
            combos: {},
            observed: {},
            avgTravel: 0,
            travelN: 0,
          },
        },
      };
    },

    ensureMemory(mem) {
      const base = M.newMemory();
      if (!mem || typeof mem !== 'object' || !mem.long || typeof mem.long !== 'object') {
        return base;
      }
      const gen = mem.long.general && typeof mem.long.general === 'object' ? mem.long.general : {};
      base.long.general = {
        my: gen.my && typeof gen.my === 'object' ? gen.my : {},
        strat: gen.strat && typeof gen.strat === 'object' ? gen.strat : {},
        combos: gen.combos && typeof gen.combos === 'object' ? gen.combos : {},
        observed: gen.observed && typeof gen.observed === 'object' ? gen.observed : {},
        avgTravel: Number(gen.avgTravel) || 0,
        travelN: Number(gen.travelN) || 0,
      };
      const opps = mem.long.opponents && typeof mem.long.opponents === 'object' ? mem.long.opponents : {};
      for (const id of Object.keys(opps)) {
        base.long.opponents[id] = ensureOpp(opps[id], id);
      }
      return base;
    },

    peek(c, oc) {
      if (!c || !c.memory || !c.memory.long || !oc) return null;
      return c.memory.long.opponents[oc.id] || null;
    },

    getOpp(c, oc) {
      if (!c.memory || !c.memory.long) c.memory = M.newMemory();
      const L = c.memory.long.opponents;
      if (!L[oc.id]) {
        L[oc.id] = ensureOpp(
          {
            id: oc.id,
            name: oc.name,
            defId: oc.defId,
            firstSeen: Date.now(),
          },
          oc.id
        );
      }
      L[oc.id].name = oc.name;
      L[oc.id].defId = oc.defId;
      return L[oc.id];
    },

    tellEntry(c, oc, tell) {
      const r = M.getOpp(c, oc);
      if (!r.tells[tell]) {
        r.tells[tell] = {
          n: 0,
          obs: 0,
          seen: 0,
          windup: 0,
          reach: 0,
          travel: 0,
          speed: 0,
          kind: null,
          hitMe: 0,
          dodged: 0,
          blocked: 0,
          interrupted: 0,
          whiffed: 0,
        };
      }
      return r.tells[tell];
    },

    conf(e) {
      return e ? 1 - Math.exp(-0.55 * (e.obs || 0)) : 0;
    },

    tellInfo(c, oc, tell) {
      const r = M.peek(c, oc);
      const e = r && r.tells[tell];
      return { e: e || null, conf: M.conf(e) };
    },

    knowledge(c, oc) {
      const r = M.peek(c, oc);
      if (!r) return 0;
      const ts = Object.values(r.tells);
      if (!ts.length) return 0;
      return U.clamp(ts.reduce((a, e) => a + M.conf(e), 0) / Math.max(2, ts.length), 0, 1);
    },

    moveRate(c, oc, moveId) {
      if (!c.memory || !c.memory.long) return { rate: 0.5, n: 0 };
      const g = c.memory.long.general.my[moveId] || { tried: 0, landed: 0 };
      const r = M.peek(c, oc);
      const o = (r && r.my[moveId]) || { tried: 0, landed: 0 };
      const prior = (g.landed + 1) / (g.tried + 2);
      return { rate: (o.landed + prior * 3) / (o.tried + 3), n: o.tried };
    },

    moveProfile(c, oc, moveId) {
      const mr = M.moveRate(c, oc, moveId);
      const r = M.peek(c, oc);
      const o = (r && r.my[moveId]) || { tried: 0, landed: 0, evaded: 0, blocked: 0, whiffed: 0, interrupted: 0 };
      const denom = Math.max(1, o.tried);
      return {
        rate: mr.rate,
        n: mr.n,
        evadeRate: o.evaded / denom,
        blockRate: o.blocked / denom,
        whiffRate: o.whiffed / denom,
        interruptRate: o.interrupted / denom,
      };
    },

    stratRate(c, oc, stratId) {
      if (!c.memory || !c.memory.long) return { rate: 0.5, n: 0 };
      const g = (c.memory.long.general.strat && c.memory.long.general.strat[stratId]) || { tried: 0, landed: 0 };
      const r = M.peek(c, oc);
      const o = (r && r.strat && r.strat[stratId]) || { tried: 0, landed: 0 };
      const prior = (g.landed + 1) / (g.tried + 2);
      return { rate: (o.landed + prior * 2.5) / (o.tried + 2.5), n: o.tried };
    },

    bump(obj, key, field, n = 1) {
      const o =
        obj[key] ||
        (obj[key] = {
          tried: 0,
          landed: 0,
          evaded: 0,
          blocked: 0,
          whiffed: 0,
          interrupted: 0,
        });
      o[field] = (o[field] || 0) + n;
      return o;
    },

    recordTellObservation(c, oc, tell, sample, learnRate = 1) {
      if (!c || !oc || !tell) return null;
      const e = M.tellEntry(c, oc, tell);
      const prevObs = e.obs;
      const step = 0.65 * U.clamp(learnRate, 0.2, 3);
      e.n += 1;
      e.seen += 1;
      e.obs += step;
      const alpha = prevObs === 0 ? 1 : U.clamp(0.35 * learnRate, 0.12, 0.65);
      if (sample) {
        if (typeof sample.windup === 'number') e.windup = prevObs === 0 ? sample.windup : U.lerp(e.windup, sample.windup, alpha);
        if (typeof sample.reach === 'number') e.reach = prevObs === 0 ? sample.reach : U.lerp(e.reach, sample.reach, alpha);
        if (typeof sample.travel === 'number') e.travel = prevObs === 0 ? sample.travel : U.lerp(e.travel, sample.travel, alpha);
        if (typeof sample.speed === 'number') e.speed = prevObs === 0 ? sample.speed : U.lerp(e.speed, sample.speed, alpha);
        if (sample.kind) e.kind = sample.kind;
      }
      const gen = c.memory.long.general;
      const ge = gen.observed[tell] || (gen.observed[tell] = { seen: 0, hitMe: 0, dodged: 0, blocked: 0 });
      ge.seen += 1;
      if (sample && typeof sample.travel === 'number' && sample.travel > 0) {
        gen.avgTravel = (gen.avgTravel * gen.travelN + sample.travel) / (gen.travelN + 1);
        gen.travelN += 1;
      }
      return e;
    },

    recordTellOutcome(c, oc, tell, field, learnRate = 1) {
      if (!c || !oc || !tell) return;
      const e = M.tellEntry(c, oc, tell);
      const w = U.clamp(learnRate, 0.25, 3);
      e[field] = (e[field] || 0) + w;
      e.obs += 0.35 * w;
      const ge = c.memory.long.general.observed[tell] || (c.memory.long.general.observed[tell] = { seen: 0, hitMe: 0, dodged: 0, blocked: 0 });
      if (field === 'hitMe' || field === 'dodged' || field === 'blocked') {
        ge[field] = (ge[field] || 0) + w;
      }
    },

    recordMyMove(c, oc, moveId, outcome, learnRate = 1) {
      if (!c || !oc || !moveId) return;
      const w = U.clamp(learnRate, 0.25, 3);
      const r = M.getOpp(c, oc);
      M.bump(r.my, moveId, 'tried', w);
      M.bump(c.memory.long.general.my, moveId, 'tried', w);
      if (outcome && outcome !== 'tried') {
        M.bump(r.my, moveId, outcome, w);
        M.bump(c.memory.long.general.my, moveId, outcome, w);
      }
    },

    recordCounter(c, oc, oppTell, myMoveId, success, learnRate = 1) {
      if (!c || !oc || !oppTell || !myMoveId) return;
      const r = M.getOpp(c, oc);
      const key = oppTell + '->' + myMoveId;
      const entry = r.counters[key] || (r.counters[key] = { tries: 0, wins: 0 });
      const w = U.clamp(learnRate, 0.25, 3);
      entry.tries += w;
      if (success) entry.wins += w;
    },

    bestCounterFor(c, oc, oppTell) {
      const r = M.peek(c, oc);
      if (!r || !r.counters) return null;
      let bestMove = null;
      let bestScore = 0;
      const prefix = oppTell + '->';
      for (const k of Object.keys(r.counters)) {
        if (!k.startsWith(prefix)) continue;
        const entry = r.counters[k];
        if (!entry || entry.tries < 1) continue;
        const rate = (entry.wins + 0.5) / (entry.tries + 1.5);
        if (rate > bestScore) {
          bestScore = rate;
          bestMove = k.slice(prefix.length);
        }
      }
      return bestMove ? { moveId: bestMove, score: bestScore } : null;
    },

    recordCombo(c, oc, seqKey, hitMe) {
      if (!c || !oc || !seqKey) return;
      const r = M.getOpp(c, oc);
      const entry = r.combos[seqKey] || (r.combos[seqKey] = { seen: 0, hitMe: 0 });
      entry.seen += 1;
      if (hitMe) entry.hitMe += 1;
      const g = c.memory.long.general.combos[seqKey] || (c.memory.long.general.combos[seqKey] = { seen: 0, hitMe: 0 });
      g.seen += 1;
      if (hitMe) g.hitMe += 1;
    },

    recordNote(c, oc, text) {
      if (!c || !oc || !text) return;
      const r = M.getOpp(c, oc);
      if (r.notes.length && r.notes[r.notes.length - 1].text === text) return;
      r.notes.push({ t: Date.now(), text });
      if (r.notes.length > 24) r.notes.shift();
    },

    recordRangeSample(c, oc, dist) {
      if (!c || !oc || !Number.isFinite(dist)) return;
      const r = M.getOpp(c, oc);
      const rp = r.rangeProfile;
      rp.avgDist = (rp.avgDist * rp.n + dist) / (rp.n + 1);
      rp.n += 1;
      if (dist < 95) rp.close += 1;
      else if (dist < 220) rp.mid += 1;
      else rp.far += 1;
    },

    preferredRangeOf(c, oc) {
      const r = M.peek(c, oc);
      if (!r || !r.rangeProfile || r.rangeProfile.n < 8) return null;
      const rp = r.rangeProfile;
      if (rp.close >= rp.mid && rp.close >= rp.far) return 'close';
      if (rp.far >= rp.mid && rp.far >= rp.close) return 'far';
      return 'mid';
    },
  });
})((globalThis.CSB = globalThis.CSB || {}));
