# eco-01 Viewer upgrades
- Spark: @sparkjsdev/spark 2.5.0 (peer three>=0.180; installed 0.188) renders
  .ply/.spz/.splat/.ksplat/.sog/.rad in shared previewer beside GLB/OBJ/STL/PBR.
  FileKind "splat", PreviewKind = extension. Bytes only (fileBytes), no URL
  fetch, offline. Cap 64MiB inline like mesh.
- Sky/Lighting selector: Studio Neutral|Day|Sunset|Overcast. Takram bypassed
  (CNF-003: react>=19/R3F peers, alpha/beta); local lights/env behind same UI.
  Alpha/beta note in tooltip. Selector is the swap seam.
- API: none new (file preview descriptor extended). No regressions: existing
  kinds unchanged.
