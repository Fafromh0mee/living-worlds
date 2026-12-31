import * as THREE from 'three';
import { ENVIRONMENT_MANIFEST, validateEnvironmentManifest } from './manifest.ts';

export type EnvironmentQuality = 'low' | 'medium' | 'high';
export interface EnvironmentOptions {
  readonly enabled?: boolean;
  readonly vegetation?: boolean;
  readonly particles?: boolean;
  readonly shadows?: boolean;
  readonly wind?: boolean;
  readonly quality?: EnvironmentQuality;
  readonly manualTimeMinutes?: number | null;
}
export interface EnvironmentSnapshot {
  readonly timeMinutes: number;
  readonly state: 'morning' | 'daytime' | 'sunset' | 'night';
  readonly shadowOpacity: number;
}

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));
const smooth = (value: number) => value * value * (3 - 2 * value);
const color = (hex: number) => new THREE.Color(hex);
const COLORS = {
  morning: { sky: color(0x8eb8c6), fog: color(0x6d9b9b), ambient: color(0xffe1b5), key: color(0xffc477), intensity: 1.6 },
  daytime: { sky: color(0x72b9d5), fog: color(0x7aa7a1), ambient: color(0xd9f4e5), key: color(0xfff0cf), intensity: 2.7 },
  sunset: { sky: color(0xd47b70), fog: color(0x8d5d62), ambient: color(0xffb08a), key: color(0xff795b), intensity: 1.5 },
  night: { sky: color(0x101c3d), fog: color(0x18284a), ambient: color(0x6683bb), key: color(0x89aaff), intensity: .45 },
};
const BANGKOK_FORMATTER = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Bangkok', hour: '2-digit', minute: '2-digit', hour12: false });
const DAY_TRANSITIONS: ReadonlyArray<readonly [number, EnvironmentSnapshot['state']]> = [[0, 'night'], [300, 'morning'], [480, 'daytime'], [1020, 'sunset'], [1200, 'night'], [1440, 'night']];
const schedule = (minutes: number): EnvironmentSnapshot['state'] => minutes < 5 * 60 ? 'night' : minutes < 8 * 60 ? 'morning' : minutes < 17 * 60 ? 'daytime' : minutes < 20 * 60 ? 'sunset' : 'night';
const transition = (minutes: number) => {
  for (let index = 0; index < DAY_TRANSITIONS.length - 1; index++) if (minutes < DAY_TRANSITIONS[index + 1][0]) return { state: DAY_TRANSITIONS[index][1], next: DAY_TRANSITIONS[index + 1][1], amount: (minutes - DAY_TRANSITIONS[index][0]) / (DAY_TRANSITIONS[index + 1][0] - DAY_TRANSITIONS[index][0]) };
  return { state: 'night' as const, next: 'night' as const, amount: 0 };
};
const hourMinutesBangkok = (wallClockMs: number) => {
  const parts = BANGKOK_FORMATTER.formatToParts(new Date(wallClockMs));
  return Number(parts.find((part) => part.type === 'hour')?.value ?? 0) * 60 + Number(parts.find((part) => part.type === 'minute')?.value ?? 0);
};

function proceduralSky(): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.MeshBasicMaterial({ color: COLORS.daytime.sky, depthWrite: false }));
  mesh.position.set(0, 0, -5); mesh.scale.set(100, 100, 1); mesh.name = 'procedural-sky';
  return mesh;
}

function grassMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({ transparent: true, side: THREE.DoubleSide, uniforms: { uTime: { value: 0 }, uWind: { value: 1 }, uAvatarCount: { value: 0 }, uAvatarPositions: { value: Array.from({ length: 8 }, () => new THREE.Vector2()) } }, vertexShader: `uniform float uTime; uniform float uWind; uniform int uAvatarCount; uniform vec2 uAvatarPositions[8]; varying float vShade; void main(){ vec3 p=position; float bend=sin(uTime*1.4+instanceMatrix[3].x*0.7)*0.08*uWind; for(int i=0;i<8;i++){ if(i<uAvatarCount){ float d=distance(instanceMatrix[3].xz,uAvatarPositions[i]); bend+=smoothstep(1.5,0.0,d)*0.18; }} p.x+=bend*position.y; vShade=clamp(position.y,0.0,1.0); gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(p,1.0); }`, fragmentShader: `varying float vShade; void main(){ gl_FragColor=vec4(mix(vec3(0.08,0.26,0.13),vec3(0.34,0.62,0.25),vShade),1.0); }` });
}

