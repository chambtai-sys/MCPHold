# MCPHold — agent notes

- Node.js >= 18, plain JavaScript (CommonJS), zero runtime dependencies.
- `src/vault.js` is the encrypted store (AES-256-GCM + scrypt). `src/tools.js`
  is the tool registry, `src/mcp.js` the shared JSON-RPC handler,
  `src/local.js` stdio transport, `src/remote.js` HTTP transport.
- Run `npm test` (node:test) and `npm run check`. Tests must stay path-agnostic
  (Windows CI lesson: never hard-code Unix separators or tmp paths).
- Security invariants, do not weaken quietly: secret values never appear in
  lists, logs, or the audit log; `secret_get` masks unless `reveal:true`;
  remote mode refuses to start without `MCPHOLD_TOKEN`; local mode refuses to
  start without a passphrase. Never commit a real vault file or real secrets —
  demo data must be obviously fake (`sk-FAKE-...`).
- Stdout is the MCP channel in local mode: all logging goes to stderr.
