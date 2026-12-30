#!/usr/bin/env python3
"""Retarget BVH motion onto a renamed UniRig GLB; bake GLB animation tracks.

Method: world-space delta retarget. For each mapped joint,
  delta_world(t) = R_src_world(t) @ R_src_world(rest)^-1
  R_tgt_world(t) = delta_world(t) @ R_tgt_world(rest)
converted top-down to local rotations. This preserves motion direction in
world space regardless of differing bone-local axes/rest poses, assuming both
skeletons are Y-up and face the same direction (use --yaw to rotate source
deltas if the BVH faces +X/-Z etc.). Hips translation: source delta scaled by
leg-length ratio. Root motion can be stripped with --in-place (keeps Y bob).

Joint mapping: BVH names are normalized (strip mixamorig:/prefixes, case)
and matched against target names + common aliases. Unmapped target joints
keep rest pose; unmapped source joints are ignored.

Usage: retarget.py target.glb clip.bvh out.glb --name run [--in-place]
                   [--yaw 0] [--append]   (append to existing animations)
"""
import argparse, re, sys
import numpy as np
import glblib as G

ALIASES = {
    "hips": "Hips", "pelvis": "Hips", "root": "Hips",
    "spine": "Spine", "spine1": "Spine1", "spine2": "Chest", "chest": "Chest",
    "upperchest": "Chest", "neck": "Neck", "head": "Head",
    "leftshoulder": "LeftShoulder", "rightshoulder": "RightShoulder",
    "leftarm": "LeftArm", "rightarm": "RightArm",
    "leftupperarm": "LeftArm", "rightupperarm": "RightArm",
    "leftforearm": "LeftForeArm", "rightforearm": "RightForeArm",
    "leftlowerarm": "LeftForeArm", "rightlowerarm": "RightForeArm",
    "lefthand": "LeftHand", "righthand": "RightHand",
    "leftupleg": "LeftUpLeg", "rightupleg": "RightUpLeg",
    "leftupperleg": "LeftUpLeg", "rightupperleg": "RightUpLeg",
    "leftthigh": "LeftUpLeg", "rightthigh": "RightUpLeg",
    "leftleg": "LeftLeg", "rightleg": "RightLeg",
    "leftlowerleg": "LeftLeg", "rightlowerleg": "RightLeg",
    "leftshin": "LeftLeg", "rightshin": "RightLeg",
    "leftfoot": "LeftFoot", "rightfoot": "RightFoot",
    "lefttoebase": "LeftToeBase", "righttoebase": "RightToeBase",
    "lefttoe": "LeftToeBase", "righttoe": "RightToeBase",
}


def norm_name(n):
    n = n.split(":")[-1]
    n = re.sub(r"[^a-z0-9]", "", n.lower())
    n = re.sub(r"^(mixamorig|armature|bip01|bip)", "", n)
    return n


def parse_bvh(path):
    toks = open(path).read().replace("{", " { ").replace("}", " } ").split()
    joints, order, stack = {}, [], []
    i = 0
    frames = frame_time = None
    motion = []
    while i < len(toks):
        t = toks[i]
        if t in ("ROOT", "JOINT"):
            name = toks[i + 1]; i += 2
            j = {"name": name, "parent": stack[-1] if stack else None,
                 "children": [], "offset": np.zeros(3), "channels": []}
            joints[name] = j; order.append(name)
            if stack:
                joints[stack[-1]]["children"].append(name)
            stack.append(name)
        elif t == "End":
            # End Site { OFFSET x y z }
            while toks[i] != "}":
                i += 1
            i += 1
        elif t == "OFFSET":
            joints[stack[-1]]["offset"] = np.array([float(x) for x in toks[i + 1:i + 4]])
            i += 4
        elif t == "CHANNELS":
            n = int(toks[i + 1])
            joints[stack[-1]]["channels"] = toks[i + 2:i + 2 + n]
            i += 2 + n
        elif t == "}":
            stack.pop(); i += 1
        elif t == "MOTION":
            i += 1
            assert toks[i] == "Frames:"; frames = int(toks[i + 1]); i += 2
            assert toks[i] == "Frame" and toks[i + 1] == "Time:"
            frame_time = float(toks[i + 2]); i += 3
            vals = [float(x) for x in toks[i:]]
            nch = sum(len(joints[n]["channels"]) for n in order)
            motion = np.array(vals[:frames * nch]).reshape(frames, nch)
            break
        else:
            i += 1
    return joints, order, motion, frame_time


