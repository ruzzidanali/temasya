import * as THREE from "three";
import { PRESETS, Rain, type Conditions } from "./ambience";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { Finish } from "./finish";
import { buildStadium, type Stadium } from "./stadium";

/** Renderer, lights and a camera that eases after a target. */
export class Stage {
  renderer: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(45, 1, 0.3, 2000);
  stadium: Stadium;
  time = 0;
  excitement = 0.1;
  wind = 0;
  camPos = new THREE.Vector3(20, 12, 40);
  camLook = new THREE.Vector3(50, 2, 0);
  fov = 45;
  /** Easing speeds. Infinity locks the camera to its target. */
  ease = 4;
  private look = new THREE.Vector3(50, 2, 0);
  private curFov = 45;
  private sun = new THREE.DirectionalLight("#FFF3DC", 3.1);
  private fill = new THREE.DirectionalLight("#DCE8FF", 0);
  private hemi = new THREE.HemisphereLight("#DCEFFF", "#7FA36A", 1.5);
  private rain: Rain;
  private raining = false;
  private finish: Finish | null = null;
  /** Steps taken down in quality because the device was struggling. */
  private eased = 0;
  private slow = 0;
  private watched = 0;
  private pmrem: THREE.PMREMGenerator;
  private envs = new Map<string, THREE.WebGLRenderTarget>();
  private indoors = false;
  private sunFrom = new THREE.Vector3(-22, 48, 26);
  private bursts: Burst[] = [];
  private observer: ResizeObserver;

