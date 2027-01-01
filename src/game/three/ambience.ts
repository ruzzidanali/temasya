import * as THREE from "three";

export type TimeOfDay = "day" | "sunset" | "night";
export interface Conditions { time: TimeOfDay; rain: boolean }

export interface Preset {
  skyTop: string; skyLow: string; cloud: string; cloudShade: string; stars: number;
  sun: string; sunPower: number; sunFrom: [number, number, number]; fill: number;
  hemiSky: string; hemiGround: string; hemi: number;
  fog: string; fogNear: number; exposure: number;
  /** Strength of reflected light from the surroundings. */
  env: number;
  /** Brightness of the crowd and stands, and of the city and hills outside. */
  stands: number; outside: number;
  lamps: number; boards: number; roof: number; windows: number;
}

export const PRESETS: Record<TimeOfDay | "indoor", Preset> = {
  day: {
    skyTop: "#5AAAE0", skyLow: "#D4EEF8", cloud: "#FFFFFF", cloudShade: "#E6EFF8", stars: 0,
    sun: "#FFF3DC", sunPower: 3.1, sunFrom: [-22, 48, 26], fill: 0.7, hemiSky: "#DCEFFF", hemiGround: "#8A8F6E", hemi: 0.75,
    fog: "#C3DFEC", fogNear: 160, exposure: 0.95, env: 0.62, stands: 1.3, outside: 1, lamps: 0, boards: 0.25, roof: 0.28, windows: 0,
  },
  sunset: {
    skyTop: "#4E62B4", skyLow: "#FFBE8A", cloud: "#FFD9C2", cloudShade: "#C98AA6", stars: 0,
    sun: "#FFCD9C", sunPower: 3.3, sunFrom: [-40, 24, 20], fill: 0.35, hemiSky: "#E4C8E6", hemiGround: "#8C6E62", hemi: 0.7,
    fog: "#EDB796", fogNear: 140, exposure: 1.0, env: 0.7, stands: 1, outside: 0.75, lamps: 0.45, boards: 0.45, roof: 0.3, windows: 0.5,
  },
  night: {
    skyTop: "#0B1030", skyLow: "#3A3F73", cloud: "#343A66", cloudShade: "#1A1F44", stars: 1,
    sun: "#FFF9EE", sunPower: 3.3, sunFrom: [-18, 42, 30], fill: 1.0, hemiSky: "#A3AED4", hemiGround: "#4A6B4A", hemi: 0.5,
    fog: "#232A55", fogNear: 150, exposure: 1.05, env: 0.55, stands: 0.6, outside: 0.16, lamps: 1, boards: 0.85, roof: 0.14, windows: 1,
  },
  indoor: {
    skyTop: "#14163A", skyLow: "#14163A", cloud: "#14163A", cloudShade: "#14163A", stars: 0,
    sun: "#FFF1DE", sunPower: 1.25, sunFrom: [3, 30, 12], fill: 0.7, hemiSky: "#FFF6EA", hemiGround: "#DCC9C4", hemi: 0.35,
    fog: "#14163A", fogNear: 400, exposure: 0.95, env: 0.42, stands: 1, outside: 1, lamps: 0, boards: 0.3, roof: 0.3, windows: 0,
  },
};

/** Falling streaks in a box that follows the camera. */
export class Rain {
  mesh: THREE.LineSegments;
  private time = { value: 0 };
  private centre = { value: new THREE.Vector3() };

  constructor(drops: number) {
    const pos: number[] = [], end: number[] = [];
    for (let i = 0; i < drops; i++) {
      const p = [Math.random(), Math.random(), Math.random()];
      pos.push(...p, ...p);
      end.push(0, 1);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("tip", new THREE.Float32BufferAttribute(end, 1));
    this.mesh = new THREE.LineSegments(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, fog: false, uniforms: { uT: this.time, uC: this.centre },
      vertexShader: `attribute float tip; uniform float uT; uniform vec3 uC; varying float a;
        void main(){ vec3 box = vec3(26., 14., 26.);
          vec3 p = position * box; p.y -= uT * (13. + position.x * 4.); p.x += uT * 1.2;
          p = mod(p - uC, box) - box * .5 + uC;
          p.y += tip * .42; p.x -= tip * .035; a = .12 + tip * .3;
          gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.); }`,
      fragmentShader: "varying float a; void main(){ gl_FragColor = vec4(.85, .91, 1., a); }",
    }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 5;
    this.mesh.visible = false;
  }

  update(time: number, camera: THREE.Vector3) {
    this.time.value = time % 1000;
    this.centre.value.copy(camera);
  }
}
