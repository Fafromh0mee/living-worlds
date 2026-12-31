import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as cloneSkeleton } from 'three/addons/utils/SkeletonUtils.js';
import type { CompanionState, RendererFactory, RendererOptions, SceneRenderer, SceneSnapshot, TrackId, TrackedPerson, ViewportSize } from '../../shared/contracts.ts';
import { RenderMetrics } from './metrics.ts';
import { CHARACTER_MANIFEST, characterForTrack, MIXED_CHARACTER_ID, validateCharacterManifest, type CharacterManifestEntry } from './character-manifest.ts';
import { LivingEnvironment } from '../environment/index.ts';
import { decideLocomotion, VISITOR_FACING_YAW } from './locomotion.ts';

interface Avatar {
  readonly id: TrackId;
  readonly character: CharacterManifestEntry;
  readonly root: THREE.Group;
  readonly mixer: THREE.AnimationMixer | null;
  readonly actions: Map<string, THREE.AnimationAction>;
  readonly contactShadow: THREE.Mesh;
  targetPosition: THREE.Vector3;
  targetScale: number;
  targetRotation: number;
  velocity: THREE.Vector3;
  readonly rawGroundVelocity: THREE.Vector2;
  readonly smoothedGroundVelocity: THREE.Vector2;
  locomotionState: 'idle' | 'walk';
  candidateState: 'idle' | 'walk';
  candidateSinceMs: number;
  stateSinceMs: number;
  transitionCount: number;
  facingYaw: number;
  playbackSpeed: number;
  activeClipName: string | null;
  lastObservationFrameId: number;
  lastObservationAtMs: number;
  lastObservationX: number;
  life: number;
  removal: number | null;
  lastSeenMs: number;
  activeAction: THREE.AnimationAction | null;
}

interface CharacterTemplate { object: THREE.Object3D; clips: readonly THREE.AnimationClip[]; entry: CharacterManifestEntry }
interface NpcAvatar { readonly id: string; readonly root: THREE.Group; readonly mixer: THREE.AnimationMixer | null; readonly actions: Map<string, THREE.AnimationAction>; activeAction: THREE.AnimationAction | null; target: THREE.Vector3; scale: number; facingYaw: number }

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));
const damp = (current: number, target: number, lambda: number, delta: number) => current + (target - current) * (1 - Math.exp(-lambda * delta));

function placeholderCharacter(entry: CharacterManifestEntry = CHARACTER_MANIFEST.characters[0]): CharacterTemplate {
  const group = new THREE.Group();
  group.name = 'placeholder-character';
  const material = new THREE.MeshStandardMaterial({ color: 0x83d6a2, roughness: .82, metalness: .02 });
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(.43, 1.05, 5, 12), material);
  body.position.y = 1.15;
  body.castShadow = true;
  group.add(body);
  const head = new THREE.Mesh(new THREE.SphereGeometry(.4, 16, 12), new THREE.MeshStandardMaterial({ color: 0xffcc9a, roughness: .9 }));
  head.position.y = 2.05;
  head.castShadow = true;
  group.add(head);
  const eyeMaterial = new THREE.MeshBasicMaterial({ color: 0x172b32 });
  for (const x of [-.14, .14]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(.045, 8, 6), eyeMaterial);
    eye.position.set(x, 2.1, .37);
    group.add(eye);
  }
  return { object: group, clips: [], entry };
}

function setShadowFlags(root: THREE.Object3D) {
  root.traverse((child) => {
    if (child instanceof THREE.Mesh) { child.castShadow = true; child.receiveShadow = true; }
  });
}

function normalizeClips(clips: readonly THREE.AnimationClip[], entry: CharacterManifestEntry): readonly THREE.AnimationClip[] {
  if (entry.rootMotion !== 'strip-root-position') return clips;
  return clips.map((clip) => {
    const copy = clip.clone();
    copy.tracks = copy.tracks.filter((track) => !(track.name.toLowerCase().includes('hips.position') || track.name.toLowerCase().includes('root.position')));
    return copy;
  });
}

