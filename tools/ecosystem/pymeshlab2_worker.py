#!/usr/bin/env python3
"""Headless pymeshlab2 repair/decimate worker (eco-03, CNF-006).
Invoked shell:false with parameterized argv. Requires pymeshlab2 installed
in the interpreter named by PYMESHLAB2_PYTHON (release wheel, not PyPI)."""
import argparse, sys
def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--input", required=True); ap.add_argument("--output", required=True)
    ap.add_argument("--hole-fill", default="false"); ap.add_argument("--repair-nonmanifold", default="true")
    ap.add_argument("--decimate-ratio", type=float, default=1.0)
    a = ap.parse_args()
    try:
        import pymeshlab2 as ml  # type: ignore
    except ImportError:
        print("pymeshlab2 not installed in this interpreter (see CONFLICTS.md#CNF-006)", file=sys.stderr); return 2
    ms = ml.MeshSet(); ms.load_new_mesh(a.input)
    if a.repair_nonmanifold == "true":
        for name in ("meshing_repair_non_manifold_edges", "meshing_repair_non_manifold_vertices"):
            try: ms.apply_filter(name)
            except Exception as e:
                print(f"{name}: {e}", file=sys.stderr); return 3
    if a.hole_fill == "true":
        ms.apply_filter("meshing_close_holes")
    if a.decimate_ratio < 1.0:
        ms.apply_filter("meshing_decimation_quadric_edge_collapse", targetperc=a.decimate_ratio)
    ms.save_current_mesh(a.output)
    print(f"wrote {a.output}")
    return 0
if __name__ == "__main__":
    raise SystemExit(main())
