"""UniRig auto-rig on Modal (headless, no web endpoint).
Usage: modal run modal_unirig.py --image trench_mouse_game.glb --out trench_mouse_rigged.glb
"""
import modal

image = (
    modal.Image.debian_slim(python_version="3.11")
    .apt_install("git", "libgl1", "libglib2.0-0", "libx11-6", "libxrender1",
                 "libxi6", "libxkbcommon0", "libegl1", "libosmesa6", "libsm6", "libxext6", "libusb-1.0-0", "libxfixes3", "libxrandr2", "libxcursor1", "libxinerama1")
    .run_commands(
        "git clone --depth 1 https://github.com/VAST-AI-Research/UniRig /root/UniRig",
        "pip install torch==2.5.1 torchvision==0.20.1 --index-url https://download.pytorch.org/whl/cu124",
        "pip install transformers==4.51.3 python-box einops omegaconf pytorch_lightning lightning addict timm fast-simplification bpy==4.2 trimesh open3d pyrender huggingface_hub wandb numpy==1.26.4",
        "pip install spconv-cu124",
        "pip install torch_scatter torch_cluster -f https://data.pyg.org/whl/torch-2.5.0+cu124.html --no-cache-dir",
        "pip install https://github.com/Dao-AILab/flash-attention/releases/download/v2.7.4.post1/flash_attn-2.7.4.post1+cu12torch2.5cxx11abiFALSE-cp311-cp311-linux_x86_64.whl",
    )
    .env({"HF_HOME": "/mnt/unirig-cache", "PYOPENGL_PLATFORM": "egl"})
)
app = modal.App("unirig-asset", image=image)
volume = modal.Volume.from_name("unirig-cache", create_if_missing=True)


@app.function(gpu="L40S", volumes={"/mnt/unirig-cache": volume}, timeout=3600)
def rig(glb_bytes: bytes) -> bytes:
    import os, subprocess, time
    os.makedirs("/root/work", exist_ok=True)
    open("/root/work/input.glb", "wb").write(glb_bytes)

    def run(cmd):
        t0 = time.time()
        print("+", cmd, flush=True)
        p = subprocess.run(cmd, shell=True, cwd="/root/UniRig",
                           capture_output=True, text=True)
        print(p.stdout[-3000:], flush=True)
        print(p.stderr[-3000:], flush=True)
        print(f"exit={p.returncode} {time.time()-t0:.0f}s", flush=True)
        if p.returncode != 0:
            raise RuntimeError(f"failed: {cmd}\n{p.stderr[-2000:]}")

    run("bash launch/inference/generate_skeleton.sh --input /root/work/input.glb "
        "--output /root/work/skeleton.fbx --seed 42")
    run("bash launch/inference/generate_skin.sh --input /root/work/skeleton.fbx "
        "--output /root/work/skin.fbx --seed 42")
    run("bash launch/inference/merge.sh --source /root/work/skin.fbx "
        "--target /root/work/input.glb --output /root/work/rigged.glb")
    volume.commit()
    data = open("/root/work/rigged.glb", "rb").read()
    print("rigged bytes", len(data), flush=True)
    return data


@app.local_entrypoint()
def main(image: str = "trench_mouse_game.glb", out: str = "trench_mouse_rigged.glb"):
    import time
    t0 = time.time()
    data = rig.remote(open(image, "rb").read())
    open(out, "wb").write(data)
    print(f"saved {out} {len(data)/1e6:.1f} MB in {time.time()-t0:.0f}s")
