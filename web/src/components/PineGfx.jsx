import { useEffect, useRef } from 'react';

const IST = 19800;
const FS = { tiny: 9, small: 10, normal: 12, large: 14, huge: 18 };
const dash = (s) => (String(s).includes('dashed') ? [6, 4] : String(s).includes('dotted') ? [2, 3] : []);
const cl = (c, d) => (typeof c === 'string' && c ? c.replace(/(\d)\.00\)/, '$1)') : d);

// Draws Pine label / line / box / table objects on top of the main chart (canvas, pointer-events none).
export default function PineGfx({ chart, series, gfx, cand, hostRef }) {
  const cv = useRef(null), Gr = useRef(gfx);
  Gr.current = gfx; const G = { cand };
  const cr = useRef(null); cr.current = cand;
  useEffect(() => {
    if (!chart || !series || !cv.current) return undefined;
    let raf = 0, last = '', dead = false;
    const draw = () => {
      if (dead) return; raf = requestAnimationFrame(draw);
      const host = hostRef.current, g = Gr.current, c = cv.current; if (!host || !c) return;
      const ts = chart.timeScale(), w = host.clientWidth - (chart.priceScale('right').width() || 0), h = host.clientHeight - (ts.height?.() || 26);
      const sig = [w, h, ts.getVisibleLogicalRange()?.from, ts.getVisibleLogicalRange()?.to, series.priceToCoordinate(1), series.priceToCoordinate(1000), g].join('|');
      if (sig === last) return; last = sig;
      const dpr = window.devicePixelRatio || 1;
      if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); c.style.width = w + 'px'; c.style.height = h + 'px'; }
      const x = c.getContext('2d'); x.setTransform(dpr, 0, 0, dpr, 0, 0); x.clearRect(0, 0, w, h);
      if (!g) return;
      const X = (t) => ts.timeToCoordinate(t + IST), Y = (p) => series.priceToCoordinate(p);
      const T = cr.current, n = T?.length || 0, stp = n > 1 ? T[n - 1].t - T[n - 2].t : 300;
      const lastT = (t) => { if (n && t > T[n - 1].t) return ts.logicalToCoordinate(n - 1 + Math.round((t - T[n - 1].t) / stp)); if (n && t < T[0].t) return ts.logicalToCoordinate(Math.round((t - T[0].t) / stp)); return X(t); };
      x.font = '12px Inter Variable, system-ui, sans-serif'; x.textBaseline = 'middle';
      (g.boxes || []).forEach((b) => {
        const x1 = lastT(b.t1), x2 = b.extend === 'right' || b.extend === 'both' ? w : lastT(b.t2), y1 = Y(b.top), y2 = Y(b.bottom); if (x1 == null || y1 == null || y2 == null) return;
        const xa = Math.min(x1, x2 ?? w), xb = x2 == null ? w : Math.max(x1, x2);
        if (b.bg) { x.fillStyle = cl(b.bg); x.fillRect(xa, Math.min(y1, y2), xb - xa, Math.abs(y2 - y1)); }
        if (b.border) { x.strokeStyle = cl(b.border); x.lineWidth = b.bw || 1; x.strokeRect(xa, Math.min(y1, y2), xb - xa, Math.abs(y2 - y1)); }
        if (b.text) { x.fillStyle = cl(b.textcolor, '#787b86'); x.textAlign = 'center'; x.fillText(b.text, (xa + xb) / 2, (y1 + y2) / 2); }
      });
      (g.lines || []).forEach((l) => {
        let x1 = lastT(l.t1), x2 = lastT(l.t2), y1 = Y(l.y1), y2 = Y(l.y2); if (y1 == null || y2 == null) return;
        if (x1 == null && x2 == null) return; if (x1 == null) x1 = x2 - 1; if (x2 == null) x2 = x1 + 1;
        const ex = String(l.extend);
        if (ex !== 'none' && x2 !== x1) { const m = (y2 - y1) / (x2 - x1); if (ex === 'right' || ex === 'both') { y2 += m * (w - x2); x2 = w; } if (ex === 'left' || ex === 'both') { y1 += m * (0 - x1); x1 = 0; } }
        x.strokeStyle = cl(l.color, '#2962ff'); x.lineWidth = l.width || 1; x.setLineDash(dash(l.style)); x.beginPath(); x.moveTo(x1, y1); x.lineTo(x2, y2); x.stroke(); x.setLineDash([]);
      });
      (g.labels || []).forEach((l) => {
        const px = X(l.time), py = Y(l.y); if (px == null || py == null || px < -40 || px > w + 40) return;
        const fs = FS[l.size] || 12, st = String(l.style); x.font = `${fs}px Inter Variable, system-ui, sans-serif`;
        const tw = l.text ? x.measureText(l.text).width : 0, bw = tw + 10, bh = fs + 8, bg = cl(l.color, '#2962ff'), fg = cl(l.textcolor, '#ffffff');
        if (st === 'none') { x.fillStyle = fg; x.textAlign = 'center'; x.fillText(l.text, px, py); return; }
        if (st.startsWith('text_outline')) { x.fillStyle = fg; x.textAlign = 'center'; x.fillText(l.text, px, py); return; }
        const sym = { arrowup: '▲', arrowdown: '▼', circle: '●', square: '■', diamond: '◆', triangleup: '▲', triangledown: '▼', cross: '✚', xcross: '✖', flag: '⚑' }[st.replace(/^label_/, '')];
        if (st === 'label_up' || st === 'label_down' || st === 'label_left' || st === 'label_right' || st === 'label_center' || st.startsWith('label_lower') || st.startsWith('label_upper')) {
          const down = st === 'label_down' || st === 'label_lower_left' || st === 'label_lower_right', up = st === 'label_up' || st.startsWith('label_upper');
          const bx = st === 'label_right' ? px : st === 'label_left' ? px - bw : px - bw / 2, by = down ? py - bh - 6 : up ? py + 6 : py - bh / 2;
          x.fillStyle = bg; x.beginPath(); x.roundRect(bx, by, bw, bh, 3); x.fill();
          if (down || up) { x.beginPath(); x.moveTo(px - 4, down ? by + bh : by); x.lineTo(px + 4, down ? by + bh : by); x.lineTo(px, down ? by + bh + 6 : by - 6); x.closePath(); x.fill(); }
          x.fillStyle = fg; x.textAlign = 'center'; x.fillText(l.text, bx + bw / 2, by + bh / 2 + 0.5);
        } else if (sym) {
          x.fillStyle = bg; x.textAlign = 'center'; x.font = `${fs + 2}px system-ui`; x.fillText(sym, px, st.includes('down') ? py - 8 : py + 8);
          if (l.text) { x.font = `${fs}px Inter Variable, system-ui`; x.fillStyle = fg === '#ffffff' ? bg : fg; x.fillText(l.text, px, st.includes('down') ? py - 22 : py + 22); }
        }
      });
      (g.tables || []).forEach((t) => {
        const cells = t.cells || [], cw = 78, ch = 20, nc = Math.max(1, t.cols || 1), nr = Math.max(1, t.rows || 1), tw = nc * cw, th = nr * ch, pos = String(t.position);
        const ox = pos.includes('left') ? 8 : pos.includes('center') ? (w - tw) / 2 : w - tw - 8, oy = pos.startsWith('top') ? 8 : pos.startsWith('middle') ? (h - th) / 2 : h - th - 8;
        if (t.bg) { x.fillStyle = cl(t.bg); x.fillRect(ox, oy, tw, th); }
        x.font = '11px Inter Variable, system-ui, sans-serif';
        cells.forEach((c2) => { const cx = ox + c2.col * cw, cy = oy + c2.row * ch; if (c2.bg) { x.fillStyle = cl(c2.bg); x.fillRect(cx, cy, cw, ch); } if (c2.text) { x.fillStyle = cl(c2.color, '#787b86'); x.textAlign = 'center'; x.fillText(c2.text, cx + cw / 2, cy + ch / 2 + 0.5, cw - 6); } });
        if (t.border) { x.strokeStyle = cl(t.border); x.lineWidth = 1; for (let r = 0; r <= nr; r++) { x.beginPath(); x.moveTo(ox, oy + r * ch); x.lineTo(ox + tw, oy + r * ch); x.stroke(); } for (let q = 0; q <= nc; q++) { x.beginPath(); x.moveTo(ox + q * cw, oy); x.lineTo(ox + q * cw, oy + th); x.stroke(); } }
      });
    };
    raf = requestAnimationFrame(draw);
    return () => { dead = true; cancelAnimationFrame(raf); };
  }, [chart, series, hostRef]);
  return <canvas ref={cv} className="tv-canvas" style={{ zIndex: 4 }} aria-hidden="true" />;
}