  constructor(private canvas: HTMLCanvasElement) {
    const small = Math.min(window.innerWidth, window.innerHeight) < 600;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, small ? 1.75 : 2));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.scene.fog = new THREE.Fog("#C3DFEC", 160, 950);
    this.fill.position.set(40, 45, -60);
    this.scene.add(this.hemi, this.fill);
    this.rain = new Rain(small ? 700 : 1800);
    this.scene.add(this.rain.mesh);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.setScalar(small ? 1024 : 2048);
    Object.assign(this.sun.shadow.camera, { left: -16, right: 16, top: 16, bottom: -16, near: 1, far: 120 });
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.02;
    this.scene.add(this.sun, this.sun.target);
    this.stadium = buildStadium(small ? "low" : "high");
    this.scene.add(this.stadium.group);
    this.pmrem = new THREE.PMREMGenerator(this.renderer);
    if (!small) this.finish = new Finish(this.renderer, this.scene, this.camera);
    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(canvas.parentElement!);
    this.resize();
  }

  resize() {
    const box = this.canvas.parentElement!;
    const w = Math.max(1, box.clientWidth), h = Math.max(1, box.clientHeight);
    this.renderer.setSize(w, h, false);
    this.finish?.setSize(w, h, this.renderer.getPixelRatio());
    this.camera.aspect = w / h;
    this.applyFov();
  }

  /** Widen the lens on narrow screens so portrait phones see the same action. */
  private applyFov() {
    const want = 1.15, a = this.camera.aspect;
    const half = Math.tan(THREE.MathUtils.degToRad(this.curFov / 2)) * Math.max(1, want / a);
    this.camera.fov = Math.min(88, THREE.MathUtils.radToDeg(Math.atan(half)) * 2);
    this.camera.updateProjectionMatrix();
  }

  /** Metres covered by one screen pixel at `distance` ahead. */
  metresPerPixel(distance: number) {
    const tall = 2 * distance * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2));
    return tall / this.canvas.clientHeight;
  }

  cut() {
    this.camera.position.copy(this.camPos);
    this.look.copy(this.camLook);
    this.curFov = this.fov;
    this.applyFov();
    this.camera.lookAt(this.look);
  }

  shadowAt(x: number, z: number) {
    this.sun.target.position.set(x, 0, z);
    this.sun.position.set(x, 0, z).add(this.sunFrom);
  }

  /** Change the light and weather. `null` is the indoor light of the locker room and tunnel. */
  setConditions(c: Conditions | null) {
    const p = PRESETS[c?.time ?? "indoor"], wet = !!c?.rain;
    this.indoors = !c;
    this.raining = wet;
    this.rain.mesh.visible = wet;
    this.stadium.group.visible = !this.indoors;
    this.sun.color.set(p.sun);
    this.sun.intensity = p.sunPower * (wet && c?.time !== "night" ? 0.5 : 1);
    this.sunFrom.set(...p.sunFrom);
    this.fill.intensity = p.fill;
    this.hemi.color.set(p.hemiSky);
    this.hemi.groundColor.set(p.hemiGround);
    this.hemi.intensity = p.hemi * (wet ? 1.1 : 1);
    const fog = this.scene.fog as THREE.Fog;
    fog.color.set(p.fog);
    if (wet) fog.color.multiplyScalar(0.72);
    fog.near = wet ? p.fogNear * 0.45 : p.fogNear;
    fog.far = wet ? 620 : 950;
    this.renderer.toneMappingExposure = p.exposure;
    this.stadium.setLook(p, wet);
    this.scene.environment = this.surroundings(c);
    this.scene.environmentIntensity = p.env * (wet ? 1.1 : 1);
    this.finish?.setBloom(p.lamps > 0.6 ? 0.34 : 0.14);
  }

  /** Light arriving from every direction, captured from the sky and stands. Cached for each look. */
  private surroundings(c: Conditions | null) {
    const key = c ? `${c.time}${c.rain}` : "indoor";
    let rt = this.envs.get(key);
    if (!rt) {
      if (!c) rt = this.pmrem.fromScene(new RoomEnvironment(), 0.04);
      else {
        const world = new THREE.Scene(), p = PRESETS[c.time];
        const sky = new THREE.Mesh(this.stadium.sky.geometry, this.stadium.sky.material);
        const tint = (k: string, by: number) => new THREE.MeshBasicMaterial({ color: new THREE.Color(k).multiplyScalar(by), side: THREE.DoubleSide, toneMapped: false });
        const lit = c.time === "night" ? 0.5 : 0.75;
        const ground = new THREE.Mesh(new THREE.CircleGeometry(80, 32).rotateX(-Math.PI / 2).translate(0, -2, 0), tint("#5a6b38", lit));
        const ring = new THREE.Mesh(new THREE.CylinderGeometry(80, 62, 26, 40, 1, true).translate(0, 11, 0), tint("#77737a", p.stands * 0.55));
        world.add(sky, ground, ring);
        if (p.lamps > 0) {
          const lamps = new THREE.Mesh(new THREE.CylinderGeometry(78, 78, 2.4, 40, 1, true).translate(0, 27, 0), tint("#f2f5ff", p.lamps * 16));
          world.add(lamps);
        }
        rt = this.pmrem.fromScene(world, 0, 0.1, 1000);
        [ground, ring].forEach((m) => { m.geometry.dispose(); m.material.dispose(); });
      }
      this.envs.set(key, rt);
    }
    return rt.texture;
  }

  /** Call once a frame with the real time it took. Trades detail for speed if the game runs below about 40 a second. */
  watch(seconds: number) {
    if (seconds > 0.5) return; // The tab was in the background
    this.watched++;
    if (seconds > 1 / 40) this.slow++;
    if (this.watched < 100) return;
    const struggling = this.slow > 65;
    this.watched = this.slow = 0;
    if (!struggling || this.eased >= 4) return;
    this.eased++;
    const ratio = this.renderer.getPixelRatio();
    if (this.eased === 1) this.renderer.setPixelRatio(Math.min(ratio, 1.25));
    else if (this.eased === 2) { this.finish?.dispose(); this.finish = null; this.stadium.grass.visible = false; }
    else if (this.eased === 3) this.renderer.setPixelRatio(Math.min(ratio, 1));
    else this.renderer.setPixelRatio(0.75);
    this.resize();
  }

  get isRaining() { return this.raining; }

  burst(at: THREE.Vector3, colors: string[], n: number, kind: "sand" | "confetti") {
    const b = new Burst(at, colors, n, kind);
    this.bursts.push(b);
    this.scene.add(b.mesh);
  }

  clearBursts() {
    this.bursts.forEach((b) => b.dispose());
    this.bursts = [];
  }

  update(dt: number) {
    this.time += dt;
    const k = this.ease === Infinity ? 1 : 1 - Math.exp(-dt * this.ease);
    this.camera.position.lerp(this.camPos, k);
    this.look.lerp(this.camLook, k);
    if (Math.abs(this.curFov - this.fov) > 0.01) {
      this.curFov += (this.fov - this.curFov) * k;
      this.applyFov();
    }
    this.camera.lookAt(this.look);
    // The slight drift of a camera on someone's shoulder
    const s = this.time, hand = 0.0011;
    this.camera.rotateX((Math.sin(s * 1.7) + Math.sin(s * 3.1 + 1) * 0.5) * hand);
    this.camera.rotateY((Math.sin(s * 1.3 + 2) + Math.sin(s * 2.7) * 0.5) * hand);
    if (!this.indoors) this.stadium.update(this.time, this.excitement, this.wind, this.camera);
    if (this.raining) this.rain.update(this.time, this.camera.position);
    this.bursts = this.bursts.filter((b) => b.update(dt) || (b.dispose(), false));
  }

  render() {
    if (this.finish) this.finish.render(this.time);
    else this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    this.observer.disconnect();
    this.clearBursts();
    this.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      m.geometry?.dispose();
      const mats = Array.isArray(m.material) ? m.material : m.material ? [m.material] : [];
      for (const x of mats) { (x as THREE.MeshStandardMaterial).map?.dispose(); x.dispose(); }
    });
    this.envs.forEach((e) => e.dispose());
    this.pmrem.dispose();
    this.finish?.dispose();
    this.renderer.dispose();
  }
}

