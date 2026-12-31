# Phase 4C — Bloom Integration & Adaptive Companion NPC

## Bloom audit

`public/models/bloom.glb` is a 10,663,352-byte GLB2 with one mesh/primitive, 7,654 position vertices (approximately 15,308 triangles), one material, three embedded textures/images, one skin and no external buffer URI. It uses the `mixamorig` skeleton (`mixamorig:Hips`, `Spine`, `Head` are present), with bounds approximately `x=-0.644..0.644`, `y=0..1.900`, `z=-0.505..0.505`. The local orientation is front-facing with no additional correction. SHA-256: `63f58d71a6d7b3979363b9d796e5e0934a512d063d12d99e7995f6b330dabc22`.

Bloom provides nine clips: `Running` (0.633s), `Walking` (1.033s), `Hop_with_Arms_Raised` (2.333s), `Pod_Baby_Groove` (13.333s), `Stand_and_Chat` (5.167s), `Wave_One_Hand` (4.100s), and three `Wave_for_Help` clips (0.533s/1.5s/3.167s). `Stand_and_Chat` is the idle and `Walking` is the walk mapping; root-position tracks are stripped by the shared controller. License metadata is recorded in the manifest as local production artwork with its checksum.

## NPC policy

`AdaptiveCompanionController` is data-only and keeps `npc-bloom-*` IDs separate from visitor `track-*` IDs. It counts coasting visitors, so short detector gaps do not cause flicker. Defaults are:

- 0 visitors: two wandering Bloom NPCs.
- 1–3 visitors: one Bloom companion that approaches with a side offset and comfortable spacing.
- 4+ visitors: NPCs enter `exit` and leave gradually.
- transition hysteresis: 700ms; configurable thresholds and delay.
- NPC scale: 1.3×; greeting uses the idle clip fallback when no dedicated greeting clip exists.

NPCs have independent cloned skeletons and mixers, may rotate/face their targets, and are disposed independently. Visitor avatars remain permanently front-facing. Video-background and interactive environment modes use the same NPC layer.

## Testing and limitations

The benchmark page now includes Bloom through the manifest and an `Adaptive Bloom NPCs` toggle. Synthetic visitor counts can exercise 0/1/3/4/6/20 transitions, and mixed mode includes Momo, Sprout and Bloom. `pnpm validate:characters`, `pnpm check`, and `pnpm build` pass. Hardware-specific 1080p WebGL measurements require a headed Chromium/CDP session; none was available in this environment, so those FPS/memory results are intentionally not claimed.
