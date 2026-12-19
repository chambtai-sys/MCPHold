# MCPHold

**An MCP server that holds your API keys, tasks and notes — in an encrypted vault your agents can actually use.**

Your coding agent keeps needing API keys, a task list, and that one snippet you
saved somewhere. MCPHold gives it a single [Model Context Protocol](https://modelcontextprotocol.io)
server for all three: secrets stored encrypted at rest (AES-256-GCM, key
derived from your master passphrase with scrypt), tasks, and plain notes —
exposed as MCP tools, locally over stdio or remotely over HTTP.

Zero runtime dependencies. Node.js ≥ 18. Plain JavaScript.

## Trailer

[![Watch the trailer](docs/trailer-poster.jpg)](docs/trailer.mp4)

*Click the poster to watch — 36 seconds — hold this.*

## Local vs remote

| | Local | Remote |
| --- | --- | --- |
| Transport | stdio (newline-delimited JSON-RPC) | HTTP `POST /mcp` (JSON-RPC) |
| Command | `mcphold serve` | `mcphold serve --remote` |
| Auth | Master passphrase unlocks the vault | Passphrase **plus** bearer token (`MCPHOLD_TOKEN`) |
| Binds | — (child process of your MCP client) | `127.0.0.1:8765` by default (`--host`/`--port`) |
| Use it for | Claude Desktop, CodeZer0, any local MCP client | Agents on another machine, behind HTTPS/a proxy |

Both versions serve the exact same tools from the same encrypted vault format.

## Quickstart (local)

```bash
git clone https://github.com/chambtai-sys/MCPHold.git
cd MCPHold

export MCPHOLD_PASSPHRASE='a long passphrase only you know'
node bin/mcphold.js init     # creates ~/.mcphold/vault.json (encrypted)
node bin/mcphold.js status   # counts of secrets / tasks / notes
node bin/mcphold.js serve    # local MCP server on stdio
```

Then point your MCP client at it (Claude Desktop / generic `mcpServers` JSON;
see [`examples/local-client.json`](examples/local-client.json)):

```json
{
  "mcpServers": {
    "mcphold": {
      "command": "node",
      "args": ["/path/to/MCPHold/bin/mcphold.js", "serve"],
      "env": { "MCPHOLD_PASSPHRASE": "a long passphrase only you know" }
    }
  }
}
```

The passphrase can also come from `--passphrase-file <file>`, and the vault
location from `--home <dir>` / `MCPHOLD_HOME`. Without a passphrase the server
refuses to start — there is no default and no recovery.

## Quickstart (remote)

```bash
export MCPHOLD_PASSPHRASE='a long passphrase only you know'
export MCPHOLD_TOKEN='a long random bearer token'
node bin/mcphold.js init
node bin/mcphold.js serve --remote            # http://127.0.0.1:8765/mcp
curl http://127.0.0.1:8765/healthz            # {"ok":true,...}
```

Clients POST JSON-RPC to `/mcp` with `Authorization: Bearer <token>`
(see [`examples/remote-client.json`](examples/remote-client.json)).

> ⚠️ **Remote warnings.** The bearer token grants **full vault access**,
> including revealing secrets. Keep the default localhost bind and put
> HTTPS / a reverse proxy / a VPN in front of it. Never expose the raw HTTP
> port to the internet.

## Tools

| Tool | What it does |
| --- | --- |
| `secret_set` | Store or rotate a secret (`name`, `value`, optional `tags`, `note`) |
| `secret_get` | Get a secret — **masked by default**; `reveal:true` returns the real value (audit-logged) |
| `secret_list` | Names + metadata only, never values; optional `tag` filter |
| `secret_delete` | Delete a secret |
| `task_add` | Add a task (`title`, `notes`, `due`, `tags`, `priority`) |
| `task_list` | List tasks, filter by `status` (`open`/`done`/`all`) or `tag` |
| `task_update` | Update a task by `id` |
| `task_complete` | Mark a task done |
| `task_delete` | Delete a task |
| `note_set` / `note_get` / `note_list` / `note_delete` | Plain key-value notes/snippets |
| `vault_status` | Version and counts (secrets, open/done tasks, notes) |
| `audit_log` | Recent mutations and secret reveals — never contains secret values |

Example conversation with your agent:

> "Store my OpenAI key as `openai-api-key` tagged `ai`, add a task to rotate
> it next month, and list what secrets you hold."
> → `secret_set`, `task_add`, `secret_list` (masked). The key itself only
> comes back if something explicitly asks with `reveal:true`.

## Security model — and honest limits

- **Encrypted at rest.** The vault file is AES-256-GCM; the key is derived
  from your master passphrase via scrypt (N=16384). Writes are atomic and the
  file is `0600` where the OS supports it. A wrong passphrase fails cleanly.
  **Passphrase strength is everything** — and if you lose it, the vault is
  gone. There is no reset.
- **Masked by default.** Lists and default gets never show values. But
  `reveal:true` hands the real key to whatever agent asked — that's the
  feature, and the risk. Only connect agents you trust; every reveal and
  mutation lands in the audit log.
- **Remote token = full access.** See the warning above. Constant-time token
  comparison, 1 MiB request cap, no secret values in logs.
- **Not a team vault.** No per-user accounts, ACLs, HSM, escrow, or protection
  against a compromised machine/agent. It's a personal hold for one person
  and their agents. See [SECURITY.md](SECURITY.md) for the threat model.

## Development

```bash
npm test        # node:test suites (vault, tools, MCP handler, remote auth)
npm run check   # syntax-check every source file
```

Layout: `src/vault.js` (encrypted store), `src/tools.js` (tool registry),
`src/mcp.js` (shared JSON-RPC handler), `src/local.js` (stdio),
`src/remote.js` (HTTP), `bin/mcphold.js` (CLI: `init`, `serve [--remote]`,
`status`).

## License

[MIT](LICENSE) © 2026 Perseu.
