/** National flags drawn in code at 3:2, for the crowd, the podium and the menus. */
type C = CanvasRenderingContext2D;
type Draw = (c: C, w: number, h: number) => void;

const rect = (c: C, color: string, x: number, y: number, w: number, h: number) => { c.fillStyle = color; c.fillRect(x, y, w, h); };
const disc = (c: C, color: string, x: number, y: number, r: number) => { c.fillStyle = color; c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill(); };
const poly = (c: C, color: string, pts: [number, number][]) => { c.fillStyle = color; c.beginPath(); pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.closePath(); c.fill(); };
const star = (c: C, color: string, x: number, y: number, r: number, points: number, inner: number, turn = -Math.PI / 2) =>
  poly(c, color, Array.from({ length: points * 2 }, (_, i) => {
    const a = turn + (i * Math.PI) / points, k = i % 2 ? r * inner : r;
    return [x + Math.cos(a) * k, y + Math.sin(a) * k] as [number, number];
  }));
const bands = (c: C, w: number, h: number, colors: string[]) => colors.forEach((k, i) => rect(c, k, 0, (h * i) / colors.length, w, h / colors.length + 0.5));

function unionJack(c: C, x: number, y: number, w: number, h: number) {
  c.save();
  c.beginPath();
  c.rect(x, y, w, h);
  c.clip();
  c.translate(x, y);
  rect(c, "#012169", 0, 0, w, h);
  const line = (color: string, t: number, x0: number, y0: number, x1: number, y1: number) => {
    c.strokeStyle = color; c.lineWidth = t; c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.stroke();
  };
  line("#fff", h * 0.2, 0, 0, w, h);
  line("#fff", h * 0.2, w, 0, 0, h);
  // The red diagonals sit off-centre, turning clockwise round the middle
  const quarter: [number, number][][] = [
    [[0, 0], [w / 2, h / 2], [0, h / 2]], [[w, 0], [w / 2, h / 2], [w / 2, 0]],
    [[w, h], [w / 2, h / 2], [w, h / 2]], [[0, h], [w / 2, h / 2], [w / 2, h]],
  ];
  quarter.forEach((q, i) => {
    c.save();
    c.beginPath();
    q.forEach(([a, b], k) => (k ? c.lineTo(a, b) : c.moveTo(a, b)));
    c.closePath();
    c.clip();
    if (i % 2) line("#C8102E", h * 0.133, w, 0, 0, h); else line("#C8102E", h * 0.133, 0, 0, w, h);
    c.restore();
  });
  rect(c, "#fff", w / 2 - h / 6, 0, h / 3, h);
  rect(c, "#fff", 0, h / 3, w, h / 3);
  rect(c, "#C8102E", w / 2 - h / 10, 0, h / 5, h);
  rect(c, "#C8102E", 0, h * 0.4, w, h / 5);
  c.restore();
}

