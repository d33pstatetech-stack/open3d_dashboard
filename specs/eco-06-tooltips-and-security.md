# eco-06 Tooltips & security
- Glossary additions (web/src/ui/ecosystem-glossary.ts merged into Glossary
  context): Gaussian splat, PLY/SPZ/SPLAT/KSPLAT/SOG/RAD, atmospheric
  scattering, quadric decimation, non-manifold edge, hole fill, IBL/cmgen,
  prefiltered roughness, OSM tiles, rectified flow, O-Voxel, COLMAP, BVH,
  BVH/motion retargeting, CC BY-NC vs Apache-2.0 vs CC0. Numeric controls
  carry increase/decrease impact text.
- Security: localhost bind unchanged; canonical realpath + symlink-escape via
  resolveInRoot on every new file/download route; shell:false parameterized
  execution; SSRF (Poly Haven + AI Worker endpoints/results): https allowlist
  where appropriate, private/loopback/link-local blocked post-DNS, max bytes,
  timeout, content-type/extension verification; zero client secret exposure;
  rel="noopener noreferrer" on external links; non-destructive sibling outputs.