def bvh_world(joints, order, frame_vals):
    """World rotation matrices + positions for one frame (or rest if None)."""
    W, P, idx = {}, {}, 0
    vals = {}
    for n in order:
        ch = joints[n]["channels"]
        vals[n] = frame_vals[idx:idx + len(ch)] if frame_vals is not None else np.zeros(len(ch))
        idx += len(ch)
    for n in order:
        j = joints[n]
        rot = np.eye(3); trans = j["offset"].copy()
        for c, v in zip(j["channels"], vals[n]):
            if c.endswith("position"):
                trans["XYZ".index(c[0])] = v
            elif c.endswith("rotation"):
                axis = np.eye(3)["XYZ".index(c[0])]
                rot = rot @ G.qmat(G.axis_angle(axis, v))
        if j["parent"] is None:
            W[n] = rot; P[n] = trans
        else:
            W[n] = W[j["parent"]] @ rot
            P[n] = P[j["parent"]] + W[j["parent"]] @ trans
    return W, P


def bake_animation(g, buf, name, times, channels):
    """channels: {node_idx: {'rotation': (N,4), 'translation': (N,3)}}"""
    if "animations" not in g:
        g["animations"] = []
    samplers, chans = [], []
    t_acc = G.add_accessor(g, buf, np.asarray(times, np.float32).reshape(-1, 1),
                           5126, "SCALAR")
    for node, paths in channels.items():
        for path, vals in paths.items():
            typ = "VEC4" if path == "rotation" else "VEC3"
            o_acc = G.add_accessor(g, buf, np.asarray(vals, np.float32), 5126, typ)
            samplers.append({"input": t_acc, "output": o_acc,
                             "interpolation": "LINEAR"})
            chans.append({"sampler": len(samplers) - 1,
                          "target": {"node": int(node), "path": path}})
    g["animations"].append({"name": name, "samplers": samplers, "channels": chans})


