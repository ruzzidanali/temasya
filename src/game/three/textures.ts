import * as THREE from "three";
import { makeRng, type Rng } from "../rng";

/** Surface textures painted in code. Each tile repeats without a seam. */
export interface Surface { map: THREE.CanvasTexture; normalMap: THREE.CanvasTexture }

function canvas(size: number) {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  return c.getContext("2d", { willReadFrequently: true })!;
}

/** Calls `draw` once for each copy needed to wrap a mark around the tile's edges. */
function wrap(size: number, x: number, y: number, reach: number, draw: (x: number, y: number) => void) {
  for (const dx of x < reach ? [0, size] : x > size - reach ? [0, -size] : [0])
    for (const dy of y < reach ? [0, size] : y > size - reach ? [0, -size] : [0]) draw(x + dx, y + dy);
}

/** Turn the brightness of a painting into bumps. */
function finish(c: CanvasRenderingContext2D, height: CanvasRenderingContext2D, strength: number): Surface {
  const s = c.canvas.width, h = height.getImageData(0, 0, s, s).data, out = canvas(s), img = out.createImageData(s, s);
  const at = (x: number, y: number) => h[(((y + s) % s) * s + ((x + s) % s)) * 4] / 255;
  for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) {
    const nx = (at(x - 1, y) - at(x + 1, y)) * strength, ny = (at(x, y + 1) - at(x, y - 1)) * strength, l = Math.hypot(nx, ny, 1), i = (y * s + x) * 4;
    img.data[i] = (nx / l * 0.5 + 0.5) * 255;
    img.data[i + 1] = (ny / l * 0.5 + 0.5) * 255;
    img.data[i + 2] = (1 / l * 0.5 + 0.5) * 255;
    img.data[i + 3] = 255;
  }
  out.putImageData(img, 0, 0);
  const tex = (k: CanvasRenderingContext2D, color: boolean) => {
    const t = new THREE.CanvasTexture(k.canvas);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 16;
    if (color) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  return { map: tex(c, true), normalMap: tex(out, false) };
}

const pick = <T,>(rng: Rng, l: T[]) => l[Math.floor(rng() * l.length)];

export function grassSurface(size: number): Surface {
  const rng = makeRng(11), c = canvas(size), h = canvas(size), k = size / 512;
  c.fillStyle = "#2c4a1c"; c.fillRect(0, 0, size, size);
  h.fillStyle = "#222"; h.fillRect(0, 0, size, size);
  const greens = ["#3f6a25", "#4b7a2c", "#567f33", "#365d20", "#618a3b", "#44702a", "#74934a", "#8a9a58"];
  for (let i = 0; i < 15000; i++) {
    const depth = i / 15000, a = rng() * Math.PI * 2, len = (7 + rng() * 15) * k, color = rng() < 0.025 ? "#a39a63" : pick(rng, greens), shade = Math.floor(60 + depth * 150 + rng() * 40);
    wrap(size, rng() * size, rng() * size, 26 * k, (x, y) => {
      const ex = x + Math.cos(a) * len, ey = y + Math.sin(a) * len, mx = (x + ex) / 2 + Math.sin(a) * len * 0.15, my = (y + ey) / 2 - Math.cos(a) * len * 0.15;
      for (const [ctx, st] of [[c, color], [h, `rgb(${shade},${shade},${shade})`]] as const) {
        ctx.strokeStyle = st;
        ctx.globalAlpha = ctx === c ? 0.35 + depth * 0.6 : 1;
        ctx.lineWidth = 1.5 * k;
        ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo(mx, my, ex, ey); ctx.stroke();
      }
    });
  }
  return finish(c, h, 1.6);
}

/** Poured rubber: a flat base with thousands of raised granules. White-balanced so it can be tinted. */
export function rubberSurface(size: number): Surface {
  const rng = makeRng(5), c = canvas(size), h = canvas(size), k = size / 512;
  c.fillStyle = "#c9c9c9"; c.fillRect(0, 0, size, size);
  h.fillStyle = "#555"; h.fillRect(0, 0, size, size);
  for (let i = 0; i < 16000; i++) {
    const r = (1 + rng() * 2.6) * k, v = Math.floor(150 + rng() * 105), b = Math.floor(90 + rng() * 165), sq = 0.6 + rng() * 0.4, a = rng() * 3;
    wrap(size, rng() * size, rng() * size, 5 * k, (x, y) => {
      c.fillStyle = `rgba(${v},${v},${v},.8)`; c.beginPath(); c.ellipse(x, y, r, r * sq, a, 0, 7); c.fill();
      h.fillStyle = `rgb(${b},${b},${b})`; h.beginPath(); h.ellipse(x, y, r, r * sq, a, 0, 7); h.fill();
    });
  }
  return finish(c, h, 1.3);
}

/** Cast concrete: soft mottling, small pits and a few drips. */
export function concreteSurface(size: number): Surface {
  const rng = makeRng(8), c = canvas(size), h = canvas(size), k = size / 512;
  c.fillStyle = "#c4c3be"; c.fillRect(0, 0, size, size);
  h.fillStyle = "#909090"; h.fillRect(0, 0, size, size);
  for (let i = 0; i < 260; i++) {
    const r = (20 + rng() * 70) * k, dark = rng() > 0.5;
    wrap(size, rng() * size, rng() * size, r, (x, y) => {
      const g = c.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, dark ? "rgba(95,92,86,.13)" : "rgba(240,238,230,.15)");
      g.addColorStop(1, "rgba(128,128,128,0)");
      c.fillStyle = g; c.fillRect(x - r, y - r, r * 2, r * 2);
    });
  }
  for (let i = 0; i < 2600; i++) {
    const r = (0.5 + rng() * 1.5) * k, x = rng() * size, y = rng() * size;
    c.fillStyle = `rgba(70,68,64,${0.1 + rng() * 0.3})`; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill();
    h.fillStyle = "#3c3c3c"; h.beginPath(); h.arc(x, y, r, 0, 7); h.fill();
  }
  return finish(c, h, 0.8);
}