class CharacterRenderer implements SceneRenderer {
  private readonly canvas: HTMLCanvasElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.OrthographicCamera(-5, 5, 5, -5, .1, 100);
  private readonly avatars = new Map<TrackId, Avatar>();
  private readonly npcs = new Map<string, NpcAvatar>();
  private readonly templates: ReadonlyMap<string, CharacterTemplate>;
  private readonly ground: THREE.Mesh;
  private readonly metrics = new RenderMetrics();
  private readonly characterId: string | undefined;
  private readonly previewClip: string | undefined;
  private characterScale: number;
  private readonly onFrameRendered?: () => void;
  private readonly environment: LivingEnvironment;
  private environmentManualTimeMinutes: number | null;
  private readonly environmentPositions = Array.from({ length: 8 }, () => new THREE.Vector2());
  private readonly clock = new THREE.Clock();
  private disposed = false;
  private lastNow = 0;
  private worldWidth = 10;
  private worldHeight = 10;

  constructor(options: RendererOptions, templates: ReadonlyMap<string, CharacterTemplate>) {
    this.canvas = options.canvas;
    this.characterId = options.characterId;
    this.previewClip = options.previewClip;
    this.characterScale = clamp(options.characterScale ?? 1, .5, 2);
    this.onFrameRendered = options.onFrameRendered;
    this.environmentManualTimeMinutes = options.environment?.manualTimeMinutes ?? null;
    this.templates = templates;
    this.renderer = new THREE.WebGLRenderer({ canvas: options.canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(clamp(options.viewport.pixelRatio, .5, 1.5));
    this.renderer.shadowMap.enabled = options.shadows !== false;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.setClearColor(0x10262a, options.videoBackground ? 0 : 1);
    this.scene.fog = new THREE.Fog(0x10262a, 16, 32);
    this.camera.position.set(0, 0, 20);
    this.camera.lookAt(0, 0, 0);
    const ambient = new THREE.HemisphereLight(0xd9f4e5, 0x1e3b3a, 2.2);
    this.scene.add(ambient);
    const key = new THREE.DirectionalLight(0xfff0cf, 2.7);
    key.position.set(-4, 9, 8);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.camera.left = -10; key.shadow.camera.right = 10; key.shadow.camera.top = 10; key.shadow.camera.bottom = -10;
    this.scene.add(key);
    this.environment = new LivingEnvironment(this.scene, ambient, key, options.videoBackground ? { ...options.environment, enabled: false } : options.environment);
    this.ground = new THREE.Mesh(new THREE.PlaneGeometry(80, 10), new THREE.MeshStandardMaterial({ color: 0x234c45, roughness: 1 }));
    this.ground.position.set(0, -4.8, -.5);
    this.ground.receiveShadow = true;
    this.scene.add(this.ground);
    if (options.videoBackground) { this.ground.visible = false; key.castShadow = false; }
    this.resize(options.viewport);
  }

  private positionFor(person: TrackedPerson) {
    const x = (person.center.x - .5) * this.worldWidth;
    const y = (.5 - person.center.y) * this.worldHeight;
    return new THREE.Vector3(x, y, 0);
  }

  private createAvatar(person: TrackedPerson): Avatar {
    const root = new THREE.Group();
    root.name = `avatar-${person.id}`;
    const template = this.templates.get(this.selectCharacter(person).id) ?? this.templates.values().next().value!;
    const cloned = cloneSkeleton(template.object);
    cloned.rotation.set(template.entry.rotation.x, template.entry.rotation.y, template.entry.rotation.z);
    root.add(cloned);
    const mixer = template.clips.length ? new THREE.AnimationMixer(cloned) : null;
    const actions = new Map<string, THREE.AnimationAction>();
    if (mixer) for (const clip of template.clips) actions.set(clip.name.toLowerCase(), mixer.clipAction(clip));
    const contactShadow = new THREE.Mesh(new THREE.CircleGeometry(.52, 20), new THREE.MeshBasicMaterial({ color: 0x071417, transparent: true, opacity: .32, depthWrite: false }));
    contactShadow.scale.set(1.2, .28, 1);
    contactShadow.position.set(0, .05, -.08);
    root.add(contactShadow);
    const avatar: Avatar = { id: person.id, character: template.entry, root, mixer, actions, contactShadow, targetPosition: this.positionFor(person), targetScale: this.scaleFor(person, template.entry),
      targetRotation: 0, velocity: new THREE.Vector3(), rawGroundVelocity: new THREE.Vector2(), smoothedGroundVelocity: new THREE.Vector2(), locomotionState: 'idle', candidateState: 'idle', candidateSinceMs: 0, stateSinceMs: performance.now(), transitionCount: 0, facingYaw: 0, playbackSpeed: 1, activeClipName: null, lastObservationFrameId: -1, lastObservationAtMs: 0, lastObservationX: 0, life: 0, removal: null, lastSeenMs: person.lastSeenAtMs, activeAction: null };
    avatar.lastObservationX = avatar.targetPosition.x;
    root.position.copy(avatar.targetPosition);
    root.scale.setScalar(.001);
    this.scene.add(root);
    this.play(avatar, 'idle', 0);
    return avatar;
  }

  private selectCharacter(person: TrackedPerson): CharacterManifestEntry {
    if (this.characterId && this.characterId !== MIXED_CHARACTER_ID) return CHARACTER_MANIFEST.characters.find((entry) => entry.id === this.characterId) ?? characterForTrack(person.id);
    const candidates = CHARACTER_MANIFEST.characters.filter((entry) => entry.id !== 'placeholder' && this.templates.has(entry.id));
    if (candidates.length < 2) return characterForTrack(person.id);
    const nearby = [...this.avatars.values()].filter((avatar) => avatar.root.position.distanceTo(this.positionFor(person)) < 2.5).map((avatar) => avatar.character.id);
    const counts = new Map(candidates.map((entry) => [entry.id, 0]));
    for (const avatar of this.avatars.values()) if (counts.has(avatar.character.id)) counts.set(avatar.character.id, counts.get(avatar.character.id)! + 1);
    const preferred = candidates.filter((entry) => !nearby.includes(entry.id));
    const pool = preferred.length ? preferred : candidates;
    return [...pool].sort((a, b) => (counts.get(a.id)! - counts.get(b.id)!) || (characterForTrack(person.id, { ...CHARACTER_MANIFEST, characters: [a, b] }).id === a.id ? -1 : 1))[0];
  }

  private scaleFor(person: TrackedPerson, character: CharacterManifestEntry = characterForTrack(person.id)) {
    return clamp(person.face.height * this.worldHeight * .72 * character.scale * this.characterScale, .55, 2.2);
  }

  private play(avatar: Avatar, name: 'idle' | 'walk', fade = .18) {
    if (!avatar.mixer || !avatar.actions.size) return;
    const configured = name === 'idle' && this.previewClip ? this.previewClip : avatar.character.clips[name];
    const names = (Array.isArray(configured) ? configured : [configured]).map((value) => value.toLowerCase());
    const action = [...avatar.actions.entries()].find(([key]) => names.includes(key) || key.includes(name))?.[1] ?? avatar.actions.values().next().value as THREE.AnimationAction | undefined;
    if (!action || action === avatar.activeAction) return;
    action.reset().fadeIn(fade).play();
    for (const other of avatar.actions.values()) if (other !== action) other.fadeOut(fade);
    avatar.activeAction = action;
    avatar.activeClipName = action.getClip().name;
  }

  private playNpc(npc: NpcAvatar, character: CharacterManifestEntry, name: 'idle' | 'walk' | 'greet', fade = .3) {
    if (!npc.mixer || !npc.actions.size) return;
    const configured = name === 'greet' ? character.clips.idle : character.clips[name];
    const names = (Array.isArray(configured) ? configured : [configured]).map((value) => value.toLowerCase());
    const action = [...npc.actions.entries()].find(([key]) => names.includes(key) || key.includes(name))?.[1] ?? npc.actions.values().next().value as THREE.AnimationAction | undefined;
    if (!action || action === npc.activeAction) return;
    action.reset().fadeIn(fade).play();
    for (const other of npc.actions.values()) if (other !== action) other.fadeOut(fade);
    npc.activeAction = action;
  }

  private createNpc(state: CompanionState): NpcAvatar | null {
    const entry = CHARACTER_MANIFEST.characters.find((candidate) => candidate.id === state.characterId) ?? CHARACTER_MANIFEST.characters.find((candidate) => candidate.id === 'bloom');
    const template = entry ? this.templates.get(entry.id) : undefined;
    if (!entry || !template) return null;
    const root = new THREE.Group(); root.name = state.id;
    const cloned = cloneSkeleton(template.object); cloned.rotation.set(entry.rotation.x, entry.rotation.y, entry.rotation.z); root.add(cloned);
    const mixer = template.clips.length ? new THREE.AnimationMixer(cloned) : null;
    const actions = new Map<string, THREE.AnimationAction>(); if (mixer) for (const clip of template.clips) actions.set(clip.name.toLowerCase(), mixer.clipAction(clip));
    const npc: NpcAvatar = { id: state.id, root, mixer, actions, activeAction: null, target: new THREE.Vector3(), scale: state.scale ?? 1.3, facingYaw: 0 };
    this.scene.add(root); this.playNpc(npc, entry, 'idle', 0); return npc;
  }

  private updateNpc(state: CompanionState, delta: number) {
    const npc = this.npcs.get(state.id) ?? this.createNpc(state);
    if (!npc) return;
    this.npcs.set(state.id, npc);
    const entry = CHARACTER_MANIFEST.characters.find((candidate) => candidate.id === state.characterId) ?? CHARACTER_MANIFEST.characters.find((candidate) => candidate.id === 'bloom')!;
    npc.target.set((state.position.x - .5) * this.worldWidth, (.5 - state.position.y) * this.worldHeight, .12);
    const direction = npc.target.x - npc.root.position.x;
    if (Math.abs(direction) > .01) npc.facingYaw = damp(npc.facingYaw, direction < 0 ? .35 : -.35, 7, delta);
    npc.root.rotation.z = npc.facingYaw;
    npc.root.position.lerp(npc.target, 1 - Math.exp(-7 * delta));
    npc.root.scale.setScalar(damp(npc.root.scale.x || .001, npc.scale, 10, delta));
    if (state.behavior === 'approach' || state.behavior === 'wander' || state.behavior === 'exit') this.playNpc(npc, entry, 'walk', .3);
    else if (state.behavior === 'greet') this.playNpc(npc, entry, 'greet', .3);
    else this.playNpc(npc, entry, 'idle', .3);
    if (npc.mixer) npc.mixer.update(Math.min(.1, Math.max(0, delta)));
    if (state.behavior === 'exit' && (state.position.x < -.15 || state.position.x > 1.15)) { npc.root.removeFromParent(); this.npcs.delete(state.id); }
  }

  private updateAvatar(avatar: Avatar, person: TrackedPerson, snapshot: SceneSnapshot, delta: number) {
    const next = this.positionFor(person);
    if (snapshot.tracking.frameId !== avatar.lastObservationFrameId) {
      const observationDelta = avatar.lastObservationAtMs > 0 ? (snapshot.nowMs - avatar.lastObservationAtMs) / 1000 : 0;
      const rawSpeed = observationDelta > .0001 ? (next.x - avatar.lastObservationX) / observationDelta : 0;
      avatar.rawGroundVelocity.set(Math.abs(rawSpeed) < .05 ? 0 : rawSpeed, 0);
      avatar.lastObservationX = next.x;
      avatar.lastObservationAtMs = snapshot.nowMs;
      avatar.lastObservationFrameId = snapshot.tracking.frameId;
    }
    avatar.smoothedGroundVelocity.x = damp(avatar.smoothedGroundVelocity.x, avatar.rawGroundVelocity.x, 9, delta);
    const speed = Math.abs(avatar.smoothedGroundVelocity.x);
    const decision = decideLocomotion(avatar.locomotionState, avatar.candidateState, avatar.candidateSinceMs, avatar.stateSinceMs, speed, snapshot.nowMs);
    avatar.candidateState = decision.candidate; avatar.candidateSinceMs = decision.candidateSinceMs;
    if (decision.transitioned) { avatar.locomotionState = decision.state; avatar.stateSinceMs = snapshot.nowMs; avatar.transitionCount++; this.play(avatar, decision.state, .3); }
    const moving = avatar.locomotionState === 'walk';
    avatar.targetPosition.copy(next);
    avatar.targetScale = this.scaleFor(person, avatar.character);
    const targetYaw = VISITOR_FACING_YAW;
    avatar.facingYaw = damp(avatar.facingYaw, targetYaw, 8, delta);
    avatar.targetRotation = avatar.facingYaw;
    avatar.lastSeenMs = person.lastSeenAtMs;
    avatar.removal = null;
    avatar.root.position.lerp(avatar.targetPosition, 1 - Math.exp(-10 * delta));
    avatar.root.scale.setScalar(damp(avatar.root.scale.x, avatar.targetScale, 12, delta));
    avatar.root.rotation.z = damp(avatar.root.rotation.z, avatar.targetRotation, 9, delta);
    avatar.contactShadow.scale.x = damp(avatar.contactShadow.scale.x, 1.1 * avatar.targetScale, 8, delta);
    (avatar.contactShadow.material as THREE.MeshBasicMaterial).opacity = .32 * clamp(avatar.root.scale.x / Math.max(.001, avatar.targetScale), 0, 1);
    avatar.life = Math.min(1, avatar.life + delta * 4);
    avatar.playbackSpeed = moving ? damp(avatar.playbackSpeed, clamp(.65 + speed * .35, .65, 1.4), 6, delta) : damp(avatar.playbackSpeed, 1, 6, delta);
    if (avatar.activeAction) avatar.activeAction.timeScale = avatar.playbackSpeed;
    if (avatar.mixer) avatar.mixer.update(Math.min(.1, Math.max(0, delta)));
    // A tiny bob keeps placeholders alive while clips are absent.
    if (!avatar.mixer) avatar.root.position.y += Math.sin(snapshot.nowMs * .004 + person.center.x * 8) * .025;
  }

  render(snapshot: SceneSnapshot) {
    if (this.disposed) return;
    const started = performance.now();
    const delta = clamp(snapshot.deltaSeconds, 0, .1);
    this.lastNow = snapshot.nowMs;
    const seen = new Set<TrackId>();
    for (const person of snapshot.tracking.people) {
      seen.add(person.id);
      const avatar = this.avatars.get(person.id) ?? this.createAvatar(person);
      this.avatars.set(person.id, avatar);
      this.updateAvatar(avatar, person, snapshot, delta);
    }
    for (const [id, avatar] of this.avatars) {
      if (seen.has(id)) continue;
      avatar.removal ??= snapshot.nowMs;
      const elapsed = snapshot.nowMs - avatar.removal;
      const progress = clamp(elapsed / 280, 0, 1);
      avatar.root.scale.setScalar(avatar.targetScale * (1 - progress));
      avatar.root.position.y -= delta * .35;
      if (progress >= 1) { this.disposeAvatar(avatar); this.avatars.delete(id); }
    }
    const companionIds = new Set(snapshot.companions.map((companion) => companion.id));
    for (const companion of snapshot.companions) this.updateNpc(companion, delta);
    for (const [id, npc] of this.npcs) if (!companionIds.has(id)) { npc.root.removeFromParent(); this.npcs.delete(id); }
    for (let index = 0; index < this.environmentPositions.length; index++) this.environmentPositions[index].set(999, 999);
    let positionIndex = 0;
    for (const avatar of this.avatars.values()) { if (positionIndex >= this.environmentPositions.length) break; this.environmentPositions[positionIndex++].set(avatar.root.position.x, 0); }
    const environmentSnapshot = this.environment.update(Date.now(), snapshot.nowMs, this.environmentPositions, this.environmentManualTimeMinutes);
    for (const avatar of this.avatars.values()) (avatar.contactShadow.material as THREE.MeshBasicMaterial).opacity *= environmentSnapshot.shadowOpacity;
    this.renderer.render(this.scene, this.camera);
    this.onFrameRendered?.();
    this.metrics.record(performance.now() - started, this.avatars.size, snapshot.nowMs);
  }

  private disposeAvatar(avatar: Avatar) {
    avatar.mixer?.stopAllAction();
    avatar.root.removeFromParent();
    avatar.contactShadow.geometry.dispose();
    (avatar.contactShadow.material as THREE.Material).dispose();
  }

  private disposeTemplate(template: CharacterTemplate) {
    template.object.traverse((node) => {
      if (!(node instanceof THREE.Mesh)) return;
      node.geometry.dispose();
      const materials = Array.isArray(node.material) ? node.material : [node.material];
      for (const material of materials) {
        for (const value of Object.values(material)) {
          if (value && typeof value === 'object' && 'isTexture' in value) (value as THREE.Texture).dispose();
        }
        material.dispose();
      }
    });
  }

  resize(viewport: ViewportSize) {
    if (this.disposed) return;
    const aspect = Math.max(.1, viewport.width / viewport.height);
    this.worldHeight = 10;
    this.worldWidth = this.worldHeight * aspect;
    this.camera.left = -this.worldWidth / 2; this.camera.right = this.worldWidth / 2;
    this.camera.top = this.worldHeight / 2; this.camera.bottom = -this.worldHeight / 2;
    this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(clamp(viewport.pixelRatio, .5, 1.5));
    this.renderer.setSize(viewport.width, viewport.height, false);
  }

  getReport() { return this.metrics.report(this.avatars.size); }
  getAnimationTelemetry() { return [...this.avatars.values()].map((avatar) => ({ id: avatar.id, state: avatar.locomotionState, rawVelocity: avatar.rawGroundVelocity.x, smoothedVelocity: avatar.smoothedGroundVelocity.x, activeClip: avatar.activeClipName, playbackSpeed: avatar.playbackSpeed, transitions: avatar.transitionCount })); }
  getRenderInfo() {
    const gl = this.renderer.getContext();
    const debug = gl.getExtension('WEBGL_debug_renderer_info') as { UNMASKED_VENDOR_WEBGL: number; UNMASKED_RENDERER_WEBGL: number } | null;
    return { calls: this.renderer.info.render.calls, triangles: this.renderer.info.render.triangles, geometries: this.renderer.info.memory.geometries,
      textures: this.renderer.info.memory.textures, canvasWidth: this.canvas.width, canvasHeight: this.canvas.height,
      vendor: String(gl.getParameter(debug?.UNMASKED_VENDOR_WEBGL ?? gl.VENDOR) ?? ''), renderer: String(gl.getParameter(debug?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER) ?? '') };
  }
  resetReport() { this.metrics.reset(); }
  setVideoBackground(enabled: boolean) {
    this.renderer.setClearColor(0x10262a, enabled ? 0 : 1);
    this.environment.setEnabled(!enabled);
    this.ground.visible = !enabled;
    const key = this.scene.children.find((child) => child instanceof THREE.DirectionalLight) as THREE.DirectionalLight | undefined;
    if (key) key.castShadow = !enabled;
  }
  applyOperatorSettings(settings: { characterScale?: number; dpr?: number; shadows?: boolean; background?: 'interactive' | 'video'; vegetation?: boolean; particles?: boolean; wind?: boolean; graphics?: 'low' | 'medium' | 'high'; manualTimeMinutes?: number | null; }) {
    if (settings.characterScale !== undefined) this.characterScale = clamp(settings.characterScale, .5, 2);
    if (settings.dpr !== undefined) this.renderer.setPixelRatio(clamp(settings.dpr, .5, 1.5));
    if (settings.shadows !== undefined) this.renderer.shadowMap.enabled = settings.shadows;
    if (settings.background !== undefined) this.setVideoBackground(settings.background === 'video');
    if (settings.manualTimeMinutes !== undefined) this.environmentManualTimeMinutes = settings.manualTimeMinutes;
    this.environment.setOptions(settings);
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    for (const avatar of this.avatars.values()) this.disposeAvatar(avatar);
    this.avatars.clear();
    for (const npc of this.npcs.values()) { npc.mixer?.stopAllAction(); npc.root.removeFromParent(); }
    this.npcs.clear();
    for (const template of this.templates.values()) this.disposeTemplate(template);
    this.environment.dispose();
    this.ground.geometry.dispose();
    (this.ground.material as THREE.Material).dispose();
    this.renderer.renderLists.dispose();
    this.renderer.clear();
    this.renderer.dispose();
    this.clock.stop();
    // Keep ownership of the caller's canvas; clear only its drawing buffer.
    this.renderer.setAnimationLoop(null);
    void this.canvas;
  }
}

async function loadTemplate(entry: CharacterManifestEntry, overrideUrl: string, signal: AbortSignal): Promise<CharacterTemplate> {
  const url = overrideUrl || entry.file;
  if (!url) return placeholderCharacter(entry);
  try {
    signal.throwIfAborted();
    const loader = new GLTFLoader();
    const gltf = await loader.loadAsync(url);
    signal.throwIfAborted();
    setShadowFlags(gltf.scene);
    return { object: gltf.scene, clips: normalizeClips(gltf.animations, entry), entry };
  } catch (error) {
    if (signal.aborted) throw error;
    // Missing optional art is recoverable: the placeholder keeps the kiosk usable.
    return placeholderCharacter(entry);
  }
}

export const createRenderer: RendererFactory = async (options) => {
  const errors = validateCharacterManifest(CHARACTER_MANIFEST);
  if (errors.length) throw new Error(`Invalid character manifest: ${errors.join('; ')}`);
  const templates = new Map<string, CharacterTemplate>();
    for (const entry of CHARACTER_MANIFEST.characters) {
    templates.set(entry.id, await loadTemplate(entry, entry.id === CHARACTER_MANIFEST.defaultCharacterId ? options.characterUrl : '', options.signal));
  }
  options.signal.throwIfAborted();
  return new CharacterRenderer(options, templates);
};

export { RenderMetrics } from './metrics.ts';
export { runMockAvatarBenchmark } from './mock-benchmark.ts';
