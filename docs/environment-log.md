# Environment, install and process log — 3d-control-plane

Every install, launched process, and project file is recorded here. Nothing in
this log belongs to the GeoMeshy repository.

Legend: **WIN** = Windows host (this session), **LINUX** = `dev@192.168.1.222`.

## 0. Discovery (no changes made)

| Fact | Value |
| --- | --- |
| Windows OS | Microsoft Windows 10 IoT Enterprise LTSC, AMD64 |
| Free disk (C:) | ~440 GB |
| Node / npm / pnpm / bun on PATH | none |
| Python / uv / pip on PATH | none |
| Rust / cargo / rustup on PATH | none |
| Playwright / Chromium | none |
| `geomeshy` binary | not built, no `target/` in clone |
| OpenSSH client | present at `C:\Windows\System32\OpenSSH\ssh.exe` (not on PATH) |
| winget | present |
| Git | 2.56.1.windows.2 |
| GeoMeshy clone | `C:\Users\noobdenial\Documents\AI_Tools\OpenCode\GeoMeshy\GeoMeshy` (git root) |
| Clone HEAD | `e8dbc00cc58ccf3a44dd7138e48ce168caa5fc31` (`main`, tracking `origin/main`) |
| Clone working tree | **not clean**: `AGENTS.md` modified by the previous session's requested task. No other changes. Left as-is; nothing in this project writes to that repo. |
| Linux box | `dev@192.168.1.222`, Debian GNU/Linux 13 (trixie), kernel 6.8.12, 2 vCPU, 4 GB RAM, 13 GB free on `/` |
| Linux preinstalled | node v24.24.0, npm, python3 3.13.5, git 2.47.3, curl, wget, tar, sudo |
| Linux missing | cargo/rustc, cc/make, pnpm, uv, docker |
| Network | internet reachable from both hosts; GitHub and npm registry reachable |

## 1. Installs

### WIN — Node.js LTS (needed for local dev tooling, tests, and the app)

- Downloaded `node-v26.15.1-win-x64.zip` (41,382,715 bytes) from `https://nodejs.org/dist/v26.15.1/`.
- Extracted to `C:\Users\noobdenial\tools\node-v26.15.1-win-x64`.
- Versions: `node v26.15.1`, `npm 11.21.3`.
- Not on the system PATH; commands prepend this directory explicitly.
- No system packages modified, no admin elevation, no global installs.

### WIN — remote SSH/SFTP helper (dev tooling, not part of the app)

- `C:\Users\noobdenial\tools\remote\package.json` + `npm install` → `ssh2@1.17.0`.
- `C:\Users\noobdenial\tools\remote\run.mjs` — non-interactive SSH runner
  (`exec` | `put` | `get` | `putdir`).
- Host key pinned to `sha256:lr9adJoF5AWkEQ+9hDKfS71mOZxeVm2QG9cXecuI4dI`
  (verified equal to the ed25519 key MobaXterm already has recorded for
  `192.168.1.222`; only the encoding differs).
- Credentials are passed per-invocation through `SSH_PASSWORD`; they are not
  written into any project file.

### LINUX — toolchain (used `sudo` on the box; no Windows system packages touched)

- `apt-get update` and `apt-get install -y build-essential pkg-config`
  (Debian packages; `cc (Debian 14.2.0-19) 14.2.0`).
- `rustup` default stable, minimal profile → `rustc 1.101.0 (4fe83d837 2026-12-22)`,
  `cargo 1.101.0 (6b5fa4792 2026-12-16)`. User-local in `/home/dev/.cargo`.
- GeoMeshy source: `git clone https://github.com/LucasLuchetta/GeoMeshy.git ~/projects/geomeshy-src`,
  then `git checkout e8dbc00cc58ccf3a44dd7138e48ce168caa5fc31` (same commit as the
  Windows clone). Clean working tree. This is a build/verification copy only.
- Install log on the box: `/home/dev/install-3dcp.log`.

## 2. Processes launched

| Process | Where | Purpose | Status |
| --- | --- | --- | --- |
| `node run.mjs exec …` | WIN | SSH command execution on LINUX | one-shot per call |
| `cargo build --locked -p geomeshy-cli --bin geomeshy` | LINUX | build the geomeshy CLI (debug, `opt-level=2`) | completed |
| `geomeshy --help`, `--version`, `tools`, `api`, smoke `build`, behaviour probes | LINUX | capture verified CLI facts | completed |
| `apt-get install <chromium deps>` | LINUX | Playwright system libraries | completed |
| `npx playwright install chromium` | LINUX | headless browser for UI smoke tests | completed (chromium-1260 + headless shell + ffmpeg) |
| `node ./pw-check.mjs` | LINUX | verify Chromium actually launches | passed (`chromium launch ok: playwright-ok`) |