def retarget(g, buf, bvh_path, in_place=False, yaw_deg=0.0):
    joints, order, motion, dt = parse_bvh(bvh_path)
    name2idx = G.name_index(g)
    # map source joint -> target node
    mapping = {}
    for n in order:
        tgt = ALIASES.get(norm_name(n))
        if tgt and tgt in name2idx and tgt not in mapping.values():
            mapping[n] = tgt
    print(f"BVH {bvh_path}: {len(order)} joints, {len(motion)} frames, "
          f"dt={dt:.4f}, mapped {len(mapping)}: {mapping}")
    W_rest_src, P_rest_src = bvh_world(joints, order, None)
    # source rest hips pos from first frame (BVH offsets are rest; root pos in motion)
    _, P0 = bvh_world(joints, order, motion[0])
    src_root = order[0]
    W_tgt_rest = G.world_mats(g)
    par = G.parents(g)
    tgt_of_src = {n: name2idx[t] for n, t in mapping.items()}
    # leg length ratio for translation scale
    def leg_len_src():
        for n in order:
            if ALIASES.get(norm_name(n)) == "LeftUpLeg":
                return np.linalg.norm(P_rest_src[n] - P_rest_src[src_root]) + \
                    sum(np.linalg.norm(joints[c]["offset"]) for c in
                        [n] + joints[n]["children"])
        return 1.0
    hips_idx = name2idx["Hips"]
    foot_idx = name2idx.get("LeftFoot")
    tgt_leg = np.linalg.norm(W_tgt_rest[hips_idx][:3, 3] -
                             W_tgt_rest[foot_idx][:3, 3]) if foot_idx else 0.3
    src_leg = leg_len_src()
    scale = tgt_leg / src_leg if src_leg else 1.0
    print(f"translation scale {scale:.4f} (tgt leg {tgt_leg:.3f}, src {src_leg:.3f})")
    Ryaw = G.qmat(G.axis_angle([0, 1, 0], yaw_deg)) if yaw_deg else np.eye(3)
    hips_rest_trans = np.array(g["nodes"][hips_idx].get("translation", [0, 0, 0]), float)
    # target joint order top-down
    tgt_joints = g["skins"][0]["joints"]
    depth = {}
    for j in tgt_joints:
        d, p = 0, j
        while par.get(p) in tgt_joints:
            p = par[p]; d += 1
        depth[j] = d
    tgt_sorted = sorted(tgt_joints, key=lambda j: depth[j])
    src_of_tgt = {v: k for k, v in tgt_of_src.items()}
    n_frames = len(motion)
    times = np.arange(n_frames) * dt
    rot_out = {j: [] for j in tgt_sorted if j in src_of_tgt}
    hips_trans = []
    for f in range(n_frames):
        W_src, P_src = bvh_world(joints, order, motion[f])
        desired_world = {}
        local_rot = {}
        for j in tgt_sorted:
            p = par.get(j)
            parent_world = desired_world.get(p, W_tgt_rest[p][:3, :3] if p is not None
                                             else np.eye(3))
            if j in src_of_tgt:
                s = src_of_tgt[j]
                delta = Ryaw @ (W_src[s] @ W_rest_src[s].T) @ Ryaw.T
                desired = delta @ W_tgt_rest[j][:3, :3]
            else:
                # unmapped: keep rest local rotation under animated parent
                rest_local = np.linalg.inv(
                    W_tgt_rest[p][:3, :3]) @ W_tgt_rest[j][:3, :3] if p is not None \
                    else W_tgt_rest[j][:3, :3]
                desired = parent_world @ rest_local
            desired_world[j] = desired
            local = parent_world.T @ desired
            local_rot[j] = G.matq(local)
        for j in rot_out:
            q = local_rot[j]
            if rot_out[j] and np.dot(rot_out[j][-1], q) < 0:
                q = -q
            rot_out[j].append(q)
        dpos = (P_src[src_root] - P0[src_root]) * scale
        dpos = Ryaw @ dpos
        if in_place:
            dpos[0] = dpos[2] = 0.0
        hips_trans.append(hips_rest_trans + dpos)
    channels = {j: {"rotation": np.array(v)} for j, v in rot_out.items()}
    channels[hips_idx]["translation"] = np.array(hips_trans)
    return times, channels


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("target"); ap.add_argument("bvh"); ap.add_argument("out")
    ap.add_argument("--name", required=True)
    ap.add_argument("--in-place", action="store_true")
    ap.add_argument("--yaw", type=float, default=0.0)
    a = ap.parse_args()
    g, buf = G.load_glb(a.target)
    times, channels = retarget(g, buf, a.bvh, a.in_place, a.yaw)
    bake_animation(g, buf, a.name, times, channels)
    G.save_glb(a.out, g, buf)
    print(f"baked '{a.name}' {len(times)} frames {times[-1]:.2f}s -> {a.out}")


if __name__ == "__main__":
    main()


# ---- GLB clip source (e.g. Mesh2Motion CC0 clips) ----
GLB_ALIASES = {
    "pelvis": "Hips", "spine01": "Spine", "spine02": "Spine1",
    "spine03": "Chest", "neck01": "Neck", "head": "Head",
    "claviclel": "LeftShoulder", "clavicler": "RightShoulder",
    "upperarml": "LeftArm", "upperarmr": "RightArm",
    "lowerarml": "LeftForeArm", "lowerarmr": "RightForeArm",
    "handl": "LeftHand", "handr": "RightHand",
    "thighl": "LeftUpLeg", "thighr": "RightUpLeg",
    "calfl": "LeftLeg", "calfr": "RightLeg",
    "footl": "LeftFoot", "footr": "RightFoot",
    "balll": "LeftToeBase", "ballr": "RightToeBase",
}


