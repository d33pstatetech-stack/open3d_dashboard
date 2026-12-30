#!/usr/bin/env python3
"""Rename UniRig generic bone_N joints to standard humanoid names by topology.

UniRig output (proven Dec 30, 2026): 28-joint biped, root = hips, bone-local
+Y along each bone, character faces +Z, +X = character's left. Topology:
  root(hips) -> spine chain (3) -> chest; chest -> neck -> head,
  chest -> arm chains x2 (7 joints: shoulder/arm/forearm/hand + 3 finger/end),
  root -> leg chains x2 (4 joints: upleg/leg/foot/toe).
Classification is by hierarchy + world-space direction, not by bone index,
so it survives UniRig re-runs that renumber joints.

Usage: rename_joints.py in.glb out.glb [--map-out map.json]
Names follow the Mixamo convention without the mixamorig: prefix, so
Mesh2Motion/Mixamo-style clips retarget by name after stripping prefixes.
"""
import json, sys
import numpy as np
import glblib as G

SPINE = ["Spine", "Spine1", "Chest", "Spine3", "Spine4"]
ARM = ["Shoulder", "Arm", "ForeArm", "Hand", "HandThumb1", "HandThumb2", "HandEnd"]
LEG = ["UpLeg", "Leg", "Foot", "ToeBase", "ToeEnd"]


def classify(g):
    joints = set(g["skins"][0]["joints"])
    par = G.parents(g)
    roots = [j for j in joints if par.get(j) not in joints]
    assert len(roots) == 1, f"expected 1 root joint, got {roots}"
    root = roots[0]
    W = G.world_mats(g)
    pos = {j: W[j][:3, 3] for j in joints}
    kids = lambda j: [c for c in g["nodes"][j].get("children", []) if c in joints]

    def chain(start):
        out, j = [], start
        while True:
            out.append(j)
            k = kids(j)
            if len(k) != 1:
                return out, k
            j = k[0]

    names = {root: "Hips"}
    # Root children: legs head downward (-Y), spine heads up (+Y).
    root_kids = kids(root)
    legs = [k for k in root_kids if pos[k][1] < pos[root][1]]
    spine_start = [k for k in root_kids if pos[k][1] >= pos[root][1]]
    assert len(legs) == 2 and len(spine_start) == 1, \
        f"root children not 2 legs + 1 spine: {root_kids}"
    for k in legs:
        side = "Left" if pos[k][0] > 0 else "Right"  # +X = character left (faces +Z)
        ch, _ = chain(k)
        for j, nm in zip(ch, LEG):
            names[j] = side + nm
    # Spine chain until it branches (chest) or ends.
    ch, branch = chain(spine_start[0])
    for j, nm in zip(ch, SPINE):
        names[j] = nm
    chest = ch[-1]
    if "Chest" not in names.values():
        names[chest] = "Chest"
    # Chest branches: arms go sideways (|X| grows), neck goes up near centerline.
    for k in branch:
        ch2, _ = chain(k)
        if abs(pos[k][0]) < 0.25 * max(abs(pos[c][0]) for c in branch) and \
                pos[ch2[-1]][1] > pos[chest][1]:
            neck_chain = ch2
            if len(neck_chain) >= 2:
                names[neck_chain[0]] = "Neck"
                names[neck_chain[1]] = "Head"
                for extra in neck_chain[2:]:
                    names[extra] = "HeadEnd"
            else:
                names[neck_chain[0]] = "Head"
        else:
            side = "Left" if pos[k][0] > 0 else "Right"
            for j, nm in zip(ch2, ARM):
                names[j] = side + nm
    unnamed = joints - set(names)
    assert not unnamed, f"unclassified joints: {unnamed}"
    return names


def main():
    inp, outp = sys.argv[1], sys.argv[2]
    g, buf = G.load_glb(inp)
    names = classify(g)
    mapping = {}
    for idx, new in names.items():
        mapping[g["nodes"][idx].get("name")] = new
        g["nodes"][idx]["name"] = new
    G.save_glb(outp, g, buf)
    print(json.dumps(mapping, indent=1))
    if "--map-out" in sys.argv:
        json.dump(mapping, open(sys.argv[sys.argv.index("--map-out") + 1], "w"), indent=1)
    print(f"renamed {len(mapping)} joints -> {outp}")


if __name__ == "__main__":
    main()
