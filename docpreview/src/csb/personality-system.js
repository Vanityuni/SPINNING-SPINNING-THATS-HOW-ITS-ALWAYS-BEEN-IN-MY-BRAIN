// personality system.js
(function (CSB) {
  const U = CSB.U;
  const traits = [
    'aggression',
    'patience',
    'confidence',
    'caution',
    'riskTolerance',
    'curiosity',
    'adaptability',
    'persistence',
    'protectiveness',
    'unpredictability',
  ];

  CSB.Personality = {
    traits,
    normalize(p) {
      const out = {};
      traits.forEach((t) => {
        const val = p && typeof p[t] === 'number' && !Number.isNaN(p[t]) ? p[t] : 0.5;
        out[t] = U.clamp(val, 0, 1);
      });
      return out;
    },
    jitter(base, amt = 0.07) {
      const out = {};
      traits.forEach((t) => {
        out[t] = U.clamp(((base && base[t]) ?? 0.5) + (Math.random() - 0.5) * 2 * amt, 0, 1);
      });
      return out;
    },
    withBias(p, bias) {
      if (!bias) return CSB.Personality.normalize(p);
      const o = CSB.Personality.normalize(p);
      for (const k in bias) {
        if (Object.prototype.hasOwnProperty.call(bias, k)) {
          o[k] = U.clamp((o[k] ?? 0.5) + bias[k], 0, 1);
        }
      }
      return o;
    },
    describe(p) {
      const norm = CSB.Personality.normalize(p);
      return traits
        .map((t) => [t, norm[t]])
        .sort((a, b) => Math.abs(b[1] - 0.5) - Math.abs(a[1] - 0.5))
        .slice(0, 3)
        .map(([t, v]) => (v >= 0.5 ? 'high ' : 'low ') + t)
        .join(', ');
    },
  };
})((globalThis.CSB = globalThis.CSB || {}));