def _sample_channel(g, buf, sampler, t):
    times = G.accessor(g, buf, sampler["input"]).ravel().astype(np.float64)
    vals = G.accessor(g, buf, sampler["output"]).astype(np.float64)
    if t <= times[0]:
        return vals[0]
    if t >= times[-1]:
        return vals[-1]
    i = np.searchsorted(times, t) - 1
    f = (t - times[i]) / (times[i + 1] - times[i])
    if vals.shape[1] == 4:
        a, b = vals[i], vals[i + 1]
        if a @ b < 0:
            b = -b
        v = a + f * (b - a)
        return v / np.linalg.norm(v)
    return vals[i] + f * (vals[i + 1] - vals[i])


def _src_world_at(sg, sbuf, t):
    anim = sg["animations"][0]
    over = {}
    for ch in anim["channels"]:
        if ch["target"]["path"] == "scale":
            continue
        v = _sample_channel(sg, sbuf, anim["samplers"][ch["sampler"]], t)
        rot, trans = over.get(ch["target"]["node"], (None, None))
        if ch["target"]["path"] == "rotation":
            rot = v
        else:
            trans = v
        over[ch["target"]["node"]] = (rot, trans)
    return G.world_mats(sg, over)


def _scale_delta(delta, f):
    """Scale a rotation matrix's angle by f (axis preserved)."""
    if f == 1.0:
        return delta
    q = G.matq(delta)
    if q[3] < 0:
        q = -q
    ang = 2 * np.arccos(np.clip(q[3], -1, 1))
    if ang < 1e-6:
        return delta
    axis = q[:3] / np.sin(ang / 2)
    return G.qmat(G.axis_angle(axis, np.degrees(ang) * f))


