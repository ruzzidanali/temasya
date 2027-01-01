import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { drawFlag } from "../flags";
import { NATIONS, nation } from "../nations";
import { makeRng } from "../rng";
import type { Preset } from "./ambience";
import { Crowd, type Seat } from "./crowd";
import { Grass } from "./grass";
import * as L from "./layout";
import { concreteSurface, grassSurface, rubberSurface, sandSurface, seatTexture, type Surface } from "./textures";

export const COLORS = {
  hibiscus: "#D92B5E", hibiscusDeep: "#B41F4B", turmeric: "#F6B319", indigo: "#1E1C52",
  grass: "#3F9A4B", grassDark: "#368A43", white: "#FFFFFF", concrete: "#D9DCE6",
};
const UI_FONT = '"Anybody Variable", sans-serif';

type Height = number | ((d: number) => number);
const h = (y: Height, d: number) => (typeof y === "function" ? y(d) : y);

/** A band between two offsets around the oval. Used for track, lines, stands, boards and roof. */
function band(offA: number, yA: Height, offB: number, yB: Height, repeat = 1, segs: [number, number] = [24, 40], across = 1) {
  const a = L.ringPoints(offA, ...segs), b = L.ringPoints(offB, ...segs);
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  a.forEach((p, i) => {
    const q = b[i];
    pos.push(p.x, h(yA, p.d), p.z, q.x, h(yB, q.d), q.z);
    uv.push(p.d * repeat, 0, p.d * repeat, across);
    if (i < a.length - 1) {
      const k = i * 2;
      idx.push(k, k + 1, k + 2, k + 2, k + 1, k + 3);
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function rect(x0: number, x1: number, z0: number, z1: number, y: number) {
  const g = new THREE.PlaneGeometry(x1 - x0, z1 - z0);
  g.rotateX(-Math.PI / 2);
  g.translate((x0 + x1) / 2, y, (z0 + z1) / 2);
  return g;
}

export function canvasTexture(w: number, hgt: number, draw: (c: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = hgt;
  const c = canvas.getContext("2d")!;
  draw(c);
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return { texture: t, ctx: c };
}

const flat = (color: string, extra: THREE.MeshStandardMaterialParameters = {}) =>
  new THREE.MeshStandardMaterial({ color, roughness: 0.9, side: THREE.DoubleSide, ...extra });

/** Length of the oval that band textures are measured against, in metres. */
const AROUND = 4 * L.HALF_STRAIGHT + 2 * Math.PI * (L.INNER_R + 20);
const surfaced = (s: Surface, extra: THREE.MeshStandardMaterialParameters = {}, bump = 1) =>
  new THREE.MeshStandardMaterial({ map: s.map, normalMap: s.normalMap, normalScale: new THREE.Vector2(bump, bump), roughness: 0.95, side: THREE.DoubleSide, ...extra });

export interface Stadium {
  sky: THREE.Mesh;
  grass: THREE.Mesh;
  group: THREE.Group;
  jump: THREE.Group;
  javelin: THREE.Group;
  archery: THREE.Group;
  podium: THREE.Group;
  blocks: THREE.Group;
  /** The running surface, shared with extra equipment. */
  surface: THREE.Material;
  /** Ground an event lays over the grass: min x, max x, min z, max z. */
  cover: readonly [number, number, number, number] | null;
  setBoard(title: string, line: string): void;
  setLook(p: Preset, rain: boolean): void;
  /** Fill the stands with these countries' flags. The first one gets its own block of fans. */
  setNations(codes: string[]): void;
  update(time: number, excitement: number, wind: number, camera: THREE.Camera): void;
}

export function buildStadium(quality: "high" | "low"): Stadium {
  const group = new THREE.Group();
  const add = (g: THREE.BufferGeometry, m: THREE.Material, parent: THREE.Object3D = group, shadow = true) => {
    const mesh = new THREE.Mesh(g, m);
    mesh.receiveShadow = shadow;
    parent.add(mesh);
    return mesh;
  };
  const rng = makeRng(2027);

  /* Sky */
  const col3 = (c: string) => ({ value: new THREE.Color(c) });
  const skyU = { uTop: col3("#5AAAE0"), uLow: col3("#D4EEF8"), uCloud: col3("#fff"), uShade: col3("#E6EFF8"), uStars: { value: 0 }, uCover: { value: 0 }, uSun: { value: new THREE.Vector3(0, 1, 0) }, uSunC: col3("#000") };
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(900, 32, 20),
    new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false, uniforms: skyU,
      vertexShader: "varying vec3 d; void main(){ d = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }",
      fragmentShader: `varying vec3 d; uniform vec3 uTop, uLow, uCloud, uShade; uniform vec3 uSun, uSunC; uniform float uStars, uCover;
        float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
        float n(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
          return mix(mix(h(i),h(i+vec2(1,0)),f.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x), f.y); }
        float fbm(vec2 p){ float a=.5, s=0.; for(int i=0;i<5;i++){ s+=a*n(p); p=p*2.1+7.; a*=.5; } return s; }
        void main(){
          float y = max(d.y, 0.);
          vec3 col = mix(uLow, uTop, pow(y, .5));
          vec2 g = floor(d.xz / (y + .5) * 430.);
          col += uStars * step(.9975, h(g)) * h(g + 3.) * .8 * smoothstep(.06, .3, y);
          vec2 p = d.xz / (y + .22) * 1.5;
          float sunny = max(dot(d, uSun), 0.);
          col += uSunC * (pow(sunny, 900.) * 9. + pow(sunny, 40.) * .22 + pow(sunny, 6.) * .12);
          // Billowing cloud with its sunward side lit
          float base = fbm(p + 3.), c = smoothstep(.47 - uCover * .4, .74 - uCover * .3, base + (fbm(p * 3.3) - .5) * .16);
          float lit = clamp(.5 + (base - fbm(p + 3. + uSun.xz * .22)) * 3.4, 0., 1.);
          vec3 cloud = mix(uShade, uCloud, lit) + uSunC * pow(sunny, 8.) * .25;
          col = mix(col, cloud, c * smoothstep(.02, .24, y) * .94);
          gl_FragColor = vec4(col, 1.);
          #include <colorspace_fragment>
        }`,
    }),
  );
  group.add(sky);

  /* Ground and infield */
  /** Materials dimmed at night: those in the stands, and those beyond the stadium. */
  const dim: { stands: [THREE.MeshStandardMaterial | THREE.MeshLambertMaterial, THREE.Color][]; outside: [THREE.MeshStandardMaterial | THREE.MeshLambertMaterial, THREE.Color][] } = { stands: [], outside: [] };
  const dims = <T extends THREE.MeshStandardMaterial | THREE.MeshLambertMaterial>(where: "stands" | "outside", m: T) => { dim[where].push([m, m.color.clone()]); return m; };
  add(new THREE.CircleGeometry(900, 48).rotateX(-Math.PI / 2).translate(L.CX, -0.08, L.CZ), dims("outside", flat("#7FAE6E")), group, false);
  const tile = quality === "high" ? 1024 : 512;
  const turf = grassSurface(tile);
  turf.map.repeat.set(96, 60);
  turf.normalMap.repeat.set(96, 60);
  const turfMat = surfaced(turf, { roughness: 1, envMapIntensity: 0.45 }, 0.9);
  turfMat.onBeforeCompile = (sh) => {
    sh.vertexShader = "varying vec2 vG;\n" + sh.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\nvG = position.xz;");
    sh.fragmentShader = `varying vec2 vG;
      float gh(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
      float gn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(gh(i),gh(i+vec2(1,0)),f.x), mix(gh(i+vec2(0,1)),gh(i+vec2(1,1)),f.x), f.y); }\n` + sh.fragmentShader.replace("#include <map_fragment>", `#include <map_fragment>
      // A second, larger copy of the texture hides the repeat. Broad patches and mowing stripes sit on top.
      diffuseColor.rgb = mix(diffuseColor.rgb, texture2D(map, vMapUv * .173 + .37, 4.5).rgb, .4);
      float patchy = gn(vG * .09) * .6 + gn(vG * .31) * .4;
      diffuseColor.rgb *= mix(vec3(.88, .92, .8), vec3(1.14, 1.08, 1.02), patchy);
      float s = sin(vG.x * 3.14159 / 6.);
      diffuseColor.rgb *= mix(.86, 1.12, smoothstep(-.06, .06, s)) * 1.12;`);
  };
  add(rect(-60, 180, -115, 35, -0.02), turfMat);
  const grass = new Grass(quality === "high" ? 70000 : 12000, quality === "high" ? 11 : 6);
  group.add(grass.mesh);

  /* Track */
  const rubber = rubberSurface(tile);
  const trackMat = surfaced(rubber, { color: "#BC4A5B", roughness: 0.86 }, 0.8);
  trackMat.onBeforeCompile = (sh) => {
    sh.vertexShader = "varying vec2 vG;\n" + sh.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\nvG = position.xz;");
    sh.fragmentShader = `varying vec2 vG;
      float gh(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
      float gn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(gh(i),gh(i+vec2(1,0)),f.x), mix(gh(i+vec2(0,1)),gh(i+vec2(1,1)),f.x), f.y); }\n` + sh.fragmentShader.replace("#include <map_fragment>", `#include <map_fragment>
      // Foot traffic wears the middle of each lane, and weather marks it unevenly
      float worn = gn(vG * vec2(.35, 1.4)) * .55 + gn(vG * 2.3) * .3 + gn(vG * 9.) * .15;
      diffuseColor.rgb *= mix(.84, 1.1, worn);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(.33))), .1 * worn);`);
  };
  const straightGeo = (x0: number, x1: number, z0: number, z1: number, y: number) => {
    const g = rect(x0, x1, z0, z1, y);
    const uv = g.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * (x1 - x0), uv.getY(i) * (z1 - z0));
    return g;
  };
  add(band(-0.3, 0.0, L.TRACK_W + 0.5, 0.0, Math.round(AROUND), [24, 64], L.TRACK_W + 0.8), trackMat);
  add(straightGeo(-16, 20, -0.3, L.TRACK_W + 0.5, 0.008), trackMat);
  add(straightGeo(96, 122, -0.3, L.TRACK_W + 0.5, 0.008), trackMat);
  // Aluminium kerb round the inside
  add(band(-0.36, 0.05, -0.3, 0.05, 1, [24, 64]), new THREE.MeshStandardMaterial({ color: "#e8eaee", metalness: 0.7, roughness: 0.35, side: THREE.DoubleSide }));
  add(band(-0.3, 0, -0.3, 0.05, 1, [24, 64]), new THREE.MeshStandardMaterial({ color: "#e8eaee", metalness: 0.7, roughness: 0.35, side: THREE.DoubleSide }));

  const lineMat = flat("#F0EEE8", { roughness: 0.75, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const lines: THREE.BufferGeometry[] = [];
  for (let i = 0; i <= L.LANES; i++) {
    const z = i * L.LANE_W;
    lines.push(band(z - 0.025, 0.02, z + 0.025, 0.02, 1, [24, 64]));
    lines.push(rect(-10, 16, z - 0.03, z + 0.03, 0.021), rect(99, 121, z - 0.03, z + 0.03, 0.021));
  }
  lines.push(rect(-0.05, 0, 0, L.TRACK_W, 0.022), rect(100, 100.07, 0, L.TRACK_W, 0.022));
  lines.forEach((g) => { if (!g.index) throw new Error("line geometry needs an index"); });
  add(mergeGeometries(lines)!, lineMat);

  // Chequered finish strip and lane numbers
  const check = canvasTexture(64, 512, (c) => {
    for (let y = 0; y < 32; y++) for (let x = 0; x < 4; x++) {
      c.fillStyle = (x + y) % 2 ? COLORS.indigo : "#fff";
      c.fillRect(x * 16, y * 16, 16, 16);
    }
  }).texture;
  add(rect(100.07, 101.2, 0, L.TRACK_W, 0.024), flat("#fff", { map: check, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }));
  for (let i = 0; i < L.LANES; i++) {
    const num = canvasTexture(128, 128, (c) => {
      c.fillStyle = "#fff";
      c.font = `900 120px ${UI_FONT}`;
      c.textAlign = "center";
      c.textBaseline = "middle";
      c.fillText(String(i + 1), 64, 70);
    }).texture;
    for (const x of [-2.6, 103]) {
      const g = new THREE.PlaneGeometry(0.95, 0.95).rotateX(-Math.PI / 2).rotateY(-Math.PI / 2);
      g.translate(x, 0.026, L.laneZ(i));
      add(g, flat("#fff", { map: num, transparent: true, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }));
    }
  }

  /* Apron, boards, stands */
  add(band(L.TRACK_W + 0.5, -0.01, 17, -0.01, Math.round(AROUND), [24, 64], 7), surfaced(rubber, { color: "#3F6E78", roughness: 0.9 }, 0.7));
  const boards = canvasTexture(2048, 64, (c) => {
    const text = ["TEMASYA", "KUALA LUMPUR 2027"];
    const col = [COLORS.indigo, COLORS.turmeric, "#0F6E5A", COLORS.hibiscusDeep];
    for (let i = 0; i < 4; i++) {
      c.fillStyle = col[i];
      c.fillRect(i * 512, 0, 512, 64);
      c.fillStyle = i === 1 ? COLORS.indigo : "#fff";
      c.font = `900 ${i % 2 ? 34 : 46}px ${UI_FONT}`;
      c.textAlign = "center";
      c.textBaseline = "middle";
      c.fillText(text[i % 2], i * 512 + 256, 35);
      // Songket diamonds at each seam
      for (let k = 0; k < 3; k++) {
        const x = i * 512 + 10 + k * 14;
        c.beginPath();
        c.moveTo(x, 20); c.lineTo(x + 6, 32); c.lineTo(x, 44); c.lineTo(x - 6, 32);
        c.fill();
      }
    }
  }).texture;
  boards.wrapS = THREE.RepeatWrapping;
  boards.repeat.x = -1; // The band runs clockwise, so flip it to read from the infield
  const boardMat = new THREE.MeshStandardMaterial({ map: boards, side: THREE.DoubleSide, roughness: 0.6, emissive: "#ffffff", emissiveMap: boards, emissiveIntensity: 0.25 });
  add(band(17, 0, 17, 1.1, 14), boardMat, group, false);

  const concrete = concreteSurface(quality === "high" ? 512 : 256);
  const metres = Math.round(AROUND / 2);
  const concreteMat = (tint: string) => dims("stands", surfaced(concrete, { color: tint }, 0.6));
  const steel = (tint: string, rough = 0.4) => new THREE.MeshStandardMaterial({ color: tint, metalness: 0.75, roughness: rough, side: THREE.DoubleSide });
  const BASE = 18;
  const TIERS = [
    { base: BASE, low: 1.5, rows: 19, depth: 0.84, rise: 0.46 },
    { base: 32.4, low: 13.6, rows: 14, depth: 0.8, rise: 0.6 },
  ];
  add(band(17, 1.1, BASE, 1.5, metres, [24, 64], 0.6), concreteMat("#C9C8C2"), group, false);

  const steps: THREE.BufferGeometry[] = [], seatRows: THREE.BufferGeometry[] = [], seats: Seat[] = [], stairs: THREE.Matrix4[] = [], doors: THREE.Matrix4[] = [];
  const AISLES = 46, spacing = quality === "high" ? 0.56 : 0.72, keep = quality === "high" ? 0.95 : 0.9;
  const o = new THREE.Object3D();
  TIERS.forEach((t, ti) => {
    for (let r = 0; r < t.rows; r++) {
      const off = t.base + r * t.depth, y = t.low + r * t.rise;
      steps.push(band(off, y, off + t.depth, y, metres, [24, 64], t.depth / 2), band(off + t.depth, y, off + t.depth, y + t.rise, metres, [24, 64], t.rise / 2));
      seatRows.push(band(off + t.depth * 0.62, y + 0.1, off + t.depth * 0.74, y + 0.78, Math.round(AROUND / 0.56), [24, 64]));
      const pts = L.ringPoints(off + t.depth * 0.55, 24, 64);
      let run = rng() * spacing;
      for (let i = 0; i < pts.length - 1; i++) {
        const p = pts[i], q = pts[i + 1], len = Math.hypot(q.x - p.x, q.z - p.z), tx = (q.x - p.x) / len, tz = (q.z - p.z) / len;
        for (; run < len; run += spacing) {
          const x = p.x + tx * run, z = p.z + tz * run, d = p.d + (q.d - p.d) * (run / len);
          const aisle = Math.abs(((d * AISLES) % 1) - 0.5) * (AROUND / AISLES);
          const door = ti === 0 && r > 7 && r < 13 && Math.floor(d * AISLES) % 2 === 0;
          if (aisle < (door ? 1.9 : 0.72) || rng() > keep) continue;
          // The path runs clockwise seen from above, so the field is to its right
          seats.push({ x, y, z, nx: -tz * -1, nz: tx * -1 });
        }
        run -= len;
      }
    }
    for (let a = 0; a < AISLES; a++) {
      const d = (a + 0.5) / AISLES;
      for (let r = 0; r < t.rows * 2; r++) {
        const pts = L.ringPoints(t.base + (r + 0.5) * t.depth / 2, 24, 64);
        let i = pts.findIndex((p) => p.d > d) - 1;
        if (i < 0) i = 0;
        const p = pts[i], q = pts[i + 1], f = (d - p.d) / (q.d - p.d);
        o.position.set(p.x + (q.x - p.x) * f, t.low + (r + 0.5) * t.rise / 2, p.z + (q.z - p.z) * f);
        o.rotation.set(0, Math.atan2(-(q.z - p.z), q.x - p.x), 0);
        o.scale.set(1.15, t.rise / 2 + 0.05, t.depth / 2);
        o.updateMatrix();
        stairs.push(o.matrix.clone());
        if (ti === 0 && a % 2 === 0 && r === 17) { o.position.y += 1.05; o.scale.set(3, 2.35, 1.3); o.updateMatrix(); doors.push(o.matrix.clone()); }
      }
    }
  });
  add(mergeGeometries(steps)!, concreteMat("#B5B4AF"), group, false);
  const seatMat = dims("stands", new THREE.MeshStandardMaterial({ map: seatTexture("#2B4C8C"), alphaTest: 0.5, roughness: 0.55, side: THREE.DoubleSide }));
  add(mergeGeometries(seatRows)!, seatMat, group, false);
  const instanced = (g: THREE.BufferGeometry, m: THREE.Material, list: THREE.Matrix4[]) => {
    const mesh = new THREE.InstancedMesh(g, m, list.length);
    list.forEach((k, i) => mesh.setMatrixAt(i, k));
    mesh.frustumCulled = false;
    group.add(mesh);
  };
  instanced(new THREE.BoxGeometry(1, 1, 1), concreteMat("#DAD8CF"), stairs);
  // Entrances from the concourse: a concrete surround with a dark opening
  instanced(new THREE.BoxGeometry(1, 1, 1), concreteMat("#CFCDC6"), doors);
  instanced(new THREE.BoxGeometry(0.8, 0.86, 1.02).translate(0, -0.06, 0), new THREE.MeshStandardMaterial({ color: "#15161c", roughness: 1 }), doors);
  const gap = TIERS[0].base + TIERS[0].rows * TIERS[0].depth, gapY = TIERS[0].low + TIERS[0].rows * TIERS[0].rise;
  const T2 = TIERS[1], topOff = T2.base + T2.rows * T2.depth, topY = T2.low + T2.rows * T2.rise;
  // Back of the lower tier, underside and front of the upper one, with a lit ribbon board
  add(band(gap, gapY, gap, T2.low, metres, [24, 64], 2), dims("stands", new THREE.MeshStandardMaterial({ color: "#3b4152", roughness: 0.35, metalness: 0.2, side: THREE.DoubleSide })), group, false);
  add(band(T2.base, T2.low - 1.5, gap + 0.2, T2.low - 1.2, metres, [24, 64], 1), concreteMat("#8E8D89"), group, false);
  add(band(T2.base, T2.low - 1.5, T2.base, T2.low - 0.35, metres, [24, 64], 0.6), concreteMat("#D5D3CC"), group, false);
  add(band(T2.base - 0.06, T2.low - 1.4, T2.base - 0.06, T2.low - 0.45, 16, [24, 64]), boardMat, group, false);
  add(band(topOff, T2.low, topOff, topY + 4.5, metres, [24, 64], 8), concreteMat("#D5D7DC"), group, false);
  // Glass balustrades with steel rails
  const glass = new THREE.MeshStandardMaterial({ color: "#cfe3ea", transparent: true, opacity: 0.16, roughness: 0.05, metalness: 0.1, side: THREE.DoubleSide, depthWrite: false });
  for (const [off, y] of [[BASE, 1.5], [T2.base, T2.low - 0.35]]) {
    add(band(off, y, off, y + 0.95, 1, [24, 64]), glass, group, false);
    add(band(off - 0.03, y + 0.97, off + 0.04, y + 0.97, 1, [24, 64]), steel("#c9ced6"), group, false);
    add(band(off, y + 0.92, off, y + 1.0, 1, [24, 64]), steel("#c9ced6"), group, false);
  }

  const inHome = (x: number, z: number) => Math.hypot(x - 92, (z - 24) * 0.7) < 15;
  const crowd = new Crowd(seats, (s) => s.y < 11 && inHome(s.x, s.z));
  group.add(crowd.mesh);
  const crowdTime = crowd.time, crowdUp = crowd.up, crowdDim = crowd.dim, crowdFlash = crowd.flash;
  const col = new THREE.Color();
  const spots = seats.map((s) => ({ ...s, rot: Math.atan2(s.nx, s.nz) }));
  const fanSpots = spots.flatMap((s, i) => (s.y < 11 && inHome(s.x, s.z) ? [{ i }] : []));

  /* Flags held up in the crowd */
  const CELL = 192;
  const atlas = canvasTexture(CELL * 4, 128 * 3, (c) => NATIONS.forEach((n, i) => drawFlag(c, n.code, (i % 4) * CELL, Math.floor(i / 4) * 128, CELL, 128))).texture;
  const FLAGS = quality === "high" ? 190 : 80;
  const flagPlane = new THREE.PlaneGeometry(1.5, 1, 6, 1).translate(0.75, 0, 0);
  const cells = new THREE.InstancedBufferAttribute(new Float32Array(FLAGS), 1);
  flagPlane.setAttribute("cell", cells);
  const flagMat = new THREE.MeshLambertMaterial({ map: atlas, side: THREE.DoubleSide });
  flagMat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { uT: crowdTime, uUp: crowdUp, uDim: crowdDim });
    sh.vertexShader = "attribute float cell; uniform float uT, uUp;\n" + sh.vertexShader
      .replace("#include <uv_vertex>", "#include <uv_vertex>\nvMapUv = vec2((uv.x + mod(cell, 4.)) / 4., (uv.y + 2. - floor(cell / 4.)) / 3.);")
      .replace("#include <begin_vertex>", `#include <begin_vertex>
        float k = fract(sin(dot(instanceMatrix[3].xz, vec2(12.9,78.2))) * 437.5) * 6.28;
        float sway = sin(uT * 2.4 + k) * (.15 + uUp * .5);
        transformed.z += sin(position.x * 4. - uT * 7. + k) * .13 * position.x;
        transformed.y += sway * .25 - position.x * .12;
        transformed.x += sway * .35;`);
    sh.fragmentShader = "uniform float uDim;\n" + sh.fragmentShader.replace("#include <opaque_fragment>", "outgoingLight *= mix(uDim, 1., .35);\n#include <opaque_fragment>");
  };
  const flagMesh = new THREE.InstancedMesh(flagPlane, flagMat, FLAGS);
  flagMesh.frustumCulled = false;
  for (let i = 0; i < FLAGS; i++) {
    // A quarter of them stand in the home fans' block
    const pick = i % 4 === 0 && fanSpots.length ? spots[fanSpots[Math.floor(rng() * fanSpots.length)].i] : spots[Math.floor(rng() * spots.length)];
    o.position.set(pick.x, pick.y + 2.15, pick.z);
    o.rotation.set(0, pick.rot, 0);
    o.scale.setScalar(0.85 + rng() * 0.5);
    o.updateMatrix();
    flagMesh.setMatrixAt(i, o.matrix);
  }
  group.add(flagMesh);
  const setNations = (codes: string[]) => {
    crowd.setFans(codes[0]);
    for (let i = 0; i < FLAGS; i++) {
      const code = i % 4 === 0 ? codes[0] : codes[(i * 7) % codes.length];
      cells.setX(i, NATIONS.findIndex((n) => n.code === code));
    }
    cells.needsUpdate = true;
  };
  setNations(["MAS", ...NATIONS.map((n) => n.code)]);

  /* Roof: white tensile fabric pulled into low wau (kite) peaks over steel trusses */
  const PEAKS = 44, FRONT = 25, EAVE = topY + 6.5;
  const fold = (d: number) => Math.abs(((d * PEAKS) % 1) - 0.5) * 2;
  const roofMat = new THREE.MeshStandardMaterial({ color: "#EFEDE6", side: THREE.DoubleSide, roughness: 0.7, emissive: "#F4EFE2", emissiveIntensity: 0.2 });
  const rs: [number, number] = [44, 88];
  add(band(FRONT, (d) => EAVE + 0.6 + (1 - fold(d)) * 0.8, 36, (d) => EAVE + 1 + (1 - fold(d)) * 2.6, 1, rs), roofMat, group, false);
  add(band(36, (d) => EAVE + 1 + (1 - fold(d)) * 2.6, topOff + 3, (d) => EAVE - 0.6 + (1 - fold(d)) * 1.2, 1, rs), roofMat, group, false);
  const bars: THREE.BufferGeometry[] = [];
  const bar = (a: THREE.Vector3, b: THREE.Vector3, r0: number) => {
    const g = new THREE.CylinderGeometry(r0, r0, a.distanceTo(b), 6);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize()));
    bars.push(g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2));
  };
  const ringAt = (off: number, d: number, y: number) => {
    const pts = L.ringPoints(off, 24, 64);
    const i = Math.max(0, pts.findIndex((p) => p.d > d) - 1), p = pts[i], q = pts[i + 1], f = (d - p.d) / (q.d - p.d);
    return new THREE.Vector3(p.x + (q.x - p.x) * f, y, p.z + (q.z - p.z) * f);
  };
  for (let k = 0; k < PEAKS; k++) {
    const d = (k + 0.001) / PEAKS, back = topOff + 2, n = 6;
    let low = ringAt(back, d, EAVE - 2.6), high = ringAt(back, d, EAVE - 0.8);
    bar(ringAt(back, d, 0), high, 0.24);
    for (let i = 1; i <= n; i++) {
      const t = i / n, off = back + (FRONT - back) * t;
      const l = ringAt(off, d, EAVE - 2.6 + t * 2.6), u = ringAt(off, d, EAVE - 0.8 + Math.sin(t * Math.PI * 0.9) * 1.1 + t * 0.9);
      bar(low, l, 0.1); bar(high, u, 0.1); bar(i % 2 ? low : high, i % 2 ? u : l, 0.055);
      low = l; high = u;
    }
  }
  add(mergeGeometries(bars)!, dims("stands", steel("#E4E7EC", 0.5)), group, false);
  add(band(FRONT, EAVE + 0.1, FRONT, EAVE + 0.75, 1, rs), dims("stands", steel("#D8DCE3", 0.45)), group, false);

  /* Floodlights under the front edge of the roof */
  const lampMat = new THREE.MeshBasicMaterial({ color: "#8A90A8", fog: false });
  const lampGeos: THREE.BufferGeometry[] = [], housings: THREE.BufferGeometry[] = [], glow: number[] = [];
  const LAMPS = 40;
  for (let i = 0; i < LAMPS; i++) {
    const d = (i + 0.5) / LAMPS, p = ringAt(FRONT + 0.3, d, EAVE - 0.5), q = ringAt(FRONT + 0.3, Math.min(0.9999, d + 0.002), 0), yaw = Math.atan2(-(q.z - p.z), q.x - p.x);
    const put = (g: THREE.BufferGeometry) => g.rotateX(-0.55).rotateY(yaw).translate(p.x, p.y, p.z);
    for (let c = -3; c <= 3; c++) for (const y of [-0.26, 0.26]) lampGeos.push(put(new THREE.CircleGeometry(0.2, 12).rotateY(Math.PI).translate(c * 0.52, y, -0.12)));
    housings.push(put(new THREE.BoxGeometry(3.9, 1.15, 0.2)));
    glow.push(p.x, p.y, p.z);
  }
  lampMat.side = THREE.DoubleSide;
  add(mergeGeometries(lampGeos)!, lampMat, group, false);
  add(mergeGeometries(housings)!, steel("#4a4f5c", 0.5), group, false);
  const halo = canvasTexture(128, 128, (c) => {
    const g = c.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, "rgba(255,255,255,1)");
    g.addColorStop(0.12, "rgba(235,243,255,.75)");
    g.addColorStop(0.4, "rgba(200,220,255,.16)");
    g.addColorStop(1, "rgba(180,205,255,0)");
    c.fillStyle = g;
    c.fillRect(0, 0, 128, 128);
  }).texture;
  const glowMat = new THREE.PointsMaterial({ map: halo, size: 24, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0, fog: false });
  const glowGeo = new THREE.BufferGeometry();
  glowGeo.setAttribute("position", new THREE.Float32BufferAttribute(glow, 3));
  const glows = new THREE.Points(glowGeo, glowMat);
  glows.frustumCulled = false;
  group.add(glows);

  /* City and hills on the horizon */
  const box = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
  const windows = { value: 0 };
  const cityMat = dims("outside", new THREE.MeshStandardMaterial({ roughness: 0.5, metalness: 0 }));
  cityMat.onBeforeCompile = (sh) => {
    sh.uniforms.uWin = windows;
    sh.vertexShader = "varying vec3 vB, vBN; varying vec2 vS;\n" + sh.vertexShader.replace("#include <begin_vertex>", `#include <begin_vertex>
      vB = position * vec3(length(instanceMatrix[0]), length(instanceMatrix[1]), length(instanceMatrix[2])); vBN = normal; vS = vec2(fract(instanceMatrix[3].x * .137), fract(instanceMatrix[3].z * .191));`);
    sh.fragmentShader = "varying vec3 vB, vBN; varying vec2 vS; uniform float uWin; float gGlass = 0.; vec2 gCell = vec2(0.);\n" + sh.fragmentShader
      .replace("#include <map_fragment>", `#include <map_fragment>
        // Three kinds of building: curtain-wall glass, ribbon windows, and flats with balconies
        float across = abs(vBN.x) > .5 ? vB.z : vB.x, wall = step(abs(vBN.y), .5);
        vec2 size = vS.x < .45 ? vec2(1.6, 3.6) : vS.x < .72 ? vec2(7., 3.5) : vec2(3.3, 3.1);
        vec2 w = vec2(across, vB.y) / size, f = fract(w); gCell = floor(w);
        vec2 lo = vS.x < .45 ? vec2(.05, .07) : vS.x < .72 ? vec2(.02, .42) : vec2(.24, .32), hi = vS.x < .45 ? vec2(.95, .93) : vS.x < .72 ? vec2(.98, .92) : vec2(.76, .84);
        vec2 aa = fwidth(w) * .75 + .001, e = smoothstep(lo - aa, lo + aa, f) * (1. - smoothstep(hi - aa, hi + aa, f));
        gGlass = e.x * e.y * wall;
        float pane = fract(sin(dot(gCell, vec2(12.99, 78.23)) + vS.y * 40.) * 4375.5);
        diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(.05, .09, .13), vec3(.12, .2, .26), pane * .6 + vS.y * .4), gGlass);`)
      .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nroughnessFactor = mix(.85, .07, gGlass);")
      .replace("#include <metalnessmap_fragment>", "#include <metalnessmap_fragment>\nmetalnessFactor = gGlass * .55;")
      .replace("#include <opaque_fragment>", `
        float on = step(.7, fract(sin(dot(gCell, vec2(41.3, 289.1)) + floor(vS.x * 90.)) * 4375.5));
        outgoingLight += gGlass * on * uWin * mix(vec3(1., .72, .4), vec3(.8, .9, 1.), step(.8, vS.y)) * .9;
        #include <opaque_fragment>`);
  };
  const towers: { m: THREE.Matrix4; c: string }[] = [];
  for (let i = 0; i < 210; i++) {
    const a = rng() * Math.PI * 2, r = 300 + rng() * 270, tall = Math.pow(rng(), 2.6), w = 20 + rng() * 18, dpt = 20 + rng() * 18, hh = 34 + tall * 175, yaw = rng() * 3;
    const c = ["#C9CBCB", "#B9B2A6", "#D6D1C6", "#A9B2BA", "#8F979F", "#E2DED4"][Math.floor(rng() * 6)];
    const put = (k: number, y: number, height: number) => {
      o.position.set(L.CX + Math.cos(a) * r, y, L.CZ + Math.sin(a) * r);
      o.rotation.set(0, yaw, 0);
      o.scale.set(w * k, height, dpt * k);
      o.updateMatrix();
      towers.push({ m: o.matrix.clone(), c });
    };
    put(1, -1, hh);
    if (tall > 0.18) { put(0.76, hh - 2, hh * 0.26); put(0.44, hh * 1.25 - 3, hh * 0.12); }
    if (tall > 0.5) put(0.035, hh * 1.36 - 3, 26);
  }
  const city = new THREE.InstancedMesh(box, cityMat, towers.length);
  towers.forEach((t, i) => { city.setMatrixAt(i, t.m); city.setColorAt(i, col.set(t.c)); });
  city.frustumCulled = false;
  group.add(city);
  const hills = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 24, 12), dims("outside", new THREE.MeshLambertMaterial({ color: "#4C7262" })), 26);
  for (let i = 0; i < 26; i++) {
    const a = (i / 26) * Math.PI * 2;
    o.position.set(L.CX + Math.cos(a) * 690, -12, L.CZ + Math.sin(a) * 690);
    o.rotation.set(0, 0, 0);
    o.scale.set(120, 50 + rng() * 55, 120);
    o.updateMatrix();
    hills.setMatrixAt(i, o.matrix);
  }
  hills.frustumCulled = false;
  group.add(hills);

  /* Big screen beyond the finish */
  const screen = canvasTexture(1024, 384, () => {});
  const board = new THREE.Group();
  const face = new THREE.Mesh(new THREE.PlaneGeometry(27, 10.1), new THREE.MeshBasicMaterial({ map: screen.texture, fog: false }));
  face.position.z = 0.55;
  const frame = new THREE.Mesh(new THREE.BoxGeometry(28.4, 11.5, 1), flat("#F3F4F9"));
  board.add(frame, face);
  board.position.set(L.CX + L.HALF_STRAIGHT + L.INNER_R + 26, EAVE - 6.6, L.CZ);
  board.rotation.y = -Math.PI / 2;
  group.add(board);
  const setBoard = (title: string, line: string) => {
    const c = screen.ctx;
    c.fillStyle = COLORS.indigo;
    c.fillRect(0, 0, 1024, 384);
    c.fillStyle = COLORS.turmeric;
    for (let i = 0; i < 34; i++) {
      c.beginPath();
      c.moveTo(i * 31, 358); c.lineTo(i * 31 + 10, 370); c.lineTo(i * 31, 382); c.lineTo(i * 31 - 10, 370);
      c.fill();
    }
    c.fillStyle = "#fff";
    c.textBaseline = "middle";
    c.font = `700 72px ${UI_FONT}`;
    c.fillText(title, 50, 90, 920);
    c.fillStyle = COLORS.turmeric;
    c.font = `900 150px ${UI_FONT}`;
    c.fillText(line, 46, 230, 930);
    screen.texture.needsUpdate = true;
  };
  setBoard("Temasya", "Kuala Lumpur");

  /* Starting blocks */
  const blocks = new THREE.Group();
  for (let i = 0; i < L.LANES; i++) {
    for (const [x, dz] of [[-0.5, 0.085], [-0.9, -0.085]]) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.16, 0.14), flat(COLORS.indigo));
      b.position.set(x, 0.1, L.laneZ(i) + dz);
      b.rotation.z = 0.6;
      b.castShadow = true;
      blocks.add(b);
    }
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.04, 0.06), flat("#DDE1EC"));
    rail.position.set(-0.75, 0.03, L.laneZ(i));
    blocks.add(rail);
  }
  group.add(blocks);

  /* Long jump */
  const jump = new THREE.Group();
  const J = L.JUMP;
  add(straightGeo(J.start - 3, J.pitStart, J.z - 0.75, J.z + 0.75, 0.01), trackMat, jump);
  add(mergeGeometries([rect(J.start - 3, J.pitStart, J.z - 0.8, J.z - 0.75, 0.02), rect(J.start - 3, J.pitStart, J.z + 0.75, J.z + 0.8, 0.02)])!, lineMat, jump);
  add(rect(J.board - 0.28, J.board, J.z - 0.75, J.z + 0.75, 0.024), lineMat, jump);
  add(rect(J.board, J.board + 0.12, J.z - 0.75, J.z + 0.75, 0.024), flat(COLORS.turmeric, { polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }), jump);
  const sand = sandSurface(quality === "high" ? 1024 : 512);
  sand.map.repeat.set(4, 1.3);
  sand.normalMap.repeat.set(4, 1.3);
  add(rect(J.pitStart, J.pitEnd, J.z - 1.6, J.z + 1.6, 0.015), surfaced(sand, {}, 1.2), jump);
  const kerb = [
    new THREE.BoxGeometry(J.pitEnd - J.pitStart + 0.3, 0.1, 0.15).translate((J.pitStart + J.pitEnd) / 2, 0.03, J.z - 1.68),
    new THREE.BoxGeometry(J.pitEnd - J.pitStart + 0.3, 0.1, 0.15).translate((J.pitStart + J.pitEnd) / 2, 0.03, J.z + 1.68),
    new THREE.BoxGeometry(0.15, 0.1, 3.4).translate(J.pitEnd + 0.08, 0.03, J.z),
  ];
  add(mergeGeometries(kerb)!, flat("#fff"), jump);
  const label = (text: string, size: number) => {
    const t = canvasTexture(256, 128, (c) => {
      c.fillStyle = COLORS.indigo;
      c.fillRect(0, 0, 256, 128);
      c.fillStyle = "#fff";
      c.font = `900 92px ${UI_FONT}`;
      c.textAlign = "center";
      c.textBaseline = "middle";
      c.fillText(text, 128, 70, 230);
    }).texture;
    return new THREE.Mesh(new THREE.BoxGeometry(size * 2, size, 0.06), flat("#fff", { map: t }));
  };
  for (let m = 5; m <= 9; m++) {
    const s = label(String(m), 0.34);
    s.position.set(J.board + m, 0.22, J.z - 2.05);
    jump.add(s);
  }
  group.add(jump);

  /* Javelin */
  const jav = new THREE.Group();
  const V = L.JAVELIN;
  add(straightGeo(V.start - 3, V.line, V.z - 2, V.z + 2, 0.01), trackMat, jav);
  const jl: THREE.BufferGeometry[] = [
    rect(V.start - 3, V.line, V.z - 2.05, V.z - 2, 0.02), rect(V.start - 3, V.line, V.z + 2, V.z + 2.05, 0.02),
    // The foul line is an arc of 8 m radius, as on a real runway
    new THREE.RingGeometry(7.93, 8.0, 24, 1, -0.2527, 0.5054).rotateX(-Math.PI / 2).translate(V.line - 8, 0.024, V.z),
  ];
  const sector = Math.tan((14.5 * Math.PI) / 180);
  for (const s of [-1, 1]) {
    const len = 102 / Math.cos((14.5 * Math.PI) / 180);
    const g = new THREE.PlaneGeometry(len - 8, 0.08).rotateX(-Math.PI / 2).translate(len / 2 + 4, 0, 0).rotateY(-s * Math.atan(sector));
    jl.push(g.translate(V.line - 8, 0.02, V.z));
  }
  for (let d = 30; d <= 90; d += 10) {
    const half = 0.2527;
    jl.push(new THREE.RingGeometry(d + 8 - 0.05, d + 8 + 0.05, 48, 1, -half, half * 2).rotateX(-Math.PI / 2).translate(V.line - 8, 0.02, V.z));
    for (const s of [-1, 1]) {
      const sign = label(String(d), 1.1);
      const a = half + 0.02;
      sign.position.set(V.line - 8 + (d + 8) * Math.cos(a), 0.6, V.z + s * (d + 8) * Math.sin(a));
      sign.rotation.y = -Math.PI / 2;
      jav.add(sign);
    }
  }
  add(mergeGeometries(jl)!, lineMat, jav);
  group.add(jav);

  /* Archery */
  const arch = new THREE.Group();
  const A = L.ARCHERY;
  const butt = new THREE.Mesh(new THREE.BoxGeometry(0.35, 1.5, 1.5), flat("#D8B478"));
  butt.position.set(A.target + 0.2, A.height, A.z);
  const faceTex = canvasTexture(1024, 1024, (c) => {
    c.clearRect(0, 0, 1024, 1024);
    const rings = ["#fff", "#fff", "#222", "#222", "#2FA4DD", "#2FA4DD", "#E2343F", "#E2343F", "#FFD62B", "#FFD62B"];
    rings.forEach((k, i) => {
      c.beginPath();
      c.arc(512, 512, 510 * (1 - i / 10), 0, 7);
      c.fillStyle = k;
      c.fill();
      c.lineWidth = 3;
      c.strokeStyle = i === 2 || i === 3 ? "#fff" : "#222";
      c.stroke();
    });
  }).texture;
  const tf = new THREE.Mesh(new THREE.CircleGeometry(0.61, 64), flat("#fff", { map: faceTex }));
  tf.rotation.y = -Math.PI / 2;
  tf.position.set(A.target, A.height, A.z);
  arch.add(butt, tf);
  for (const s of [-1, 1]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.1, 2.5, 0.1), flat("#B88A4A"));
    leg.position.set(A.target + 0.5, 1.15, A.z + s * 0.55);
    leg.rotation.z = 0.12;
    arch.add(leg);
  }
  add(rect(A.archer - 0.03, A.archer + 0.05, A.z - 8, A.z + 8, 0.02), lineMat, arch);
  // The wind flag above the butt
  const flagGeo = new THREE.PlaneGeometry(0.62, 0.3, 16, 1).translate(0.31, 0, 0);
  const flag = new THREE.Mesh(flagGeo, flat(COLORS.hibiscus));
  flag.position.set(A.target + 0.2, A.height + 1.1, A.z);
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.7, 6), flat("#fff"));
  pole.position.set(A.target + 0.2, A.height + 0.95, A.z);
  arch.add(flag, pole);
  group.add(arch);

  /* Podium: gold in the middle, silver to its right, bronze to its left */
  const podium = new THREE.Group();
  ([[0, 1.0, "1"], [-1.7, 0.7, "2"], [1.7, 0.45, "3"]] as const).forEach(([x, hh, n]) => {
    const t = canvasTexture(256, 256, (c) => {
      c.fillStyle = "#fff";
      c.fillRect(0, 0, 256, 256);
      c.fillStyle = COLORS.hibiscus;
      c.font = `900 190px ${UI_FONT}`;
      c.textAlign = "center";
      c.textBaseline = "middle";
      c.fillText(n, 128, 140);
    }).texture;
    const white = flat("#fff");
    const m = new THREE.Mesh(new THREE.BoxGeometry(1.66, hh, 1.4), [white, white, flat(COLORS.turmeric), white, flat("#fff", { map: t }), white]);
    t.repeat.set(1, hh / 1.66);
    t.offset.set(0, (1 - hh / 1.66) / 2);
    m.position.set(L.PODIUM.x + x, hh / 2, L.PODIUM.z);
    m.castShadow = m.receiveShadow = true;
    podium.add(m);
  });
  group.add(podium);

  const trackTint = trackMat.color;
  const setLook = (p: Preset, rain: boolean) => {
    skyU.uTop.value.set(p.skyTop);
    skyU.uLow.value.set(p.skyLow);
    skyU.uCloud.value.set(p.cloud);
    skyU.uShade.value.set(p.cloudShade);
    if (rain) for (const k of [skyU.uTop, skyU.uLow, skyU.uCloud, skyU.uShade]) { const g = (k.value.r + k.value.g + k.value.b) / 3; k.value.lerp(new THREE.Color(g, g, g * 1.08), 0.55).multiplyScalar(0.68); }
    skyU.uStars.value = rain ? 0 : p.stars;
    skyU.uCover.value = rain ? 1 : 0;
    for (const [m, base] of dim.stands) m.color.copy(base).multiplyScalar(Math.min(1, p.stands));
    for (const [m, base] of dim.outside) m.color.copy(base).multiplyScalar(p.outside);
    crowdDim.value = p.stands;
    crowdFlash.value = 0.25 + p.lamps * 0.75;
    lampMat.color.set("#8A90A8").lerp(new THREE.Color(3, 3.1, 3.3), p.lamps);
    glowMat.opacity = p.lamps;
    boardMat.emissiveIntensity = p.boards;
    skyU.uSun.value.set(...p.sunFrom).normalize();
    skyU.uSunC.value.set(p.sun).multiplyScalar(rain || p.stars ? 0 : 1);
    grass.cuts.value[0].set(0, 0, 0, 0);
    roofMat.emissiveIntensity = p.roof;
    windows.value = p.windows;
    // Wet rubber is darker and shinier
    trackMat.roughness = rain ? 0.24 : 0.86;
    trackTint.set("#BC4A5B").multiplyScalar(rain ? 0.62 : 1);
  };

  let up = 0.1;
  const self: Stadium = {
    surface: trackMat, cover: null,
    sky, grass: grass.mesh, setLook, setNations,
    group, jump, javelin: jav, archery: arch, podium, blocks, setBoard,
    update(time, excitement, wind, camera) {
      grass.update(time, camera);
      const none = [0, 0, 0, 0] as const;
      grass.cuts.value[0].set(...(jump.visible ? ([J.start - 3.1, J.pitEnd + 0.3, J.z - 1.85, J.z + 1.85] as const) : (self.cover ?? none)));
      grass.cuts.value[1].set(...(jav.visible ? ([V.start - 3.1, V.line, V.z - 2.1, V.z + 2.1] as const) : none));
      crowdTime.value = time;
      up += (excitement - up) * 0.06;
      crowdUp.value = up;
      const p = flagGeo.attributes.position as THREE.BufferAttribute;
      const strength = Math.min(1, Math.abs(wind) / 4);
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i);
        p.setZ(i, Math.sin(x * 9 - time * 9) * 0.07 * x * (0.4 + strength));
      }
      p.needsUpdate = true;
      // Flag streams to the right (+z) for positive wind
      flag.rotation.set(0, wind >= 0 ? -Math.PI / 2 : Math.PI / 2, 0);
      flag.rotation.z = -(1 - strength) * 1.1;
    },
  };
  return self;
}
