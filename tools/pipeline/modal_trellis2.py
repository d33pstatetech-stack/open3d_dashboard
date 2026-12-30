"""TRELLIS.2 image->GLB on Modal, headless ComfyUI (native core nodes).

No web endpoint: invoked via `modal run`, GLB bytes returned to caller.
Weights on Modal Volume `trellis2-models`, downloaded once from Comfy-Org HF repos
(all ungated): trellis_2_bf16 (10.34GB), shape/texture VAEs, DINOv3, BiRefNet.

Usage:
  modal run modal_trellis2.py::download_models
  modal run modal_trellis2.py --image input/reference_1024.jpg --out trench_mouse_trellis2_raw.glb
"""
import modal

MODELS_DIR = "/mnt/trellis2-models"
COMFY = "/root/comfy/ComfyUI"
COMFY_MODELS = COMFY + "/models"

image = (
    modal.Image.debian_slim(python_version="3.11")
    .apt_install("git", "ffmpeg", "libgl1", "libglib2.0-0")
    .run_commands(
        "git clone --depth 1 https://github.com/Comfy-Org/ComfyUI " + COMFY,
        "pip install -r " + COMFY + "/requirements.txt",
        "pip install huggingface_hub requests",
    )
)

app = modal.App("trellis2-asset", image=image)
volume = modal.Volume.from_name("trellis2-models", create_if_missing=True)

JOBS = [
    ("Comfy-Org/TRELLIS.2", "diffusion_models/trellis_2_bf16.safetensors"),
    ("Comfy-Org/TRELLIS.2", "vae/trellis_2_shape_vae_bf16.safetensors"),
    ("Comfy-Org/TRELLIS.2", "vae/trellis_2_texture_vae_bf16.safetensors"),
    ("Comfy-Org/Pixal3D", "clip_vision/dino_v3_L_naf_fp32.safetensors"),
    ("Comfy-Org/BiRefNet", "background_removal/birefnet.safetensors"),
]


@app.function(volumes={MODELS_DIR: volume}, timeout=3600)
def download_models():
    import os
    from huggingface_hub import hf_hub_download

    for repo, remote in JOBS:
        dest = os.path.join(MODELS_DIR, remote)
        if os.path.exists(dest):
            print("skip", dest)
            continue
        os.makedirs(os.path.dirname(dest), exist_ok=True)
        print("downloading", repo, remote, flush=True)
        got = hf_hub_download(repo_id=repo, filename=remote,
                              local_dir=os.path.dirname(dest))
        if got != dest:
            os.replace(got, dest)
        volume.commit()
        print("done", dest, round(os.path.getsize(dest) / 1e9, 2), "GB", flush=True)
    print("all models in place")


@app.function(gpu="L40S", volumes={MODELS_DIR: volume}, timeout=1800)
def generate(image_bytes: bytes, workflow: dict) -> bytes:
    import os, shutil, subprocess, time, json
    import requests

    for sub in ("diffusion_models", "vae", "clip_vision", "background_removal"):
        link = os.path.join(COMFY_MODELS, sub)
        target = os.path.join(MODELS_DIR, sub)
        os.makedirs(target, exist_ok=True)
        if os.path.islink(link):
            os.unlink(link)
        elif os.path.isdir(link):
            shutil.rmtree(link)
        os.symlink(target, link)

    os.makedirs(os.path.join(COMFY, "input"), exist_ok=True)
    with open(os.path.join(COMFY, "input", "input.png"), "wb") as f:
        f.write(image_bytes)

    proc = subprocess.Popen(
        ["python", "main.py", "--listen", "127.0.0.1", "--port", "8188"],
        cwd=COMFY, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
    base = "http://127.0.0.1:8188"
    t0 = time.time()
    while time.time() - t0 < 600:
        try:
            if requests.get(base + "/system_stats", timeout=5).ok:
                break
        except Exception:
            time.sleep(3)
    else:
        raise RuntimeError("ComfyUI did not start")
    print("comfy up in", round(time.time() - t0, 1), "s", flush=True)

    r = requests.post(base + "/prompt", json={"prompt": workflow}, timeout=60)
    print("prompt status", r.status_code, r.text[:500], flush=True)
    r.raise_for_status()
    pid = r.json()["prompt_id"]

    while time.time() - t0 < 1500:
        h = requests.get(f"{base}/history/{pid}", timeout=30).json()
        if pid in h:
            entry = h[pid]
            status = entry.get("status", {})
            print("history status", status, flush=True)
            if status.get("status_str") == "error":
                raise RuntimeError(json.dumps(entry)[:4000])
            # find GLB in outputs
            for node_out in entry.get("outputs", {}).values():
                for key, vals in node_out.items():
                    if isinstance(vals, list):
                        for v in vals:
                            if isinstance(v, dict) and str(v.get("filename", "")).endswith(".glb"):
                                p = os.path.join(COMFY, "output",
                                                 v.get("subfolder", ""), v["filename"])
                                print("GLB", p, os.path.getsize(p), flush=True)
                                with open(p, "rb") as f:
                                    return f.read()
            # fallback: scan output dir
            for root, _, files in os.walk(os.path.join(COMFY, "output")):
                for fn in files:
                    if fn.endswith(".glb"):
                        p = os.path.join(root, fn)
                        print("GLB(scan)", p, os.path.getsize(p), flush=True)
                        with open(p, "rb") as f:
                            return f.read()
            raise RuntimeError("completed but no GLB: " + json.dumps(entry)[:2000])
        time.sleep(5)
    raise TimeoutError("generation timed out")


@app.local_entrypoint()
def main(image: str = "input/reference_1024.jpg",
         out: str = "trench_mouse_trellis2_raw.glb",
         workflow_path: str = "workflow_api.json",
         seed: int = 42, texture_size: int = 2048, decimate: int = 200000):
    import json, time
    wf = json.load(open(workflow_path))
    for node in wf.values():
        if node["class_type"] == "KSampler":
            node["inputs"]["seed"] = seed
        if node["class_type"] == "BakeTextureFromVoxel":
            node["inputs"]["texture_size"] = texture_size
        if node["class_type"] == "UnwrapMesh":
            node["inputs"]["resolution"] = texture_size
        if node["class_type"] == "DecimateMesh":
            node["inputs"]["target_face_count"] = decimate
    t0 = time.time()
    glb = generate.remote(open(image, "rb").read(), wf)
    open(out, "wb").write(glb)
    print(f"saved {out} {len(glb)/1e6:.1f} MB in {time.time()-t0:.0f}s")
