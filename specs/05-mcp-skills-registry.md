# 05 — MCP servers, agent skills, tools and OpenCode V2 export

Sources: `[OC-SCHEMA]` (`https://opencode.ai/config.json`, fetched 2026-12-26) and
`[OC-PERMS]` / `[OC-MCP]` (OpenCode docs, fetched 2026-12-26). GeoMeshy MCP facts come
from `[VF §4]`.

## 1. What the registry stores

Four collections, all app-owned JSON under `.3dcp/registry/`:

| Collection | File | Purpose |
| --- | --- | --- |
| MCP servers | `mcp-servers.json` | Connection definitions, health, export state |
| Agent skills | `skills.json` | Skill folders/URLs the user wants OpenCode to discover |
| Tools (permission targets) | `tools.json` | The catalogue of `action`/`resource` targets the permissions editor can reference |
| Permissions | `permissions.json` | The **ordered** rule array exported as top-level `permissions` |

Default scope is **project-local**: the registry is app state, and the default export
target is the project `opencode.jsonc`. Nothing is ever written to the global OpenCode
config without an explicit, acknowledged, diff-previewed action (§6).

## 2. MCP server entries

### 2.1 Local server (V2)

```jsonc
{
  "type": "local",                                  // required
  "command": ["geomeshy", "mcp", "--workspace", "/abs/root"],  // required, array
  "cwd": "/abs/root",                               // optional; relative resolves from the workspace
  "environment": { "GEOMESHY_BROWSER": "{env:GEOMESHY_BROWSER}" }, // optional string map
  "disabled": true,                                 // optional; default false
  "codemode": true,                                 // optional; default true (false exposes tools on the native tool list)
  "timeout": { "startup": 30000, "catalog": 30000, "execution": 960000 }, // optional per-server overrides
  "protocol": "legacy",                             // optional; auto (default) | legacy | 2026-07-28
  "pool": false                                     // optional; local default false
}
```

### 2.2 Remote server (V2)

```jsonc
{
  "type": "remote",                                 // required
  "url": "https://mcp.example.com/mcp",             // required, absolute Streamable HTTP endpoint
  "headers": { "CONTEXT7_API_KEY": "{env:CONTEXT7_API_KEY}" }, // optional
  "oauth": false,                                   // optional: settings object, or false to disable auto-detection
  "disabled": false,
  "codemode": true,
  "timeout": { "catalog": 60000 },
  "protocol": "auto",
  "pool": true                                      // optional; remote default true
}
```

### 2.3 Hard rules

| Rule | Detail |
| --- | --- |
| Namespacing | Servers live under `mcp.servers.<name>`. V2 does **not** place server names directly under `mcp` `[OC-MCP]`. |
| Never `enabled` | Use `disabled` only. The schema's legacy (non-encoded) server shape uses `enabled` and a scalar `timeout`; the control plane must never emit either `[OC-SCHEMA]` `[OC-MCP]`. |
| `protocol` | `auto` (default) probes `server/discover` for `2026-07-28` and falls back to legacy, including when a remote server answers the probe with HTTP 5xx. `legacy` sends `initialize` and speaks revisions up to `2025-11-25`. `2026-07-28` requires that revision and fails against older servers. Probing an **older local server adds a short-lived extra process and can wait up to the startup timeout** when it ignores unknown requests — so set `legacy` on servers known to predate `2026-07-28` `[OC-MCP]`. |
| `timeout` | Positive integer milliseconds, an object of `{startup, catalog, execution}`. `mcp.timeout` defaults: startup 30 s, catalog 30 s, execution 12 h; a server's timeout object overrides matching defaults. OpenCode waits at most 2 s from the start of each server's setup before letting a request proceed without its tools `[OC-MCP]`. |
| `pool` | Local servers run once per directory unless `pool: true`; remote servers with identical settings share one connection unless `pool: false`. Only `2026-07-28` connections are shared; a server answering an older revision, or set to `legacy`, keeps one connection per directory. Sharing requires matching URL/headers/OAuth/account (remote) or command/cwd/environment (local), plus timeouts and protocol; sign-ins are stored per name; a local server is shared only between directories on the same machine and cross-project sharing needs a fixed `cwd` `[OC-MCP]`. |
| Whole-object override | A higher-precedence project config **replaces the entire server object** with the same name — every required field must be repeated in an override, and separate connections/accounts need different names `[OC-MCP]`. |
| Env substitution | Use `{env:NAME}`; `$NAME` is **not** expanded in JSON strings `[OC-MCP]`. |
| Names | OpenCode names a tool `<server>_<tool>`, replacing every character other than letters, digits, `_` and `-` with `_`; prompts become `/<server>:<prompt>` with the same normalization. MCP permission actions keep hyphens, so a server named `mcp-atlassian` matches `mcp-atlassian_*`, not `mcp_atlassian_*` `[OC-PERMS]` `[OC-MCP]`. |
| Secrets | Never write a literal secret into a config file. Headers/environment values must be `{env:NAME}` references; a value that looks like a raw credential blocks the export (§6.4). |

