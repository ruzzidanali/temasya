import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { drawFlag } from "../flags";
import { NATIONS, nation } from "../nations";
import { makeRng } from "../rng";
import type { Preset } from "./ambience";
import * as L from "./layout";

export const COLORS = {
  hibiscus: "#D92B5E", hibiscusDeep: "#B41F4B", turmeric: "#F6B319", indigo: "#1E1C52",
  grass: "#3F9A4B", grassDark: "#368A43", white: "#FFFFFF", concrete: "#D9DCE6",
};
const UI_FONT = '"Anybody Variable", sans-serif';

type Height = number | ((d: number) => number);
const h = (y: Height, d: number) => (typeof y === "function" ? y(d) : y);

/** A band between two offsets around the oval. Used for track, lines, stands, boards and roof. */
function band(offA: number, yA: Height, offB: number, yB: Height, repeat = 1, segs: [number, number] = [24, 40]) {
  const a = L.ringPoints(offA, ...segs), b = L.ringPoints(offB, ...segs);
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  a.forEach((p, i) => {
    const q = b[i];
    pos.push(p.x, h(yA, p.d), p.z, q.x, h(yB, q.d), q.z);
    uv.push(p.d * repeat, 0, p.d * repeat, 1);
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

export interface Stadium {
  group: THREE.Group;
  jump: THREE.Group;
  javelin: THREE.Group;
  archery: THREE.Group;
  podium: THREE.Group;
  blocks: THREE.Group;
  setBoard(title: string, line: string): void;
  setLook(p: Preset, rain: boolean): void;
  /** Fill the stands with these countries' flags. The first one gets its own block of fans. */
  setNations(codes: string[]): void;
  update(time: number, excitement: number, wind: number): void;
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
  const skyU = { uTop: col3("#5AAAE0"), uLow: col3("#D4EEF8"), uCloud: col3("#fff"), uShade: col3("#E6EFF8"), uStars: { value: 0 }, uCover: { value: 0 } };
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(900, 32, 20),
    new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false, uniforms: skyU,
      vertexShader: "varying vec3 d; void main(){ d = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }",
      fragmentShader: `varying vec3 d; uniform vec3 uTop, uLow, uCloud, uShade; uniform float uStars, uCover;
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
          float c = smoothstep(.5 - uCover * .4, .78 - uCover * .3, fbm(p + 3.));
          float lit = smoothstep(.45, .95, fbm(p + 3.25));
          col = mix(col, mix(uCloud, uShade, lit), c * smoothstep(.02, .2, y));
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
  const mow = canvasTexture(512, 64, (c) => {
    for (let i = 0; i < 2; i++) {
      c.fillStyle = i ? COLORS.grass : COLORS.grassDark;
      c.fillRect(i * 256, 0, 256, 64);
    }
    for (let i = 0; i < 5000; i++) {
      c.fillStyle = rng() > 0.5 ? "rgba(255,255,180,.05)" : "rgba(0,30,0,.07)";
      c.fillRect(rng() * 512, rng() * 64, 2, 3);
    }
  }).texture;
  mow.wrapS = mow.wrapT = THREE.RepeatWrapping;
  mow.repeat.set(16, 20);
  add(rect(-60, 180, -115, 35, -0.02), flat("#ffffff", { map: mow, roughness: 1 }));

  /* Track */
  const rubber = canvasTexture(256, 256, (c) => {
    c.fillStyle = COLORS.hibiscus;
    c.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 6000; i++) {
      c.fillStyle = rng() > 0.5 ? "rgba(255,200,215,.10)" : "rgba(70,0,25,.10)";
      c.fillRect(rng() * 256, rng() * 256, 1.6, 1.6);
    }
  }).texture;
  rubber.wrapS = rubber.wrapT = THREE.RepeatWrapping;
  rubber.repeat.set(1, 4);
  const trackMat = flat("#ffffff", { map: rubber, roughness: 0.82 });
  const straightGeo = (x0: number, x1: number, z0: number, z1: number, y: number) => {
    const g = rect(x0, x1, z0, z1, y);
    const uv = g.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * ((x1 - x0) / 2.5), uv.getY(i) * ((z1 - z0) / 10));
    return g;
  };
  add(band(-0.3, 0.0, L.TRACK_W + 0.5, 0.0, 160), trackMat);
  add(straightGeo(-12, 20, -0.3, L.TRACK_W + 0.5, 0.008), trackMat);
  add(straightGeo(96, 122, -0.3, L.TRACK_W + 0.5, 0.008), trackMat);

  const lineMat = flat("#ffffff", { roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const lines: THREE.BufferGeometry[] = [];
  for (let i = 0; i <= L.LANES; i++) {
    const z = i * L.LANE_W;
    lines.push(band(z - 0.03, 0.02, z + 0.03, 0.02));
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
  add(band(L.TRACK_W + 0.5, -0.01, 17, -0.01), flat("#2C7F8C", { roughness: 0.95 }));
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

  const ROWS = 20, DEPTH = 0.85, RISE = 0.48, BASE = 18, LOW = 1.4;
  add(band(17, 1.1, BASE, LOW), dims("stands", flat(COLORS.concrete)), group, false);
  const steps: THREE.BufferGeometry[] = [];
  for (let r = 0; r < ROWS; r++) {
    const o = BASE + r * DEPTH, y = LOW + r * RISE;
    steps.push(band(o, y, o + DEPTH, y), band(o + DEPTH, y, o + DEPTH, y + RISE));
  }
  add(mergeGeometries(steps)!, dims("stands", flat("#8E93B5")), group, false);
  const topOff = BASE + ROWS * DEPTH, topY = LOW + ROWS * RISE;
  add(band(topOff, 0, topOff, topY + 5), dims("stands", flat("#C9CEDF")), group, false);

  /* Crowd: one body and one head, instanced. `arm` marks vertices that swing up when people cheer. */
  const tag = (g: THREE.BufferGeometry, arm: number) => {
    g.setAttribute("arm", new THREE.Float32BufferAttribute(new Array(g.attributes.position.count).fill(arm), 1));
    return g;
  };
  const limb = (x: number) => tag(new THREE.BoxGeometry(0.1, 0.5, 0.11).translate(x, 0.66, 0.02), Math.sign(x));
  const bodyGeo = mergeGeometries([
    tag(new THREE.CylinderGeometry(0.2, 0.15, 0.6, quality === "high" ? 7 : 5, 1).scale(1, 1, 0.68).translate(0, 0.62, 0), 0),
    tag(new THREE.BoxGeometry(0.36, 0.17, 0.44).translate(0, 0.3, 0.14), 0),
    limb(0.25), limb(-0.25),
  ])!;
  const headGeo = tag(new THREE.SphereGeometry(0.14, quality === "high" ? 8 : 5, quality === "high" ? 6 : 4).scale(0.92, 1.12, 1).translate(0, 1.1, 0), 0);
  const spots: { x: number; y: number; z: number; rot: number }[] = [];
  const keep = quality === "high" ? 0.86 : 0.42;
  for (let r = 0; r < ROWS; r++) {
    const pts = L.ringPoints(BASE + r * DEPTH + 0.5, 1, 40);
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i], q = pts[(i + 1) % pts.length];
      const len = Math.hypot(q.x - p.x, q.z - p.z);
      const n = Math.floor(len / 0.62);
      for (let k = 0; k < n; k++) {
        if (rng() > keep) continue;
        const t = (k + 0.5) / n;
        spots.push({
          x: p.x + (q.x - p.x) * t, z: p.z + (q.z - p.z) * t, y: LOW + r * RISE,
          rot: Math.atan2(q.z - p.z, -(q.x - p.x)) + (rng() - 0.5) * 0.4,
        });
      }
    }
  }
  const crowdTime = { value: 0 }, crowdUp = { value: 0.1 };
  const crowdDim = { value: 1 }, crowdFlash = { value: 0 };
  const crowdMat = () => {
    const m = new THREE.MeshLambertMaterial();
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, { uT: crowdTime, uUp: crowdUp, uDim: crowdDim, uFlash: crowdFlash });
      sh.vertexShader = "attribute float arm; uniform float uT, uUp; varying float vFlash;\n" + sh.vertexShader.replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
         float seed = fract(sin(dot(instanceMatrix[3].xz, vec2(12.9898,78.233))) * 43758.5);
         float keen = step(.25, seed);
         // Arms go up with excitement, then wave overhead
         float raise = arm == 0. ? 0. : smoothstep(seed * .8, seed * .8 + .3, uUp) * keen * (2.5 + .35 * sin(uT * (5. + seed * 3.) + seed * 50.));
         if (arm != 0.) {
           vec3 j = vec3(arm * .22, .88, .02), q = transformed - j;
           float a = raise * arm, c = cos(a), s = sin(a);
           transformed = j + vec3(q.x * c - q.y * s, q.x * s + q.y * c, q.z);
         }
         transformed.y += max(0., sin(uT * (5. + seed * 4.) + seed * 40.)) * uUp * keen * .4;
         transformed.x += sin(uT * 2. + seed * 30.) * .03;
         float beat = floor(uT * 7. + seed * 9.);
         vFlash = step(.9975, fract(sin(beat * 91.7 + seed * 7919.) * 43758.5)) * (1. - fract(uT * 7. + seed * 9.));`,
      );
      sh.fragmentShader = "uniform float uDim, uFlash; varying float vFlash;\n" + sh.fragmentShader.replace(
        "#include <opaque_fragment>", "outgoingLight = outgoingLight * uDim + vec3(6.) * vFlash * uFlash;\n#include <opaque_fragment>");
    };
    return m;
  };
  const bodies = new THREE.InstancedMesh(bodyGeo, crowdMat(), spots.length);
  const heads = new THREE.InstancedMesh(headGeo, crowdMat(), spots.length);
  const shirts = ["#F6B319", "#D92B5E", "#FFFFFF", "#1E1C52", "#2C9C8C", "#E8643C", "#5B8DEF", "#F3E3C3", "#F7C325", "#C43A3A"];
  const skins = ["#F0C9A4", "#D9A173", "#B97B4E", "#8A5635", "#5F3A24"];
  const o = new THREE.Object3D(), col = new THREE.Color();
  spots.forEach((s, i) => {
    o.position.set(s.x, s.y, s.z);
    o.rotation.y = s.rot;
    o.scale.setScalar(0.92 + rng() * 0.16);
    o.updateMatrix();
    bodies.setMatrixAt(i, o.matrix);
    heads.setMatrixAt(i, o.matrix);
    bodies.setColorAt(i, col.set(shirts[Math.floor(rng() * shirts.length)]));
    heads.setColorAt(i, col.set(rng() < 0.45 ? ["#201A1A", "#33251E", "#F4F1EA", "#3A3F8F"][Math.floor(rng() * 4)] : skins[Math.floor(rng() * skins.length)]));
  });
  bodies.frustumCulled = heads.frustumCulled = false;
  group.add(bodies, heads);
  const plainShirts = bodies.instanceColor!.array.slice();
  const fanSpots = spots.map((p, i) => ({ i, d: Math.hypot(p.x - 92, (p.z - 24) * 0.7) })).filter((p) => p.d < 15);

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
    o.position.set(pick.x, pick.y + 2.05, pick.z);
    o.rotation.set(0, pick.rot, 0);
    o.scale.setScalar(0.85 + rng() * 0.5);
    o.updateMatrix();
    flagMesh.setMatrixAt(i, o.matrix);
  }
  group.add(flagMesh);
  const setNations = (codes: string[]) => {
    const shirt = bodies.instanceColor!;
    (shirt.array as Float32Array).set(plainShirts as Float32Array);
    const kit = nation(codes[0]).kit;
    fanSpots.forEach(({ i }) => { col.set(kit[i % 5 === 0 ? 1 : 0]); shirt.setXYZ(i, col.r, col.g, col.b); });
    shirt.needsUpdate = true;
    for (let i = 0; i < FLAGS; i++) {
      const code = i % 4 === 0 ? codes[0] : codes[(i * 7) % codes.length];
      cells.setX(i, NATIONS.findIndex((n) => n.code === code));
    }
    cells.needsUpdate = true;
  };
  setNations(["MAS", ...NATIONS.map((n) => n.code)]);

  /* Roof: a ring of wau (kite) peaks */
  const PEAKS = 44;
  const fold = (d: number) => Math.abs(((d * PEAKS) % 1) - 0.5) * 2;
  const roofTex = canvasTexture(512, 64, (c) => {
    [COLORS.white, COLORS.turmeric, COLORS.white, COLORS.hibiscus].forEach((k, i) => {
      c.fillStyle = k;
      c.fillRect(i * 128, 0, 128, 64);
    });
  }).texture;
  roofTex.wrapS = THREE.RepeatWrapping;
  const rs: [number, number] = [44, 88];
  const roofMat = new THREE.MeshLambertMaterial({ map: roofTex, side: THREE.DoubleSide, emissive: "#ffffff", emissiveMap: roofTex, emissiveIntensity: 0.28 });
  add(band(27, (d) => 16.5 + (1 - fold(d)) * 1.2, 42, (d) => 17.5 + (1 - fold(d)) * 5.5, PEAKS / 4, rs), roofMat, group, false);
  const posts: THREE.BufferGeometry[] = [];
  L.ringPoints(topOff + 1, 11, 11).forEach((p) => posts.push(new THREE.CylinderGeometry(0.28, 0.35, 19, 8).translate(p.x, 9.5, p.z)));
  add(mergeGeometries(posts)!, dims("stands", flat("#F3F4F9")), group, false);

  /* Floodlights under the front edge of the roof */
  const lampMat = new THREE.MeshBasicMaterial({ color: "#8A90A8", fog: false });
  const lampGeos: THREE.BufferGeometry[] = [], glow: number[] = [];
  L.ringPoints(27.5, 9, 13).forEach((p, i, all) => {
    const q = all[(i + 1) % all.length], yaw = Math.atan2(-(q.z - p.z), q.x - p.x);
    lampGeos.push(new THREE.BoxGeometry(4.2, 0.55, 0.3).rotateX(0.5).rotateY(yaw).translate(p.x, 15.6, p.z));
    glow.push(p.x, 15.5, p.z);
  });
  add(mergeGeometries(lampGeos)!, lampMat, group, false);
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
  const cityMat = dims("outside", new THREE.MeshLambertMaterial());
  cityMat.onBeforeCompile = (sh) => {
    sh.uniforms.uWin = windows;
    sh.vertexShader = "varying vec3 vB, vBN; varying float vS;\n" + sh.vertexShader.replace("#include <begin_vertex>", `#include <begin_vertex>
      vB = position * vec3(length(instanceMatrix[0]), length(instanceMatrix[1]), length(instanceMatrix[2])); vBN = normal; vS = instanceMatrix[3].x;`);
    sh.fragmentShader = "varying vec3 vB, vBN; varying float vS; uniform float uWin;\n" + sh.fragmentShader.replace("#include <opaque_fragment>", `
      vec2 w = vec2(abs(vBN.x) > .5 ? vB.z : vB.x, vB.y) / vec2(3.2, 4.2);
      vec2 cell = floor(w), f = fract(w);
      float on = step(.55, fract(sin(dot(cell, vec2(41.3, 289.1)) + floor(vS)) * 4375.5)) * step(.2, f.x) * step(f.x, .8) * step(.25, f.y) * step(f.y, .75) * step(abs(vBN.y), .5);
      outgoingLight += on * uWin * vec3(1., .78, .45) * .75;
      #include <opaque_fragment>`);
  };
  const city = new THREE.InstancedMesh(box, cityMat, 190);
  for (let i = 0; i < 190; i++) {
    const a = rng() * Math.PI * 2, r = 330 + rng() * 240;
    const tall = Math.pow(rng(), 3);
    o.position.set(L.CX + Math.cos(a) * r, -1, L.CZ + Math.sin(a) * r);
    o.rotation.set(0, rng() * 3, 0);
    o.scale.set(16 + rng() * 18, 24 + tall * 135, 16 + rng() * 18);
    o.updateMatrix();
    city.setMatrixAt(i, o.matrix);
    city.setColorAt(i, col.set(["#A9BDD3", "#BCCBDD", "#93ABC6", "#D3DCE8"][Math.floor(rng() * 4)]));
  }
  city.frustumCulled = false;
  group.add(city);
  const hills = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 24, 12), dims("outside", new THREE.MeshLambertMaterial({ color: "#5E9A85" })), 26);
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
  board.position.set(L.CX + L.HALF_STRAIGHT + L.INNER_R + 24, 16.5, L.CZ);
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
  const sand = canvasTexture(256, 128, (c) => {
    c.fillStyle = "#EBD3A0";
    c.fillRect(0, 0, 256, 128);
    for (let i = 0; i < 4000; i++) {
      c.fillStyle = rng() > 0.5 ? "rgba(255,245,215,.35)" : "rgba(150,110,50,.18)";
      c.fillRect(rng() * 256, rng() * 128, 2, 1.5);
    }
  }).texture;
  add(rect(J.pitStart, J.pitEnd, J.z - 1.6, J.z + 1.6, 0.015), flat("#fff", { map: sand, roughness: 1 }), jump);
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
    for (const [m, base] of dim.stands) m.color.copy(base).multiplyScalar(p.stands);
    for (const [m, base] of dim.outside) m.color.copy(base).multiplyScalar(p.outside);
    crowdDim.value = p.stands;
    crowdFlash.value = 0.25 + p.lamps * 0.75;
    lampMat.color.set("#8A90A8").lerp(new THREE.Color(3, 3.1, 3.3), p.lamps);
    glowMat.opacity = p.lamps;
    boardMat.emissiveIntensity = p.boards;
    roofMat.emissiveIntensity = p.roof;
    windows.value = p.windows;
    // Wet rubber is darker and shinier
    trackMat.roughness = rain ? 0.32 : 0.82;
    trackTint.setScalar(rain ? 0.72 : 1);
  };

  let up = 0.1;
  return {
    setLook, setNations,
    group, jump, javelin: jav, archery: arch, podium, blocks, setBoard,
    update(time, excitement, wind) {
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
}