/** Raked sand for the landing pit. */
export function sandSurface(size: number): Surface {
  const rng = makeRng(3), c = canvas(size), h = canvas(size), k = size / 512;
  c.fillStyle = "#cdb283"; c.fillRect(0, 0, size, size);
  for (let y = 0; y < size; y++) {
    const v = Math.floor(128 + Math.sin((y / size) * Math.PI * 2 * 14) * 46);
    h.fillStyle = `rgb(${v},${v},${v})`; h.fillRect(0, y, size, 1);
    c.fillStyle = `rgba(${v > 128 ? "255,240,205" : "110,80,40"},${Math.abs(v - 128) / 420})`; c.fillRect(0, y, size, 1);
  }
  for (let i = 0; i < 42000; i++) {
    const x = rng() * size, y = rng() * size, l = rng();
    c.fillStyle = l > 0.5 ? "rgba(255,244,214,.4)" : "rgba(104,76,40,.32)"; c.fillRect(x, y, 1.2 * k, 1.2 * k);
    const v = Math.floor(l * 255); h.fillStyle = `rgba(${v},${v},${v},.35)`; h.fillRect(x, y, 1.4 * k, 1.4 * k);
  }
  return finish(c, h, 1.5);
}

/** One plastic stadium seat seen from the front, on a clear background. */
export function seatTexture(color: string) {
  const c = canvas(128);
  c.clearRect(0, 0, 128, 128);
  const g = c.createLinearGradient(0, 0, 0, 128);
  g.addColorStop(0, "#fff"); g.addColorStop(0.55, "#c8c8c8"); g.addColorStop(0.62, "#8c8c8c"); g.addColorStop(0.68, "#efefef"); g.addColorStop(1, "#777");
  c.fillStyle = g;
  c.beginPath(); c.roundRect(8, 4, 112, 74, 20); c.fill();
  c.beginPath(); c.roundRect(5, 80, 118, 26, 10); c.fill();
  c.fillRect(54, 100, 20, 28);
  c.globalCompositeOperation = "source-atop";
  c.globalAlpha = 0.86; c.fillStyle = color; c.fillRect(0, 0, 128, 128);
  c.globalAlpha = 0.35; c.fillStyle = "#000"; c.fillRect(56, 14, 16, 5);
  const t = new THREE.CanvasTexture(c.canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

/** Oiled timber planks running left to right. */
export function woodSurface(size: number): Surface {
  const rng = makeRng(14), c = canvas(size), h = canvas(size), k = size / 512, planks = 4;
  h.fillStyle = "#999"; h.fillRect(0, 0, size, size);
  for (let p = 0; p < planks; p++) {
    const y0 = (p * size) / planks, hh = size / planks, l = 44 + rng() * 9;
    c.fillStyle = `hsl(${27 + rng() * 5} 38% ${l}%)`; c.fillRect(0, y0, size, hh);
    for (let i = 0; i < 70; i++) {
      const y = y0 + rng() * hh, a = rng() * 4 * k, ph = rng() * 6, dark = rng();
      for (const [ctx, st] of [[c, `rgba(${dark > 0.4 ? "70,38,16" : "225,180,120"},${0.06 + rng() * 0.16})`], [h, `rgba(40,40,40,${0.1 + rng() * 0.2})`]] as const) {
        ctx.strokeStyle = st; ctx.lineWidth = (0.6 + rng() * 1.8) * k; ctx.beginPath();
        for (let x = 0; x <= size; x += 8) ctx.lineTo(x, Math.min(y0 + hh - 1, Math.max(y0, y + Math.sin((x / size) * Math.PI * 2 + ph) * a)));
        ctx.stroke();
      }
    }
    for (const ctx of [c, h]) { ctx.fillStyle = "rgba(20,10,4,.85)"; ctx.fillRect(0, y0, size, 2 * k); }
  }
  return finish(c, h, 0.9);
}

/** Glazed wall tiles with grey grout. Tint with the material colour. */
export function tileSurface(size: number, across: number, down: number): Surface {
  const rng = makeRng(4), c = canvas(size), h = canvas(size), g = Math.max(2, size / 170), w = size / across, t = size / down;
  c.fillStyle = "#9c9a94"; c.fillRect(0, 0, size, size);
  h.fillStyle = "#333"; h.fillRect(0, 0, size, size);
  for (let y = 0; y < down; y++) for (let x = 0; x < across; x++) {
    const v = 232 + Math.floor(rng() * 20), b = 205 + Math.floor(rng() * 30);
    c.fillStyle = `rgb(${v},${v},${v - 3})`; c.fillRect(x * w + g / 2, y * t + g / 2, w - g, t - g);
    h.fillStyle = `rgb(${b},${b},${b})`; h.fillRect(x * w + g / 2, y * t + g / 2, w - g, t - g);
  }
  return finish(c, h, 1.1);
}