## 3. Agent skills

`Skill`: `{skill_id, name, description, source: "path"|"url", location, enabled, tags[]}`.

- OpenCode V2 discovers skills from folders; the top-level `skills` key accepts an **array
  of paths**, and also an object `{paths, urls}` which the schema marks deprecated — the
  exporter emits the array form only `[OC-SCHEMA]`.
- `location` for `source: "path"` must be an absolute directory inside an allowlisted root
  (or the app data dir); for `source: "url"` it must be `https://`.
- A skill's permission rule uses `action: "skill"` with `resource` = the **skill ID**
  `[OC-PERMS]`. The canonical "allow one, deny the rest" pattern is:
  `[{action:"skill",resource:"*",effect:"deny"},{action:"skill",resource:"<id>",effect:"allow"}]`
  (last match wins).
- The registry does not create or edit `SKILL.md` files; it only references them.

## 4. Tools catalogue (permission targets)

`ToolEntry`: `{tool_entry_id, kind: "builtin"|"mcp"|"skill"|"custom", action, resource_pattern, source_ref, label}`.

Built-in V2 actions and the resource each one matches `[OC-PERMS]`:

| `action` | `resource` |
| --- | --- |
| `read` | Location-relative internal path or canonical absolute external path |
| `edit` | Target path for `edit`, `write` and `patch` |
| `glob` | Requested glob pattern |
| `grep` | Requested regular expression (not the search path) |
| `shell` | Scanner-produced command string; compound commands may produce several |
| `subagent` | Target agent ID |
| `skill` | Skill ID |
| `question` | `*` |
| `webfetch` | Requested URL |
| `websearch` | Search query |
| `generate_image` | `providerID/modelID`, plus `#variant` when set |
| `external_directory` | Canonical external directory boundary, normally ending in `/*` |
| `<server>_<tool>` | `*` for that MCP tool (normalized names) |
| `opencode_list_mcp_resources` | MCP server name |
| `opencode_read_mcp_resource` | `<server>:<uri>` |
| `execute` | `*` — a deny removes Code Mode and lists its tools directly; nested tools still enforce their rules |

Notes: action names are free-form strings in V2 (plugins may define more), so an unknown
action is allowed but flagged. `doom_loop` and `lsp` are **not** current V2 Core actions
and must not be emitted. V1 names must never be emitted: use `permissions` (not
`permission`), `shell` (not `bash`), `subagent` (not `task`) `[OC-PERMS]`.

## 5. Permissions editor

### 5.1 Rule shape

```jsonc
"permissions": [
  { "action": "shell", "resource": "*", "effect": "ask" },
  { "action": "shell", "resource": "git status *", "effect": "allow" },
  { "action": "shell", "resource": "git push *", "effect": "deny" },
  { "action": "skill", "resource": "*", "effect": "deny" },
  { "action": "skill", "resource": "deep-research", "effect": "allow" }
]
```