export class LivingEnvironment {
  readonly group = new THREE.Group();
  private readonly sky: THREE.Mesh;
  private readonly grass: THREE.InstancedMesh;
  private readonly grassMaterial: THREE.ShaderMaterial;
  private readonly particles: THREE.Points;
  private readonly clouds: THREE.Group;
  private readonly foreground: THREE.Mesh;
  private readonly cloudGeometry: THREE.SphereGeometry;
  private readonly cloudMaterial: THREE.MeshBasicMaterial;
  private readonly ambient: THREE.HemisphereLight;
  private readonly key: THREE.DirectionalLight;
  private readonly fog: THREE.Fog;
  private readonly options: { enabled: boolean; vegetation: boolean; particles: boolean; shadows: boolean; wind: boolean; quality: EnvironmentQuality };
  private readonly shadowOpacity = { value: 1 };
  private disposed = false;
  private enabledOverride: boolean | null = null;
  private lastClockSecond = -1;
  private cachedClockMinutes = 0;

  constructor(scene: THREE.Scene, ambient: THREE.HemisphereLight, key: THREE.DirectionalLight, options: EnvironmentOptions = {}) {
    const errors = validateEnvironmentManifest(ENVIRONMENT_MANIFEST); if (errors.length) throw new Error(errors.join('; '));
    this.options = { enabled: options.enabled !== false, vegetation: options.vegetation !== false, particles: options.particles !== false, shadows: options.shadows !== false, wind: options.wind !== false, quality: options.quality ?? 'medium' };
    this.ambient = ambient; this.key = key; this.fog = scene.fog instanceof THREE.Fog ? scene.fog : new THREE.Fog(0x10262a, 16, 32); scene.fog = this.fog;
    this.sky = proceduralSky(); this.group.add(this.sky);
    this.clouds = new THREE.Group(); this.clouds.name = 'procedural-clouds'; this.cloudGeometry = new THREE.SphereGeometry(.55, 8, 6); this.cloudMaterial = new THREE.MeshBasicMaterial({ color: 0xe8f4ed, transparent: true, opacity: .18, depthWrite: false });
    for (let i = 0; i < 3; i++) { const cloud = new THREE.Mesh(this.cloudGeometry, this.cloudMaterial); cloud.position.set(-4 + i * 3.8, 2.5 + (i % 2) * .7, -1.5); cloud.scale.set(1.8, .45, .5); this.clouds.add(cloud); } this.group.add(this.clouds);
    const density = this.options.quality === 'low' ? 180 : this.options.quality === 'high' ? 700 : 400;
    this.grassMaterial = grassMaterial();
    this.grass = new THREE.InstancedMesh(new THREE.PlaneGeometry(.12, .65), this.grassMaterial, density);
    const transform = new THREE.Object3D();
    for (let i = 0; i < density; i++) { transform.position.set((i % 40) * .5 - 10, -4.75, Math.floor(i / 40) * .12 - .4); transform.rotation.y = (i % 7) * .3; transform.updateMatrix(); this.grass.setMatrixAt(i, transform.matrix); }
    this.grass.instanceMatrix.needsUpdate = true; this.grass.name = 'instanced-grass'; this.group.add(this.grass);
    const particleCount = this.options.quality === 'low' ? 16 : this.options.quality === 'high' ? 60 : 32;
    const positions = new Float32Array(particleCount * 3); for (let i = 0; i < particleCount; i++) { positions[i * 3] = (i * 1.73) % 10 - 5; positions[i * 3 + 1] = (i * .83) % 7 - 2; positions[i * 3 + 2] = .5 + (i % 4) * .1; }
    const particleGeometry = new THREE.BufferGeometry(); particleGeometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    this.particles = new THREE.Points(particleGeometry, new THREE.PointsMaterial({ color: 0xffe8a4, size: .055, transparent: true, opacity: .75 })); this.particles.name = 'fireflies-and-leaves'; this.group.add(this.particles);
    this.foreground = new THREE.Mesh(new THREE.PlaneGeometry(20, 1.2), new THREE.MeshBasicMaterial({ color: 0x153c32, transparent: true, opacity: .38, depthWrite: false })); this.foreground.position.set(0, -4.45, .45); this.foreground.name = 'foreground-occlusion'; this.group.add(this.foreground);
    scene.add(this.group);
  }

