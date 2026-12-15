// util.js
(function (CSB) {
  CSB.U = {
    clamp: (v, a, b) => (v < a ? a : v > b ? b : v),
    lerp: (a, b, t) => a + (b - a) * t,
    dist: (a, b) => Math.hypot((a?.x ?? 0) - (b?.x ?? 0), (a?.y ?? 0) - (b?.y ?? 0)),
    ang: (a, b) => Math.atan2((b?.y ?? 0) - (a?.y ?? 0), (b?.x ?? 0) - (a?.x ?? 0)),
    angDiff: (a, b) => {
      let d = a - b;
      while (d > Math.PI) d -= Math.PI * 2;
      while (d < -Math.PI) d += Math.PI * 2;
      return d;
    },
    uid: (p = 'id') => p + '_' + Math.random().toString(36).slice(2, 8),
    pick: (a) => (Array.isArray(a) && a.length ? a[Math.floor(Math.random() * a.length)] : undefined),
    gauss: () => (Math.random() + Math.random() + Math.random() - 1.5) / 1.5,
    clone: (o) => JSON.parse(JSON.stringify(o)),
    esc: (s) =>
      String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])),
  };
})((globalThis.CSB = globalThis.CSB || {}));
