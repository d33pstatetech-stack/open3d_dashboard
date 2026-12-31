# eco-02 MCP & Skills registry
- GET /api/ecosystem/registry -> entries[] {id,kind:skill|mcp,name,repo,scope:
  project-local,disabled,protocol:auto|legacy|2026-07-28,permission:
  allow|ask|deny,notes,conflict?}, duplicates[] across ~/.claude/skills,
  ~/.config/opencode/skills, .agents/skills (names only).
- Entries: open-3d-skills, blender-skills (splat skill flagged Blender 5.3,
  CNF-005), mcp-for-blender (GPL-3.0+), rust-blender-mcp (Apache-2.0, --exec
  off, doctor). Both Blender MCPs disabled-by-default; UI warns pick one
  (same Blender server slot/port).
- POST /api/ecosystem/registry/export-preview {disabled,protocol,permission}
  -> {diff,document} diff-preview only; global opencode.jsonc never written
  silently (existing export apply flow unchanged).