class Burst {
  mesh: THREE.InstancedMesh;
  private p: { pos: THREE.Vector3; vel: THREE.Vector3; rot: THREE.Vector3 }[];
  private age = 0;
  private o = new THREE.Object3D();
  constructor(at: THREE.Vector3, colors: string[], n: number, private kind: "sand" | "confetti") {
    // Sand is fine, so it takes many grains to read as a spray
    if (kind === "sand") n *= 9;
    const geo = kind === "sand" ? new THREE.TetrahedronGeometry(0.0105) : new THREE.PlaneGeometry(0.09, 0.05);
    this.mesh = new THREE.InstancedMesh(geo, new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }), n);
    this.mesh.frustumCulled = false;
    const c = new THREE.Color(), r = () => Math.random() - 0.5;
    this.p = Array.from({ length: n }, (_, i) => {
      this.mesh.setColorAt(i, c.set(colors[i % colors.length]));
      return kind === "sand"
        ? this.grain(at)
        : { pos: at.clone().add(new THREE.Vector3(r() * 9, Math.random() * 5, r() * 5)), vel: new THREE.Vector3(r(), -0.6 - Math.random(), r()), rot: new THREE.Vector3(r() * 9, r() * 9, r() * 9) };
    });
    this.update(0);
  }
  /** A low sheet thrown forward, with a few grains flung high. */
  private grain(at: THREE.Vector3) {
    const side = (Math.random() - 0.5) * 2, high = Math.random() ** 3, push = Math.random();
    return {
      pos: at.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.35, 0, side * 0.24)),
      vel: new THREE.Vector3(0.3 + push * 3.4 * (1 - Math.abs(side) * 0.5), 0.5 + push * 1.5 + high * 2.6, side * (0.6 + push * 1.7) + (Math.random() - 0.5) * 0.5), rot: new THREE.Vector3(),
    };
  }
  update(dt: number) {
    this.age += dt;
    const g = this.kind === "sand" ? 9.8 : 0.1;
    this.p.forEach((q, i) => {
      q.vel.y -= g * dt;
      if (this.kind === "sand") q.vel.multiplyScalar(1 - 0.9 * dt);
      q.pos.addScaledVector(q.vel, dt);
      if (q.pos.y < 0.03) { q.pos.y = 0.03; q.vel.set(0, 0, 0); q.rot.set(0, 0, 0); }
      this.o.position.copy(q.pos);
      this.o.rotation.set(q.rot.x * this.age, q.rot.y * this.age, q.rot.z * this.age);
      this.o.updateMatrix();
      this.mesh.setMatrixAt(i, this.o.matrix);
    });
    this.mesh.instanceMatrix.needsUpdate = true;
    return this.age < (this.kind === "sand" ? 2.5 : 9);
  }
  dispose() {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
    this.mesh.dispose();
  }
}
