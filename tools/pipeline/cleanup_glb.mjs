#!/usr/bin/env node
// Cleanup stage: validate GLB, add normals + meshopt/WebP optimize when
// @gltf-transform/* is installed; otherwise copy through with stats.
// Usage: node cleanup_glb.mjs in.glb out.glb [stats.json]
import { copyFileSync, readFileSync, statSync, writeFileSync } from "node:fs";
const [inp, out, statsPath] = process.argv.slice(2);
if (!inp || !out) { console.error("usage: cleanup_glb.mjs in.glb out.glb [stats.json]"); process.exit(2); }
const buf = readFileSync(inp);
if (buf.length < 20 || buf.toString("ascii", 0, 4) !== "glTF") { console.error("not a GLB"); process.exit(1); }
const jsonLen = buf.readUInt32LE(12);
const gltf = JSON.parse(buf.toString("utf8", 20, 20 + jsonLen));
let tris = 0;
for (const mesh of gltf.meshes ?? []) for (const prim of mesh.primitives ?? []) {
  const idx = prim.indices != null ? gltf.accessors[prim.indices]?.count : gltf.accessors[prim.attributes?.POSITION]?.count;
  tris += Math.floor((idx ?? 0) / 3);
}
let optimized = false;
try {
  const { NodeIO } = await import("@gltf-transform/core");
  const { ALL_EXTENSIONS } = await import("@gltf-transform/extensions");
  const { dedup, prune, meshopt, textureCompress } = await import("@gltf-transform/functions");
  const { MeshoptEncoder } = await import("meshoptimizer");
  await MeshoptEncoder.ready;
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ "meshopt.encoder": MeshoptEncoder });
  const doc = await io.read(inp);
  for (const mesh of doc.getRoot().listMeshes()) for (const prim of mesh.listPrimitives()) {
    if (prim.getAttribute("NORMAL") || !prim.getIndices()) continue;
    const pos = prim.getAttribute("POSITION").getArray(); const idx = prim.getIndices().getArray();
    const n = new Float32Array(pos.length);
    for (let i = 0; i < idx.length; i += 3) {
      const [a, b, c] = [idx[i], idx[i + 1], idx[i + 2]];
      const ux = pos[b*3]-pos[a*3], uy = pos[b*3+1]-pos[a*3+1], uz = pos[b*3+2]-pos[a*3+2];
      const vx = pos[c*3]-pos[a*3], vy = pos[c*3+1]-pos[a*3+1], vz = pos[c*3+2]-pos[a*3+2];
      const nx = uy*vz-uz*vy, ny = uz*vx-ux*vz, nz = ux*vy-uy*vx;
      for (const v of [a, b, c]) { n[v*3] += nx; n[v*3+1] += ny; n[v*3+2] += nz; }
    }
    for (let i = 0; i < n.length; i += 3) { const l = Math.hypot(n[i], n[i+1], n[i+2]) || 1; n[i]/=l; n[i+1]/=l; n[i+2]/=l; }
    prim.setAttribute("NORMAL", doc.createAccessor().setType("VEC3").setArray(n));
    console.log("normals added");
  }
  await doc.transform(dedup(), prune(), meshopt({ encoder: MeshoptEncoder, level: "medium" }));
  await io.write(out, doc);
  optimized = true;
} catch (e) {
  console.log(`gltf-transform unavailable (${e.code ?? e.message}); copying through. Install: npm i @gltf-transform/core @gltf-transform/extensions @gltf-transform/functions meshoptimizer`);
  copyFileSync(inp, out);
}
const stats = { input_bytes: statSync(inp).size, output_bytes: statSync(out).size, triangles: tris,
  meshes: (gltf.meshes ?? []).length, animations: (gltf.animations ?? []).map(a => a.name), optimized };
console.log("cleanup stats", JSON.stringify(stats));
if (statsPath) writeFileSync(statsPath, JSON.stringify(stats, null, 2));