const FLAGS: Record<string, Draw> = {
  MAS(c, w, h) {
    for (let i = 0; i < 14; i++) rect(c, i % 2 ? "#fff" : "#CC0001", 0, (h * i) / 14, w, h / 14 + 0.5);
    rect(c, "#010066", 0, 0, w / 2, (h * 8) / 14);
    const y = (h * 4) / 14;
    disc(c, "#FFCC00", w * 0.19, y, h * 0.2);
    disc(c, "#010066", w * 0.222, y, h * 0.175);
    star(c, "#FFCC00", w * 0.305, y, h * 0.16, 14, 0.5);
  },
  INA: (c, w, h) => bands(c, w, h, ["#CE1126", "#fff"]),
  JPN(c, w, h) { rect(c, "#fff", 0, 0, w, h); disc(c, "#BC002D", w / 2, h / 2, h * 0.3); },
  KOR(c, w, h) {
    rect(c, "#fff", 0, 0, w, h);
    const r = h / 4, a = Math.atan2(h, w);
    c.save();
    c.translate(w / 2, h / 2);
    c.save();
    c.rotate(a);
    c.fillStyle = "#CD2E3A"; c.beginPath(); c.arc(0, 0, r, Math.PI, 0); c.fill();
    c.fillStyle = "#0047A0"; c.beginPath(); c.arc(0, 0, r, 0, Math.PI); c.fill();
    disc(c, "#CD2E3A", -r / 2, 0, r / 2);
    disc(c, "#0047A0", r / 2, 0, r / 2);
    c.restore();
    // Three bars per corner, broken where the trigram is broken
    const tri = (sx: number, sy: number, rows: number[]) => {
      c.save();
      c.rotate(Math.atan2(sy * h, sx * w));
      c.translate(h * 0.48, 0);
      rows.forEach((broken, i) => {
        const x = (i - 1) * h * 0.062 - h * 0.021, L = h * 0.25;
        rect(c, "#111", x, -L / 2, h * 0.042, L);
        if (broken) rect(c, "#fff", x - 1, -h * 0.011, h * 0.042 + 2, h * 0.022);
      });
      c.restore();
    };
    tri(-1, -1, [0, 0, 0]); tri(1, 1, [1, 1, 1]); tri(1, -1, [1, 0, 1]); tri(-1, 1, [0, 1, 0]);
    c.restore();
  },
  AUS(c, w, h) {
    rect(c, "#012169", 0, 0, w, h);
    unionJack(c, 0, 0, w / 2, h / 2);
    star(c, "#fff", w / 4, h * 0.75, h * 0.15, 7, 0.45);
    ([[0.75, 0.83, 0.07], [0.625, 0.45, 0.07], [0.75, 0.17, 0.07], [0.861, 0.37, 0.07]] as const).forEach(([x, y, r]) => star(c, "#fff", w * x, h * y, h * r, 7, 0.45));
    star(c, "#fff", w * 0.8, h * 0.54, h * 0.042, 5, 0.45);
  },
  IND(c, w, h) {
    bands(c, w, h, ["#FF9933", "#fff", "#138808"]);
    const r = h * 0.14;
    c.strokeStyle = "#000080";
    c.lineWidth = h * 0.016;
    c.beginPath(); c.arc(w / 2, h / 2, r, 0, 7); c.stroke();
    c.lineWidth = h * 0.006;
    for (let i = 0; i < 24; i++) { const a = (i * Math.PI) / 12; c.beginPath(); c.moveTo(w / 2, h / 2); c.lineTo(w / 2 + Math.cos(a) * r, h / 2 + Math.sin(a) * r); c.stroke(); }
    disc(c, "#000080", w / 2, h / 2, h * 0.022);
  },
  KEN(c, w, h) {
    rect(c, "#111", 0, 0, w, h * 0.3); rect(c, "#fff", 0, h * 0.3, w, h * 0.4); rect(c, "#BB0000", 0, h * 0.35, w, h * 0.3); rect(c, "#006600", 0, h * 0.7, w, h * 0.3);
    c.save();
    c.translate(w / 2, h / 2);
    for (const s of [-1, 1]) {
      c.save();
      c.rotate(s * 0.5);
      rect(c, "#fff", -h * 0.011, -h * 0.4, h * 0.022, h * 0.8);
      poly(c, "#fff", [[0, -h * 0.46], [h * 0.032, -h * 0.36], [-h * 0.032, -h * 0.36]]);
      c.restore();
    }
    const shield = (color: string, rx: number, ry: number) => { c.fillStyle = color; c.beginPath(); c.moveTo(0, -ry); c.quadraticCurveTo(rx * 2, 0, 0, ry); c.quadraticCurveTo(-rx * 2, 0, 0, -ry); c.fill(); };
    shield("#BB0000", h * 0.125, h * 0.32);
    c.save();
    c.beginPath(); c.moveTo(0, -h * 0.32); c.quadraticCurveTo(h * 0.25, 0, 0, h * 0.32); c.quadraticCurveTo(-h * 0.25, 0, 0, -h * 0.32); c.clip();
    disc(c, "#111", h * 0.19, 0, h * 0.13); disc(c, "#111", -h * 0.19, 0, h * 0.13);
    c.restore();
    shield("#fff", h * 0.018, h * 0.14);
    disc(c, "#fff", 0, 0, h * 0.03);
    c.restore();
  },
  JAM(c, w, h) {
    rect(c, "#FED100", 0, 0, w, h);
    const t = h * 0.1, u = t * (w / h) * 0.9;
    poly(c, "#009B3A", [[u, 0], [w - u, 0], [w / 2, h / 2 - t]]); poly(c, "#009B3A", [[u, h], [w - u, h], [w / 2, h / 2 + t]]);
    poly(c, "#111", [[0, t], [w / 2 - u, h / 2], [0, h - t]]); poly(c, "#111", [[w, t], [w / 2 + u, h / 2], [w, h - t]]);
  },
  USA(c, w, h) {
    for (let i = 0; i < 13; i++) rect(c, i % 2 ? "#fff" : "#B22234", 0, (h * i) / 13, w, h / 13 + 0.5);
    const cw = w * 0.4, ch = (h * 7) / 13;
    rect(c, "#3C3B6E", 0, 0, cw, ch);
    for (let r = 0; r < 9; r++) for (let k = 0; k < (r % 2 ? 5 : 6); k++) star(c, "#fff", (cw * (k * 2 + (r % 2 ? 2 : 1))) / 12, (ch * (r + 1)) / 10, h * 0.03, 5, 0.4);
  },
  BRA(c, w, h) {
    rect(c, "#009739", 0, 0, w, h);
    poly(c, "#FEDD00", [[w * 0.085, h / 2], [w / 2, h * 0.085], [w * 0.915, h / 2], [w / 2, h * 0.915]]);
    disc(c, "#012169", w / 2, h / 2, h * 0.25);
    c.save();
    c.beginPath(); c.arc(w / 2, h / 2, h * 0.25, 0, 7); c.clip();
    c.strokeStyle = "#fff"; c.lineWidth = h * 0.042;
    c.beginPath(); c.arc(w / 2 - h * 0.1, h * 1.06, h * 0.6, 0, 7); c.stroke();
    ([[-0.14, 0.06], [-0.06, 0.13], [0.05, 0.1], [0.12, 0.15], [0, 0.19], [0.15, 0.05], [0.08, -0.1]] as const).forEach(([x, y]) => star(c, "#fff", w / 2 + h * x, h / 2 + h * y, h * 0.018, 5, 0.45));
    c.restore();
  },
  FRA(c, w, h) { ["#002654", "#fff", "#CE1126"].forEach((k, i) => rect(c, k, (w * i) / 3, 0, w / 3 + 0.5, h)); },
  GBR: (c, w, h) => unionJack(c, 0, 0, w, h),
};

export function drawFlag(c: CanvasRenderingContext2D, code: string, x: number, y: number, w: number, h: number) {
  c.save();
  c.translate(x, y);
  c.beginPath();
  c.rect(0, 0, w, h);
  c.clip();
  FLAGS[code]?.(c, w, h);
  c.restore();
}

const cache = new Map<string, string>();
/** A flag as an image address, for use in the page. Browser only. */
export function flagUrl(code: string): string {
  let url = cache.get(code);
  if (!url) {
    const canvas = document.createElement("canvas");
    canvas.width = 180;
    canvas.height = 120;
    drawFlag(canvas.getContext("2d")!, code, 0, 0, 180, 120);
    url = canvas.toDataURL();
    cache.set(code, url);
  }
  return url;
}