All three fields are required strings; `effect` ∈ `allow | deny | ask` `[OC-SCHEMA]`.

### 5.2 Semantics the UI must teach and the simulator must implement

| Rule | Behaviour |
| --- | --- |
| Order | Ordered array; OpenCode "combines rules in order and uses the **last match**" `[OC-PERMS]`. The editor must make order editable (move up/down, drag) and must show "last match wins" next to the list. |
| Precedence | Lower-priority configuration is loaded first, global rules are appended next, agent rules last. Agent rules under `agents.<id>.permissions` are **appended** after global rules; they do not replace the global array. A custom subagent uses its own permissions, not a subset of its parent's. |
| No match | If no rule matches, OpenCode asks. |
| Wildcards | `*` = zero or more characters **including `/`; `?` = exactly one character; everything else is literal. The pattern matches the **entire** normalized value. Backslashes normalize to slashes; matching is case-insensitive on Windows. A shell pattern ending in `*` also matches the command without arguments (`git status *` matches `git status`). |
| Multi-resource | An operation may check several resources (e.g. a patch touching multiple files): any `deny` denies the operation; otherwise any `ask` asks; otherwise it is allowed. |
| Home expansion | For `external_directory`, `read` and `edit`, a leading `~`, `~/`, `$HOME` or `$HOME/` is expanded when configuration loads. Shell resources stay raw command text. |
| Defaults (read-only context) | Every agent starts with `[{action:"*",resource:"*",effect:"allow"},{read,"*.env",ask},{read,"*.env.*",ask},{read,"*.env.example",allow}]`; later global and agent rules override these. The editor shows this base policy as context and never writes it. |
| Policies | `policies[]` can hard-deny a check after rules and saved approvals run (turning `allow`/`ask` into `deny`) and never grants access. The control plane does not author policies in v1; it displays them if present in a target file. |
| Approvals | An `ask` resolution can be `once`, `always` (saves a project-scoped allow pattern — tools propose the pattern; skills and subagents propose their IDs) or `reject`. Saved approvals never override a configured `deny`. Shown as an explanation only. |

### 5.3 Validation (`POST /api/mcp/permissions/validate`)

Rejects: missing/empty `action`, `resource` or `effect`; `effect` outside the enum; V1
action names (`bash`, `task`) and the V1 `permission` key; `doom_loop`/`lsp`; a rule
whose `resource` contains a newline or NUL; an array longer than 512 entries. Warns
(does not reject): unknown action names, rules that can never match (shadowed by a later
identical rule), and a `deny` for `execute` (removes Code Mode).

### 5.4 Match simulator

The editor includes a simulator: input `action` + `resource` → returns the winning rule
index (last match), the effect, and the evaluated chain. It uses the wildcard semantics
above, normalized slashes, and case-insensitive matching on Windows.

## 6. Export to OpenCode V2 config

### 6.1 Targets

| Target | Default path | Requires |
| --- | --- | --- |
| `project` (**default**) | `OPENCODE_PROJECT_CONFIG`, default `./opencode.jsonc` at the 3d-control-plane workspace root | `confirm: true`, `expected_sha256` |
| `global` | `OPENCODE_GLOBAL_CONFIG`, else `~/.config/opencode/opencode.jsonc` | everything above **plus** `acknowledge_global_write: true` and a modal showing the full diff and the absolute path |

Global filename resolution: OpenCode docs use `opencode.jsonc`. On this host the
existing global file is `~/.config/opencode/opencode.json` (observed read-only). The
exporter must **target whichever file already exists** and must never create a second
config file. If both `opencode.json` and `opencode.jsonc` exist in the same directory the
export is **blocked** with `export_blocked` and `block_reason: "ambiguous_global_config"`
— precedence between the two names is **UNVERIFIED** (verify against OpenCode's config
precedence docs before allowing an automatic choice).

