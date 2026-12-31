import type { TrackId } from '../../shared/contracts.ts';

export type CharacterClipName = 'idle' | 'walk';
export type RootMotionPolicy = 'baked-out' | 'strip-root-position';

export interface CharacterClipMap {
  readonly idle: string | readonly string[];
  readonly walk: string | readonly string[];
}

export interface CharacterLicense {
  readonly name: string;
  readonly source: string;
  readonly attribution?: string;
  readonly checksum?: string;
}

export interface CharacterManifestEntry {
  readonly id: string;
  readonly file: string;
  readonly scale: number;
  /** Local Euler rotation in radians; Y controls which way the character faces. */
  readonly rotation: Readonly<{ x: number; y: number; z: number }>;
  readonly clips: CharacterClipMap;
  readonly rootMotion: RootMotionPolicy;
  readonly license: CharacterLicense;
  readonly requiredBones?: readonly string[];
}

export interface CharacterManifest {
  readonly version: 1;
  readonly defaultCharacterId: string;
  readonly characters: readonly CharacterManifestEntry[];
}

export const PLACEHOLDER_CHARACTER_ID = 'placeholder';
export const MOMO_CHARACTER_ID = 'momo';
export const SPROUT_CHARACTER_ID = 'sprout';
export const BLOOM_CHARACTER_ID = 'bloom';
export const MIXED_CHARACTER_ID = 'mixed';
export const MOMO_CLIP_NAMES = ['Running', 'Walking', 'Arm_Circle_Shuffle', 'Finger_Wag_No', 'FunnyDancing_01', 'Hop_with_Arms_Raised', 'Pod_Baby_Groove', 'Shrug', 'Stand_and_Chat', 'Wave_One_Hand', 'Wave_for_Help_1', 'Wave_for_Help_2', 'Wave_for_Help_3', 'walking_2'] as const;

/** Local registration point. Add approved Meshy entries here without changing contracts. */
export const CHARACTER_MANIFEST: CharacterManifest = {
  version: 1,
  defaultCharacterId: MOMO_CHARACTER_ID,
  characters: [{
    id: MOMO_CHARACTER_ID,
    file: '/models/momo.glb',
    scale: 1,
    rotation: { x: 0, y: 0, z: 0 },
    clips: { idle: 'Stand_and_Chat', walk: 'Walking' },
    rootMotion: 'strip-root-position',
    requiredBones: ['mixamorig:Hips', 'mixamorig:Spine', 'mixamorig:Head'],
    license: { name: 'Local production Momo asset', source: 'public/models/momo.glb', checksum: 'd5ebb846c3457e9f207e3a2e842602f39cb578a29e61b8bb0359475e5100624e' },
  }, {
    id: SPROUT_CHARACTER_ID,
    file: '/models/sprout.glb',
    scale: 1,
    rotation: { x: 0, y: 0, z: 0 },
    clips: { idle: 'Stand_and_Chat', walk: 'Walking' },
    rootMotion: 'strip-root-position',
    requiredBones: ['mixamorig:Hips', 'mixamorig:Spine', 'mixamorig:Head'],
    license: { name: 'Local production Sprout asset', source: 'public/models/sprout.glb', checksum: '270bc0594d20f0f7eef1fdcb63462b13154af63341b16bb0430c7e25f8960c0f' },
  }, {
    id: BLOOM_CHARACTER_ID,
    file: '/models/bloom.glb',
    scale: 1,
    rotation: { x: 0, y: 0, z: 0 },
    clips: { idle: 'Stand_and_Chat', walk: 'Walking' },
    rootMotion: 'strip-root-position',
    requiredBones: ['mixamorig:Hips', 'mixamorig:Spine', 'mixamorig:Head'],
    license: { name: 'Local production Bloom asset', source: 'public/models/bloom.glb', checksum: '63f58d71a6d7b3979363b9d796e5e0934a512d063d12d99e7995f6b330dabc22' },
  }, {
    id: PLACEHOLDER_CHARACTER_ID,
    file: '/characters/companion.glb',
    scale: 1,
    rotation: { x: 0, y: 0, z: 0 },
    clips: { idle: 'Idle', walk: 'Walk' },
    rootMotion: 'baked-out',
    license: { name: 'Pending Meshy asset', source: 'local placeholder' },
  }],
};

const asClipNames = (value: string | readonly string[]) => Array.isArray(value) ? value : [value];

export function validateCharacterManifest(manifest: CharacterManifest): readonly string[] {
  const errors: string[] = [];
  if (manifest.version !== 1) errors.push('version must be 1');
  if (!manifest.characters.length) errors.push('characters must not be empty');
  if (!manifest.characters.some((character) => character.id === manifest.defaultCharacterId)) errors.push('defaultCharacterId is not registered');
  const ids = new Set<string>();
  for (const character of manifest.characters) {
    if (!character.id || ids.has(character.id)) errors.push(`duplicate or empty character id: ${character.id}`);
    ids.add(character.id);
    if (!character.file.startsWith('/') || !character.file.toLowerCase().endsWith('.glb')) errors.push(`${character.id}: file must be a local .glb path`);
    if (!Number.isFinite(character.scale) || character.scale <= 0) errors.push(`${character.id}: scale must be positive`);
    if (!['baked-out', 'strip-root-position'].includes(character.rootMotion)) errors.push(`${character.id}: invalid rootMotion policy`);
    if (!character.license.name || !character.license.source) errors.push(`${character.id}: license metadata is incomplete`);
    for (const clip of [...asClipNames(character.clips.idle), ...asClipNames(character.clips.walk)]) {
      if (!clip.trim()) errors.push(`${character.id}: clip names must not be empty`);
    }
  }
  return errors;
}

/** Stable, session-independent selection. The same TrackId always picks the same registered entry. */
export function characterForTrack(trackId: TrackId, manifest: CharacterManifest = CHARACTER_MANIFEST): CharacterManifestEntry {
  const productionEntries = manifest.characters.filter((entry) => entry.id !== PLACEHOLDER_CHARACTER_ID);
  const entries = productionEntries.length ? productionEntries : manifest.characters;
  if (!entries.length) throw new Error('Character manifest has no entries');
  let hash = 0;
  for (let index = 0; index < trackId.length; index++) hash = ((hash << 5) - hash + trackId.charCodeAt(index)) | 0;
  return entries[Math.abs(hash) % entries.length];
}

export function clipNames(value: string | readonly string[]): readonly string[] { return asClipNames(value); }
