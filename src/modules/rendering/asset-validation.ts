import type { CharacterManifestEntry } from './character-manifest.ts';

export interface GlbValidationResult { readonly valid: boolean; readonly errors: readonly string[]; readonly warnings: readonly string[]; readonly animationNames: readonly string[]; readonly skinCount: number }

export function validateGlbBuffer(buffer: ArrayBuffer, entry: CharacterManifestEntry): GlbValidationResult {
  const errors: string[] = []; const warnings: string[] = []; let json: { animations?: unknown[]; skins?: unknown[]; buffers?: Array<{ uri?: string }> } | null = null;
  const view = new DataView(buffer);
  if (view.byteLength < 20 || view.getUint32(0, true) !== 0x46546c67) errors.push('not a GLB file');
  else if (view.getUint32(4, true) !== 2) errors.push('GLB version must be 2');
  else {
    const length = view.getUint32(8, true); if (length > view.byteLength) errors.push('declared GLB length exceeds file');
    const chunkLength = view.getUint32(12, true); const chunkType = view.getUint32(16, true);
    if (chunkType !== 0x4e4f534a || 20 + chunkLength > view.byteLength) errors.push('missing JSON chunk');
    else try { json = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 20, chunkLength))); } catch { errors.push('invalid GLB JSON'); }
  }
  const animations = Array.isArray(json?.animations) ? json.animations as Array<{ name?: string }> : [];
  const names = animations.map((animation, index) => String(animation.name || `animation-${index}`));
  if (!Array.isArray(json?.skins) || !json.skins.length) errors.push('rigged asset must contain at least one skin');
  for (const name of [String(entry.clips.idle), String(entry.clips.walk)]) if (!names.some((actual) => actual.toLowerCase() === name.toLowerCase())) warnings.push(`clip not found: ${name} (runtime fallback will be used)`);
  if (entry.rootMotion === 'baked-out' && animations.some((animation) => JSON.stringify(animation).toLowerCase().includes('position'))) warnings.push('animation contains position channels; verify root motion is baked out');
  if (Array.isArray(json?.buffers) && json.buffers.some((item) => item.uri)) warnings.push('external buffer URI found; offline packaging must include it');
  return { valid: errors.length === 0, errors, warnings, animationNames: names, skinCount: Array.isArray(json?.skins) ? json.skins.length : 0 };
}