  update(wallClockMs: number, nowMs: number, avatarPositions: readonly THREE.Vector2[], manualTimeMinutes: number | null = null): EnvironmentSnapshot {
    const clockSecond = Math.floor(wallClockMs / 1000); if (manualTimeMinutes === null && clockSecond !== this.lastClockSecond) { this.lastClockSecond = clockSecond; this.cachedClockMinutes = hourMinutesBangkok(wallClockMs); }
    const minutes = manualTimeMinutes === null ? this.cachedClockMinutes : ((manualTimeMinutes % 1440) + 1440) % 1440;
    const state = schedule(minutes); const current = transition(minutes); const next = current.next; const blend = smooth(clamp(current.amount, 0, 1));
    const a = COLORS[state]; const b = COLORS[next]; if (this.sky.material instanceof THREE.MeshBasicMaterial) this.sky.material.color.copy(a.sky).lerp(b.sky, blend); this.fog.color.copy(a.fog).lerp(b.fog, blend); this.ambient.color.copy(a.ambient).lerp(b.ambient, blend); this.key.color.copy(a.key).lerp(b.key, blend); this.key.intensity = a.intensity + (b.intensity - a.intensity) * blend;
    this.grassMaterial.uniforms.uTime.value = nowMs / 1000; this.grassMaterial.uniforms.uWind.value = this.options.wind ? 1 : 0; this.grassMaterial.uniforms.uAvatarCount.value = Math.min(8, avatarPositions.length);
    const uniformPositions = this.grassMaterial.uniforms.uAvatarPositions.value as THREE.Vector2[]; for (let i = 0; i < 8; i++) uniformPositions[i].copy(avatarPositions[i] ?? uniformPositions[i].set(999, 999));
    this.particles.visible = this.options.particles && (state === 'night' || state === 'sunset'); this.particles.rotation.y = nowMs * .00003;
    this.clouds.position.x = Math.sin(nowMs * .000015) * .8;
    this.group.visible = this.enabledOverride ?? this.options.enabled; this.grass.visible = this.options.vegetation;
    this.shadowOpacity.value = .28 + (this.key.intensity / 2.7) * .32;
    return { timeMinutes: minutes, state, shadowOpacity: this.shadowOpacity.value };
  }

  getShadowOpacity() { return this.shadowOpacity.value; }
  setEnabled(enabled: boolean) { this.enabledOverride = enabled; this.group.visible = enabled; }
  setOptions(options: Pick<EnvironmentOptions, 'enabled' | 'vegetation' | 'particles' | 'wind' | 'quality'>) {
    if (options.enabled !== undefined) this.options.enabled = options.enabled;
    if (options.vegetation !== undefined) this.options.vegetation = options.vegetation;
    if (options.particles !== undefined) this.options.particles = options.particles;
    if (options.wind !== undefined) this.options.wind = options.wind;
    if (options.quality !== undefined) this.options.quality = options.quality;
  }
  dispose() { if (this.disposed) return; this.disposed = true; this.grass.geometry.dispose(); this.grassMaterial.dispose(); this.particles.geometry.dispose(); (this.particles.material as THREE.Material).dispose(); this.sky.geometry.dispose(); (this.sky.material as THREE.Material).dispose(); this.cloudGeometry.dispose(); this.cloudMaterial.dispose(); this.foreground.geometry.dispose(); (this.foreground.material as THREE.Material).dispose(); }
}

export { ENVIRONMENT_MANIFEST, validateEnvironmentManifest } from './manifest.ts';
