# Changelog

## 0.1.0 — 2026-12-18

First release.

- Encrypted vault (AES-256-GCM, scrypt-derived key from a master passphrase),
  atomic writes, `0600` permissions where supported.
- Local MCP server over stdio and remote MCP server over HTTP (`POST /mcp`,
  bearer-token auth, `GET /healthz`), sharing one tool registry.
- Tools: secrets (set/get masked-or-reveal/list/delete), tasks
  (add/list/update/complete/delete), notes (set/get/list/delete),
  `vault_status`, `audit_log` (never contains secret values).
- CLI: `mcphold init`, `mcphold serve [--remote]`, `mcphold status`.
