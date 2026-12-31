export type EnvironmentLayer = 'background' | 'sky' | 'ground' | 'vegetation' | 'foreground';
export type EnvironmentAssetKind = 'texture' | 'glb' | 'audio';

export interface EnvironmentManifestEntry {
  readonly id: string;
  readonly layer: EnvironmentLayer;
  readonly kind: EnvironmentAssetKind;
  readonly path: string;
  readonly width?: number;
  readonly height?: number;
  readonly format: 'png' | 'webp' | 'glb' | 'none';
  readonly license: { readonly name: string; readonly source: string };
}

export interface EnvironmentManifest {
  readonly version: 1;
  readonly stageAspect: number;
  readonly assets: readonly EnvironmentManifestEntry[];
}

/** Local-only registration point. Missing art always falls back to procedural layers. */
export const ENVIRONMENT_MANIFEST: EnvironmentManifest = {
  version: 1,
  stageAspect: 16 / 9,
  assets: [
    { id: 'sky-morning', layer: 'sky', kind: 'texture', path: '/environment/sky-morning.webp', width: 1920, height: 1080, format: 'webp', license: { name: 'Pending local artwork', source: 'local placeholder' } },
    { id: 'sky-day', layer: 'sky', kind: 'texture', path: '/environment/sky-day.webp', width: 1920, height: 1080, format: 'webp', license: { name: 'Pending local artwork', source: 'local placeholder' } },
    { id: 'sky-sunset', layer: 'sky', kind: 'texture', path: '/environment/sky-sunset.webp', width: 1920, height: 1080, format: 'webp', license: { name: 'Pending local artwork', source: 'local placeholder' } },
    { id: 'sky-night', layer: 'sky', kind: 'texture', path: '/environment/sky-night.webp', width: 1920, height: 1080, format: 'webp', license: { name: 'Pending local artwork', source: 'local placeholder' } },
  ],
};

export function validateEnvironmentManifest(manifest: EnvironmentManifest = ENVIRONMENT_MANIFEST): readonly string[] {
  const errors: string[] = [];
  if (manifest.version !== 1 || manifest.stageAspect !== 16 / 9) errors.push('environment manifest version/aspect is invalid');
  const ids = new Set<string>();
  for (const asset of manifest.assets) {
    if (!asset.id || ids.has(asset.id)) errors.push(`duplicate environment asset: ${asset.id}`);
    ids.add(asset.id);
    if (!asset.path.startsWith('/')) errors.push(`${asset.id}: asset path must be local`);
    if (!asset.license.name || !asset.license.source) errors.push(`${asset.id}: license metadata is incomplete`);
  }
  return errors;
}
