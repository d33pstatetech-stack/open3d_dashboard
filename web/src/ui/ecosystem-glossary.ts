import type { GlossaryEntry } from '@shared/contract';
const e = (id: string, term: string, short_definition: string, plain_english: string, notes = ''): GlossaryEntry =>
  ({ id, term, aliases: [], short_definition, plain_english, notes });
export const ecosystemGlossary: GlossaryEntry[] = [
  e('gaussian-splat', 'Gaussian splat', 'A 3D scene made of millions of soft translucent ellipsoids, rendered by splatting them onto the screen.', 'Like pointillism in 3D: no mesh, just fuzzy blobs that look solid from the right angle.'),
  e('ply', 'PLY', 'Polygon file format; for splats it stores per-splat position, scale, rotation, opacity and color.', 'The original, largest splat container.'),
  e('spz', 'SPZ', 'Compressed Gaussian splat format (Niantic), much smaller than PLY.', 'Zipped splats.'),
  e('splat-format', 'SPLAT', 'Simple binary splat format from the original antimatter15 viewer.', 'Raw and compact, no compression metadata.'),
  e('ksplat', 'KSPLAT', 'Compressed splat format from the GaussianSplats3D viewer.', 'Another zipped splat flavor.'),
  e('sog', 'SOG', 'Self-Organizing Gaussians format (PlayCanvas), texture-packed splats.', 'Splats stored inside images for GPU-friendly loading.'),
  e('rad', 'RAD', 'Spark LOD/streaming splat format with level-of-detail tree.', 'Splats that stream in detail as you zoom.'),
  e('atmospheric-scattering', 'Atmospheric scattering', 'Simulating how air scatters sunlight to produce sky color, sunsets and haze.', 'Physics-based sky instead of a painted backdrop. Alpha/beta in takram; bypassed here (CNF-003).'),
  e('quadric-decimation', 'Quadric decimation', 'Mesh simplification that collapses edges while minimizing quadric error (surface deviation).', 'Fewer triangles, shape kept as close as possible. Increase ratio kept = more detail, bigger file; decrease = smaller, more loss.'),
  e('non-manifold-edge', 'Non-manifold edge', 'An edge shared by more than two faces (or inconsistent orientation); breaks printing/slicing/booleans.', 'A seam where the surface forks — geometry is ambiguous there.'),
  e('hole-fill', 'Hole fill', 'Closing open boundary loops in a mesh with new triangles.', 'Patching gaps so the surface is watertight.'),
  e('ibl-cmgen', 'IBL / cmgen', 'Image-based lighting; Filament cmgen prefilters an HDRI into mipmapped cubemaps for PBR reflections.', 'Baking a photo of light so metals reflect the room, not a guess.'),
  e('prefiltered-roughness', 'Prefiltered roughness', 'Pre-blurring environment maps per roughness level so rough surfaces get soft reflections cheaply.', 'Rougher material = blurrier reflection, precomputed.'),
  e('osm-tiles', 'OSM tiles', 'OpenStreetMap data tiles (roads/buildings/terrain) imported by blosm.', 'Real-world map geometry. Data is ODbL: attribution required.'),
  e('rectified-flow', 'Rectified flow', 'Generative model trained on straight-line paths from noise to data; fewer sampling steps than diffusion.', 'A faster, straighter route from static to image/3D.'),
  e('o-voxel', 'O-Voxel', 'TRELLIS.2 structured voxel representation carrying geometry + material attributes.', 'Voxels that remember what they are made of.'),
  e('colmap', 'COLMAP', 'Structure-from-motion pipeline recovering camera poses and sparse points from photos.', 'Figuring out where each photo was taken.'),
  e('bvh', 'BVH', 'Bounding volume hierarchy (acceleration) or Biovision Hierarchy motion-capture file, by context.', 'Either a search tree for rays, or a skeleton animation file — check context.'),
  e('motion-retargeting', 'BVH / motion retargeting', 'Transferring animation from one skeleton to another with different proportions.', 'Same dance, different body.'),
  e('licenses', 'CC BY-NC vs Apache 2.0 vs CC0', 'CC0: public domain, any use. Apache 2.0: permissive incl. commercial, keep notices. CC BY-NC: attribution, NO commercial use.', 'The badge on AI Workers tells you which trap applies before you ship.'),
];
export const numericImpact = {
  decimate_ratio: { increase: 'Keeps more triangles: closer to original, larger file, slower downstream.', decrease: 'Fewer triangles: smaller/faster, more silhouette and detail loss.' },
};