**The global config is never written silently, never as a side effect of another action,
and never without a diff preview that the user acknowledged.**

### 6.2 What the exporter writes

Only three top-level keys are touched, in this order:

1. `mcp.servers.<name>` — one object per exported server (whole object per name).
2. `permissions` — the ordered array, replaced as a unit.
3. `skills` — array form only.

Rules:

- JSONC in, JSONC out: use `jsonc-parser` `parse` + `modify` + `applyEdits` so comments,
  trailing commas and formatting survive. **Never** `JSON.stringify` the whole file.
- Never drop, reorder or reformat unrelated keys. Never add or modify `$schema`.
- New objects are appended in a stable key order; existing objects keep their order.
- If the target already contains `mcp.servers.<name>`, the export **replaces that whole
  object** and the preview must show the before/after for it plus the warning that a
  higher-precedence config replaces the entire server object and every required field
  must be repeated `[OC-MCP]`.
- Idempotent: an export that changes nothing reports `diff: []` and performs no write.
- Atomic: write to a temp file in the same directory, then rename.
- Backup: before any write, copy the current target to
  `.3dcp/exports/backups/<UTC-timestamp>-<basename>`; the response returns `backup_path`.

### 6.3 Diff preview (`GET /api/mcp/export/preview`)

```json
{
  "target": "global",
  "path": "/home/dev/.config/opencode/opencode.jsonc",
  "exists": true,
  "before_jsonc": "…",
  "after_jsonc": "…",
  "diff": [ { "op": "replace", "pointer": "/mcp/servers/geomeshy", "before": { }, "after": { } } ],
  "warnings": [ "server object replaced wholesale", "execution timeout lowered from 12h to 960000ms" ],
  "blocked": false,
  "block_reason": null
}
```

The UI renders both a unified text diff and the structured ops. Preview performs **no**
write and **no** backup.

### 6.4 Blocked exports (`export_blocked`)

| `block_reason` | Condition |
| --- | --- |
| `target_not_writable` | directory or file not writable by the server process |
| `protected_path` | target resolves inside a protected path (`specs/01` §11) |
| `ambiguous_global_config` | both `opencode.json` and `opencode.jsonc` exist |
| `unparsable_target` | the target has a JSONC syntax error — never overwrite a config we cannot parse |
| `raw_secret_detected` | a `headers`/`environment` value looks like a literal credential instead of `{env:NAME}` |
| `global_ack_missing` | `target: "global"` without `acknowledge_global_write: true` |
| `sha_mismatch` | `expected_sha256` does not match the current target bytes (file changed since preview) |
| `no_changes` | nothing to write (reported as `blocked: false`, `diff: []`) |

### 6.5 Apply (`POST /api/mcp/export/apply`)

Request `{target, confirm:true, expected_sha256, acknowledge_global_write?}`. Response
`{written_path, backup_path, sha256, applied_ops}`. A failed apply leaves the target
byte-identical (temp file removed, backup retained).

## 7. Pre-registered entries

### 7.1 GeoMeshy MCP (built-in, disabled)

```jsonc
{
  "id": "srv_geomeshy",
  "name": "geomeshy",
  "builtin": true,
  "type": "local",
  "command": ["<resolved geomeshy path>", "mcp", "--workspace", "<workspace root>"],
  "cwd": "<workspace root>",
  "disabled": true,
  "codemode": true,
  "pool": false,
  "protocol": "legacy",
  "timeout": { "startup": 30000, "catalog": 30000, "execution": 960000 },
  "notes": [
    "Read-only by default: exactly four tools (discover_tools, api_reference, run_status, inspect_revision).",
    "--allow-build adds eight more; without the flag every one of them is refused.",
    "Protocol is 2025-06-18, so protocol is set to legacy to skip OpenCode's 2026-07-28 probe.",
    "The server is not a sandbox: builds run scripts with the server process's permissions.",
    "execution timeout 960000 ms matches GeoMeshy's 900 s model-load limit plus grace."
  ]
}
```