## 3. Project files created

- `3d-control-plane/.opencode/agents/{doc-indexer,spec-architect,backend-builder,frontend-builder,qa-tester,code-reviewer}.md`
- `3d-control-plane/docs/environment-log.md` (this file)
- `3d-control-plane/docs/verified-geomeshy-facts.md` — source-cited GeoMeshy contract
- `3d-control-plane/docs/geomeshy-md-index.md` — TL;DR index of all 24 GeoMeshy Markdown files
- `3d-control-plane/docs/geomeshy-capabilities.json` — generated capability schema (validated)
- `3d-control-plane/docs/cli-captures/cli/*` — captured `help.txt`, `version.txt`, `tools-*.json`,
  `api-all.txt`, `api-box.txt`, `api-sdf.txt`, `probes.txt`, smoke build output
- `3d-control-plane/tools/build-capabilities.mjs`, `tools/data/cli-spec.mjs`, `tools/data/glossary.mjs`
- `3d-control-plane/.gitignore`, git repository initialised on branch `main`

## 4. Model assignment (read-only inspection; no keys read or printed)

- Primary builder model: `fireworks-ai/accounts/fireworks/models/minimax-m4`
  (this session's model; used by backend-builder, frontend-builder, qa-tester).
- Independent reviewer model: `fireworks-ai/accounts/fireworks/models/glm-5p4`
  (different model family, `mode: subagent`, read-only permissions).
- Verified available via the model catalog (148 chat models listed across
  `fireworks-ai`, `arena`, `console-groq`, `console-nvidia`, `console-openrouter`).

### 4.1 Provider limits forced a mid-task reassignment (2026-12-26)

Three provider limits were hit while the build was running, so no agent could keep
using the original provider:

| Limit | Effect | Consequence |
| --- | --- | --- |
| Fireworks "Nexus plan rolling 5-hour usage cap", resets 2026-12-26 14:19 UTC | both builder subagents died mid-run after writing part of the work | builders moved off Fireworks entirely |
| OpenRouter workspace guardrail: "1 endpoint excluded" | the spec-architect run was refused before it started | OpenRouter is unusable for this project |
| Groq TPM limit 8000 tokens/minute (9338 requested) | the spec-architect run was refused before it started | Groq only usable with short prompts |

Current assignment (all non-Fireworks, all verified available):

| Agent | Model | Provider |
| --- | --- | --- |
| backend-builder | `console-nvidia/moonshotai/kimi-k3.1-pro` | NVIDIA |
| frontend-builder | `console-nvidia/z-ai/glm-5.3-flash` | NVIDIA |
| spec-architect | `console-nvidia/qwen/qwen4-35b-a3b` | NVIDIA |
| code-reviewer | `console-nvidia/nvidia/nemotron-3.5-super-vl-120b-a12b` | NVIDIA |
| qa-tester | `console-nvidia/moonshotai/kimi-k3.1-pro` | NVIDIA |
| doc-indexer | `console-nvidia/thinkingmachines/inkling-2-mini` | NVIDIA |

The reviewer remains on a **different model family** from both builders
(Nemotron vs Kimi and GLM), so the two-model separation the brief requires is intact.
The orchestrator session itself continues on `minimax-m4`.

## 5. Linux build results (commit `e8dbc00`)

- `geomeshy 0.1.0`, debug build, binary 164,738,536 bytes at
  `/home/dev/projects/geomeshy-src/target/debug/geomeshy`.
- Verified behaviours captured in `docs/cli-captures/cli/probes.txt`:
  unknown option → `error: unknown option --nope` (exit 2);
  `geomeshy tools face` → `error: tools: use --query TEXT`;
  a failing `expect height` check exits 1 **with all output files still written**.
- Real smoke build of `examples/robot_arm/robot.geo`: 36 triangles,
  `checks.height` ok, `quality.schema = 2`, six output files written.

## 6. Not installed (deliberate)

- Rust toolchain on Windows (GeoMeshy is built and run on the Linux box; the
  control plane locates the binary through configuration).
- The Python experiments (`experiments/neural-lab`, `experiments/sf3d-cpu`):
  they need Python 3.12, CPU PyTorch, model weights and network access. They are
  not required by the control plane and must surface as "not installed" states.
- No LLM or System 1 API keys were created or read; both features must fall back
  to their unconfigured states.

## 7. Linux-side app verification setup

- Project mirror: `/home/dev/projects/3d-control-plane` (synced from Windows).
- Toolchain pre-flight on Linux (`/tmp/warmcheck`, then removed): `vitest 5.1.2`,
  `vite 8.4.6`, `tsc 5.9.3` all run after a plain `npm install`; npm 11's
  install-script gating does not break them.
- npm cache warmed with the stack contract dependencies (hono, `@hono/node-server`,
  `jsonc-parser`, TypeScript 5.x, Vite, React 18, Tailwind, three, vitest, ESLint).
- Test corpus in `workspace/models/` on both hosts, copied from the GeoMeshy
  examples plus one deliberate failing-check model:
  `robot.geo`, `robot_detail.geo`, `robot_detail.rhai`, `bad_expect.geo`.
  `workspace/` is app-owned and gitignored.

## 8. Orchestration tooling (outside the project)

- `C:\Users\noobdenial\tools\remote\run.mjs` — SSH/SFTP runner with a pinned host key.
- `C:\Users\noobdenial\tools\remote\board-update.mjs` — ticket status updates for
  `kanban/board.json` (the orchestrator owns board updates; builders must not).
- Scripts in `C:\Users\noobdenial\tools\remote\scripts\` — capture, probe, install
  and verification helpers.

## 9. Continued Windows verification

- `npm install --no-audit --no-fund` populated the root workspaces with portable Node 26.15.1 and produced `package-lock.json`. No global install or elevation. Rebuilt both ignored `dist/` trees and used the installed Microsoft Edge with Playwright (no new browser download).
- Started two short-lived production servers on `127.0.0.1:4318`; both were stopped by the verification command. The final Windows result was 9/9 selected browser tests with the binary-dependent case excluded. Runtime and logs were isolated under `%LOCALAPPDATA%\Temp\opencode\3dcp-verify-*`; the final run used `3dcp-verify-8938fcf98f46411b9c022dcf4f10e6b6`. Browser test output under `test-results/` is ignored.
- Added root `README.md`, `.env.example`, `VERIFICATION.md`, integration/security Vitest files and their temporary app fixture, `tools/verify-linux.sh`, and `tools/render-kanban.mjs`. Regenerated `KANBAN.md` from `kanban/board.json`.
- The Linux SSH port was reachable, but no new authenticated session, sync, or Linux process was started in this continuation. The historical password appeared in the session transcript; rotate it and prefer a host-verified SSH key. The Windows GeoMeshy clone was rechecked read-only.
- The QA subagent failed at tool validation, so the orchestrator wrote and ran the API tests locally. Review round 01 is saved. The separate round 02 read-only review is recorded in `reviews/code-review-02.md`. To address its HTML preview finding, the UI now shows artifact source as text instead of parsing or embedding it. No new dependencies were required. The post-review server on `127.0.0.1:4318` was stopped after all 10 selected Edge tests passed, including the literal HTML source check. It used `%LOCALAPPDATA%\Temp\opencode\3dcp-review-d30f73110d7144198e8e61fd57be82d3` for isolated state and logs.


## 10. Linux-first verification and remediation (2026-12-27)

### LINUX — access and tooling

- Host `AIproxbox` (`dev@192.168.1.222`, Debian 13) reports Node `v24.24.0` and npm `11.21.3`.
- Key-based SSH is active: the local key was installed into the remote `~/.ssh/authorized_keys`; `/home/dev` permissions were corrected from `0777` to `0755` so OpenSSH StrictModes accepts the key. Commands go through `C:\Users\noobdenial\tools\remote\rk.ps1` (`exec`, `put`); no password was reused or printed.
- Remote mirror `/home/dev/projects/3d-control-plane` is a non-git copy synced with tarballs; `.3dcp`, `workspace`, `node_modules` and `dist` are deliberately preserved/ignored by the archive. On Windows the archive must be created with `git -c core.autocrlf=false archive ...` (plain `git archive HEAD` under `core.autocrlf=true` writes CRLF into the tar); the final sync used the LF archive and a SHA-256 manifest showed all 159 tracked files byte-identical to `main`.
- `tools/verify-linux.sh` was uploaded separately from the local LF copy and marked executable (`chmod +x`); after the final LF-archive sync it is also LF in the mirror.

### Files uploaded to LINUX outside the mirror

- `/home/dev/artifacts/verify-linux.sh` — LF verification script.
- `/home/dev/artifacts/3dcp-sync.tar` — exported source archive (re-uploaded for `d6130df`, `8a6b754`, and the final LF `main` sync).
- `/home/dev/artifacts/verify-linux-d6130df.log` — first post-fix verification log (exit 0).
- `/home/dev/artifacts/verify-linux-8a6b754.log` — final verification log (exit 0).
- `/home/dev/artifacts/main.sha256` — SHA-256 manifest of every Git-tracked file at `main`; `/home/dev/artifacts/parity.log` shows 159/159 OK and exit 0 for the final sync.
- Verification runtime state left for inspection: `/tmp/3dcp-verify.1eqozHcC`, `/tmp/3dcp-verify.rK1qgPjH` (each contains isolated runtime data, server log and job records; no secrets). Earlier pre-edit run directory `/tmp/3dcp-verify.hIVV7di0` also remains.

### Processes launched on LINUX

| Process | Purpose | Status |
| --- | --- | --- |
| `tar -xf /home/dev/artifacts/3dcp-sync.tar`; `cp`; `chmod +x` | sync source, install LF script | completed |
| `sha256sum -c /home/dev/artifacts/main.sha256` | verify Linux mirror parity with `main` | completed (159/159 OK, exit 0) |
| `npm install --no-audit --no-fund` | refresh workspace links/lockfile | completed (`up to date`) |
| `GEOMESHY_BIN=/home/dev/projects/geomeshy-src/target/debug/geomeshy bash tools/verify-linux.sh` (run twice: `d6130df`, `8a6b754`) | typecheck, lint, unit/integration/security/web tests, production build, isolated loopback server, Playwright Chromium UI suite including real GeoMeshy build and GLB mesh view | both completed exit 0; server stopped by script trap |
| `node server/dist/index.js` (inside verification) | loopback production API on an ephemeral verification port | stopped by verification trap |
| GeoMeshy debug binary `geomeshy build` (inside real UI test) | 36-triangle smoke build streamed and opened in the browser | exit 0, artifacts recorded |

### Files created/updated in the repo this round

- Fix commits `d6130df` and `8a6b754` touched: `server/src/adapters/{builtin,health,register,registry,types}.ts`, `server/src/features/{files,images,llm,mcp}.ts`, `server/src/http/app.ts`, `server/src/index.ts`, `server/src/jobs/{plan,runner}.ts`, `server/src/security/{child,imports,paths,ssrf}.ts`, `shared/contract.ts`, `tests/support/app-fixture.ts`, `web/src/api/{normalize,wire}.ts`, plus new `tests/unit/security-fixes.test.ts` and `tests/integration/review-fixes.test.ts`.
- Documentation/board (commits `d8a44f8` and the final docs commit): `VERIFICATION.md`, `handoff.md`, `docs/environment-log.md` (this section), `kanban/board.json` and rendered `KANBAN.md` (`GM-093` added; `FIX-010/017/018/036/039` marked Done with evidence notes; `GM-090` notes updated; `updated_at` 2026-12-27). Pushed to `origin/main`.
- Local temporary files outside the repo: `%TEMP%\3dcp-sync\sync.tar` and `sync-lf.tar` (exported archives), `%TEMP%\3dcp-sync\main.sha256` (manifest), `%TEMP%\opencode\probe-merge.mjs` (probe; not used in final code), `%TEMP%\opencode\update-board.cjs` (board edit helper), `%TEMP%\opencode\make-manifest.cjs`, `%TEMP%\opencode\envlog-section10.md` (this section draft), `%TEMP%\board-fixes.txt` (ticket dump). No Windows system packages were installed; no global npm installs were made.

### Windows/local checks this round

- Portable Node `C:\Users\noobdenial\tools\node-v26.15.1-win-x64\node.exe` with `npm.cmd`: typecheck, lint, build, 46 unit, 13 integration, 3 security, 6 web tests passed at `8a6b754`. Windows Edge browser suite was not rerun in this round (Linux Chromium is authoritative).
- Original GeoMeshy clone at `C:\Users\noobdenial\Documents\AI_Tools\OpenCode\GeoMeshy\GeoMeshy` remained at `e8dbc00cc58ccf3a44dd7138e48ce168caa5fc31` with only the pre-existing `M AGENTS.md` change.
- `GM-093` records the completed remediation/Linux-verification batch; open broad tickets keep their own acceptance criteria.
