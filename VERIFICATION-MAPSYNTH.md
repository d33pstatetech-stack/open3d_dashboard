# VERIFICATION-MAPSYNTH

## Builder and reviewer models

- Backend builder: `console-groq/openai/gpt-oss-120b`
- Frontend builder: `arena/arena-auto`
- Spec architect: `console-nvidia/qwen/qwen4-35b-a3b`
- Independent reviewer: `console-nvidia/nvidia/nemotron-3.5-lightning-30b-a3b`
- QA verification: performed in this session on the Windows host

## Exact commands and results

| Command | Result |
| --- | --- |
| `git -C "C:\Users\noobdenial\Documents\AI_Tools\OpenCode\GeoMeshy\Mapsynth" status --porcelain` | Pass - empty |
| `git -C "C:\Users\noobdenial\Documents\AI_Tools\OpenCode\GeoMeshy\GeoMeshy" status --porcelain` | Pass - only pre-existing ` M AGENTS.md` |
| `npm.cmd run typecheck` | Pass - server and web TypeScript compile |
| `npm.cmd run build` | Pass - server build and Vite production build |
| `npm.cmd run test:unit` | Pass - 46/46 |
| `npm.cmd run test:integration` | Pass - 13/13 |
| `npm.cmd run test:security` | Pass - 3/3 |
| `npm.cmd run test:ui` (Playwright smoke) | Not run - requires a live server and browser; no MapSynth-specific smoke was added in this pass |

## Remote MapSynth verification

Built on `dev@192.168.1.222`:

```sh
cd /home/dev/projects/mapsynth-src
cargo build --release --bins --examples
```

Result: pass (`EXIT=0`).

Smoke outputs verified:

```sh
target/release/mapsynth list
target/release/mapsynth gen --size 256 --out /home/dev/artifacts/ms-smoke/gen
target/release/mapsynth preset pine_bark --size 256 --out /home/dev/artifacts/ms-smoke/preset
target/release/mapsynth preset cobblestone_square --size 256 --stack --out /home/dev/artifacts/ms-smoke/stack
target/release/mapsynth oracle cobblestone_square --size 256 --out /home/dev/artifacts/ms-smoke/oracle
target/release/mapsynth relief3d cobblestone_square --size 256 --width 320 --out /home/dev/artifacts/ms-smoke/relief
target/release/mapsynth cards pine_bark --size 256 --out /home/dev/artifacts/ms-smoke/cards
target/release/mapsynth fit --refs ... --scan bark_willow --engine bark --size-m 1.2 --name smoke_bark --passes 0 --from pine_bark --out ...
target/release/mapsynth ab --size 256 --refs ... --out ...
target/release/mapsynth marks --refs ... --scan bark_willow --preset pine_bark --radius 12
```

Observed outputs included `_diff`, `_nor_gl`, `_rough`, `_disp`, stack extras, `_id.png`, `_sdf.png`, `ab_*.png`, `*.md`, grazing/wrap images, relief sheet, cards sheet, and oracle tables.

## GPU test result

Skipped: no GPU is available on the Linux host (`lspci` absent). The CPU default path was used. WGSL/GPU examples were not executed.

## Library-only gaps

The read-only Library/Shader Reference inspector exposes 10 WGSL entries. Five additional shader files are internal and intentionally have no library entry: `knit.wgsl`, `horizon_bake.wgsl`, `trace_bake.wgsl`, `trace_mips.wgsl`, and `trace_squeeze.wgsl`.

## Exact launch command

Development:

```powershell
$env:PATH = 'C:\Users\noobdenial\tools\node-v26.15.1-win-x64;' + $env:PATH
npm.cmd run dev:server
npm.cmd run dev
```

Production:

```powershell
$env:PATH = 'C:\Users\noobdenial\tools\node-v26.15.1-win-x64;' + $env:PATH
npm.cmd run build
npm.cmd start
```

With MapSynth configured:

```powershell
$env:MAPSYNTH_BIN = 'C:\path\to\mapsynth.exe'
$env:MAPSYNTH_REPO_PATH = 'C:\Users\noobdenial\Documents\AI_Tools\OpenCode\GeoMeshy\Mapsynth'
$env:MAPSYNTH_OUT_DIR = 'C:\path\to\mapsynth-outputs'
$env:MAPSYNTH_ALLOW_CRATE_WRITES = '0'
npm.cmd start
```