Facts and their sources: four read-only tools and eight gated tools, protocol
`2025-06-18`, `preview_model` 180 s limit, not a sandbox `[VF §4]`; `legacy` speaks
revisions up to `2025-11-25` and probing an older local server costs an extra process and
up to the startup timeout `[OC-MCP]`; `BUILD_LIMIT` 900 s `[VF §1]`; OpenCode local `pool`
default `false` `[OC-MCP]`.

An optional second entry `geomeshy-build` (same command plus `--allow-build`) may be
created by the user; it ships **disabled** and enabling it shows the sandbox warning.

### 7.2 `blender-mcp` stub (built-in, disabled placeholder)

```jsonc
{
  "id": "srv_blender_mcp",
  "name": "blender-mcp",
  "builtin": true,
  "type": "local",
  "command": ["blender-mcp"],
  "disabled": true,
  "placeholder": true,
  "notes": [
    "Placeholder only. Blender is not installed on either host and there is no GPU.",
    "Every field is UNVERIFIED until a real Blender MCP bridge exists.",
    "Verify: install Blender plus a bridge, point the command at it, enable the entry, then run the server test."
  ]
}
```

The stub is never spawned: `POST /api/mcp/servers/srv_blender_mcp/test` returns
`409 tool_disabled` while it is disabled, and enabling it requires an explicit user
action plus a passing test.

## 8. Server test (`POST /api/mcp/servers/:serverId/test`)

- Disabled entries → `409 tool_disabled` (enable first; the frozen contract in
  `specs/01` §8.8).
- Local: spawn the `command` array with `shell: false`, an allowlisted env, `cwd`
  resolved to an absolute directory, a 15 s startup timeout; perform `initialize` then
  `tools/list`; return `{ok, protocol, tools:[{name,description}], duration_ms, error?}`;
  terminate the child afterwards.
- Remote: perform an MCP `initialize` over Streamable HTTP with a 15 s timeout; `headers`
  are sent as configured; OAuth servers return
  `{ok:false, error:{code:"oauth_required"}}` instead of attempting a browser flow.
- The result is cached on the entry (`last_test`) and shown in the list; a failed test
  never enables anything automatically.

## 9. Acceptance criteria (MCP/skills registry)

1. A newly created local server exports as `mcp.servers.<name>` with `type: "local"` and
   an **array** `command`; the exported JSON contains no `enabled` key anywhere.
2. `protocol` round-trips as `auto | legacy | 2026-07-28`; the pre-registered GeoMeshy
   entry exports `protocol: "legacy"` and `disabled: true`.
3. `timeout` exports as an object of positive integers; a scalar timeout is rejected on
   input.
4. Exporting to an existing `opencode.jsonc` preserves every comment and unrelated key
   byte-for-byte outside the three managed keys (golden-file test).
5. `GET /api/mcp/export/preview` performs no write; `POST …/apply` with a stale
   `expected_sha256` returns `409 conflict` and leaves the file untouched.
6. A global export without `acknowledge_global_write: true` is blocked; with it, a backup
   exists and its content equals the pre-write target.
7. A literal-looking secret in `headers`/`environment` blocks the export with
   `raw_secret_detected`.
8. `POST /api/mcp/permissions/validate` rejects `bash`, `task`, `doom_loop`, `lsp`, a
   missing field and a bad effect, and accepts the documented example arrays.
9. The permissions simulator returns the **last** matching rule for
   `[{shell,"*",ask},{shell,"git status *",allow}]` + `("shell","git status --short")`
   → `allow`, and `ask` for `("shell","git push origin main")`.
10. `skill` rules export as `[{action:"skill",resource:"*",effect:"deny"},{action:"skill",resource:"<id>",effect:"allow"}]` and the array order is preserved exactly.
11. The GeoMeshy MCP test lists exactly 4 tools without `--allow-build` and 12 with it.
12. The `blender-mcp` stub is present, disabled, labelled placeholder, and is never
    spawned.
