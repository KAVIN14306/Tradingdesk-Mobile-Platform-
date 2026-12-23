import { useEffect, useRef } from 'react';
const IST = 19800;
const rgba = (c) => (typeof c === 'string' ? c.replace(/(\d)\.00\)/, '$1)') : 'rgba(41,98,255,.15)');

// fill(plot1, plot2, color) and bgcolor() for Pine indicators: drawn on a canvas above the chart
export default function PineFills({ chart, series, res, cand, hostRef, bg = true }) {
  const cv = useRef(null), R = useRef(res), C = useRef(cand); R.current = res; C.current = cand;
  useEffect(() => {
    if (!chart || !series || !cv.current) return undefined;
    let raf = 0, dead = false, last = '';
    const draw = () => {
      if (dead) return; raf = requestAnimationFrame(draw);
      const host = hostRef.current, c = cv.current, r = R.current, T = C.current; if (!host || !c) return;
      const ts = chart.timeScale(), lr = ts.getVisibleLogicalRange(); if (!lr) return;
      const w = host.clientWidth - (chart.priceScale('right').width() || 0), h = host.clientHeight - (ts.height?.() || 0);
      const sig = [w, h, lr.from, lr.to, series.priceToCoordinate(1), series.priceToCoordinate(1000), r].join('|'); if (sig === last) return; last = sig;
      const dpr = window.devicePixelRatio || 1; if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); c.style.width = w + 'px'; c.style.height = h + 'px'; }
      const x = c.getContext('2d'); x.setTransform(dpr, 0, 0, dpr, 0, 0); x.clearRect(0, 0, w, h); if (!r || !T?.length) return;
      const n = T.length, stp = n > 1 ? T[n - 1].t - T[n - 2].t : 300;
      const X = (t) => (t > T[n - 1].t ? ts.logicalToCoordinate(n - 1 + Math.round((t - T[n - 1].t) / stp)) : ts.timeToCoordinate(t + IST)), Y = (p) => series.priceToCoordinate(p);
      const bw = Math.max(1, (ts.options().barSpacing || 6));
      if (bg) (r.bgcolors || []).forEach((o) => o.data.forEach((b) => { const px = X(b.time); if (px == null || px < -bw || px > w + bw) return; x.fillStyle = rgba(b.color); x.fillRect(px - bw / 2, 0, bw, h); }));
      const byH = new Map(); (r.plots || []).forEach((p) => byH.set(p.handle, p)); (r.hlines || []).forEach((hh) => byH.set(hh.handle, hh));
      (r.fills || []).forEach((f) => {
        const A = byH.get(f.a), B = byH.get(f.b); if (!A || !B) return;
        const pts = (o) => (o.data ? new Map(o.data.map((d) => [d.time, d.value])) : null);
        const ma = pts(A), mb = pts(B), times = ma ? [...ma.keys()] : mb ? [...mb.keys()] : T.map((k) => k.t);
        let ci = 0, col = f.changes[0]?.color || f.color, gr = f.changes[0]?.grad || null, prev = null;
        for (const t of times) {
          while (ci < f.changes.length && f.changes[ci].time <= t) { const ch = f.changes[ci++]; if (ch.grad) { gr = ch.grad; col = ch.grad.top; } else { col = ch.color; gr = null; } }
          const va = ma ? ma.get(t) : A.price, vb = mb ? mb.get(t) : B.price;
          if (va == null || vb == null) { prev = null; continue; }
          const px = X(t), ya = Y(va), yb = Y(vb); if (px == null || ya == null || yb == null) { prev = null; continue; }
          if (prev && gr) { const yt = Y(gr.tv), yb2 = Y(gr.bv); if (yt != null && yb2 != null && yt !== yb2) { const g = x.createLinearGradient(0, yt, 0, yb2); g.addColorStop(0, rgba(gr.top)); g.addColorStop(1, rgba(gr.bot)); x.fillStyle = g; x.beginPath(); x.moveTo(prev.x, prev.ya); x.lineTo(px, ya); x.lineTo(px, yb); x.lineTo(prev.x, prev.yb); x.closePath(); x.fill(); } }
          else if (prev && col && col !== 'rgba(0,0,0,0)') { x.fillStyle = rgba(prev.col); x.beginPath(); x.moveTo(prev.x, prev.ya); x.lineTo(px, ya); x.lineTo(px, yb); x.lineTo(prev.x, prev.yb); x.closePath(); x.fill(); }
          prev = { x: px, ya, yb, col };
        }
      });
    };
    raf = requestAnimationFrame(draw); return () => { dead = true; cancelAnimationFrame(raf); };
  }, [chart, series, hostRef]);
  return <canvas ref={cv} className="tv-canvas" style={{ zIndex: 1, pointerEvents: 'none' }} aria-hidden="true" />;
}