def retarget_glb(g, buf, clip_path, fps=30, reference_path=None,
                 delta_scale=None):
    """World-delta retarget from a GLB clip (named humanoid skeleton) onto g.

    reference_path: a neutral clip (e.g. idle) on the SAME source skeleton.
    Its t=0 world deltas are divided out per joint. REQUIRED when source and
    target rest poses differ (e.g. source T-pose vs target arms-down A-pose):
    without it, the clip's arm-lowering from T-pose is applied on top of the
    target's already-lowered arms, tucking them into the torso in every clip
    (trench-mouse bug, Dec 30 2026). Hips translation is likewise measured
    from the reference pose, not source rest.
    delta_scale: {target_joint_name: factor} to dampen a joint's motion
    (e.g. spine lean on a short-legged/long-coat character).
    """
    sg, sbuf = G.load_glb(clip_path)
    anim = sg["animations"][0]
    dur = max(float(G.accessor(sg, sbuf, s["input"]).max())
              for s in anim["samplers"])
    name2idx = G.name_index(g)
    mapping = {}  # src node -> target name
    for i, n in enumerate(sg["nodes"]):
        tgt = GLB_ALIASES.get(norm_name(n.get("name", ""))) or \
            ALIASES.get(norm_name(n.get("name", "")))
        if tgt and tgt in name2idx and tgt not in mapping.values():
            mapping[i] = tgt
    print(f"GLB clip {clip_path}: '{anim.get('name')}' {dur:.2f}s, "
          f"mapped {len(mapping)} joints")
    W_src_rest = G.world_mats(sg)
    ref_delta, ref_hips_pos = {}, None
    if reference_path:
        rg, rbuf = G.load_glb(reference_path)
        ridx = G.name_index(rg)
        W_ref = _src_world_at(rg, rbuf, 0.0)
        for s_node, tgt in mapping.items():
            r_node = ridx[sg["nodes"][s_node]["name"]]
            ref_delta[tgt] = (W_ref[r_node][:3, :3] @
                              W_src_rest[s_node][:3, :3].T)
        ref_hips_pos = W_ref[ridx["pelvis"]][:3, 3] if "pelvis" in ridx else None
    W_tgt_rest = G.world_mats(g)
    par = G.parents(g)
    tgt_of_src = {s: name2idx[t] for s, t in mapping.items()}
    src_of_tgt = {v: k for k, v in tgt_of_src.items()}
    hips_idx = name2idx["Hips"]
    src_hips = src_of_tgt[hips_idx]
    # translation scale by leg length (hips->foot rest distance)
    def dist(W, a, b):
        return np.linalg.norm(W[a][:3, 3] - W[b][:3, 3])
    src_foot = src_of_tgt[name2idx["LeftFoot"]]
    scale = dist(W_tgt_rest, hips_idx, name2idx["LeftFoot"]) / \
        dist(W_src_rest, src_hips, src_foot)
    print(f"translation scale {scale:.4f}")
    tgt_joints = g["skins"][0]["joints"]
    depth = {}
    for j in tgt_joints:
        d, p = 0, j
        while par.get(p) in tgt_joints:
            p = par[p]; d += 1
        depth[j] = d
    tgt_sorted = sorted(tgt_joints, key=lambda j: depth[j])
    hips_rest_trans = np.array(g["nodes"][hips_idx].get("translation", [0, 0, 0]), float)
    n = max(2, int(round(dur * fps)) + 1)
    times = np.linspace(0, dur, n)
    rot_out = {j: [] for j in tgt_sorted if j in src_of_tgt}
    hips_trans = []
    src_hips_rest_pos = W_src_rest[src_hips][:3, 3]
    for t in times:
        over = {}
        for ch in anim["channels"]:
            if ch["target"]["path"] == "scale":
                continue
            v = _sample_channel(sg, sbuf, anim["samplers"][ch["sampler"]], t)
            rot, trans = over.get(ch["target"]["node"], (None, None))
            if ch["target"]["path"] == "rotation":
                rot = v
            else:
                trans = v
            over[ch["target"]["node"]] = (rot, trans)
        W_src = G.world_mats(sg, over)
        desired_world = {}
        for j in tgt_sorted:
            p = par.get(j)
            parent_world = desired_world.get(
                p, W_tgt_rest[p][:3, :3] if p is not None else np.eye(3))
            if j in src_of_tgt:
                s = src_of_tgt[j]
                delta = W_src[s][:3, :3] @ W_src_rest[s][:3, :3].T
                tgt_name = g["nodes"][j].get("name", "")
                if tgt_name in ref_delta:
                    delta = delta @ ref_delta[tgt_name].T
                if delta_scale and tgt_name in delta_scale:
                    delta = _scale_delta(delta, delta_scale[tgt_name])
                desired = delta @ W_tgt_rest[j][:3, :3]
            else:
                rest_local = np.linalg.inv(W_tgt_rest[p][:3, :3]) @ \
                    W_tgt_rest[j][:3, :3] if p is not None else W_tgt_rest[j][:3, :3]
                desired = parent_world @ rest_local
            desired_world[j] = desired
            if j in rot_out:
                q = G.matq(parent_world.T @ desired)  # orthonormal: inv == T
                if rot_out[j] and np.dot(rot_out[j][-1], q) < 0:
                    q = -q
                rot_out[j].append(q)
        hips_ref = ref_hips_pos if ref_hips_pos is not None else src_hips_rest_pos
        dpos = (W_src[src_hips][:3, 3] - hips_ref) * scale
        hips_trans.append(hips_rest_trans + dpos)
    channels = {j: {"rotation": np.array(v)} for j, v in rot_out.items()}
    channels[hips_idx]["translation"] = np.array(hips_trans)
    return times, channels
