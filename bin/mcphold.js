#!/usr/bin/env node
'use strict';
/** MCPHold CLI: init | serve [--remote] | status */
const fs = require('node:fs');
const { Vault, defaultHome } = require('../src/vault');
const { serveStdio } = require('../src/local');
const { createRemoteServer } = require('../src/remote');
const { callTool, VERSION } = require('../src/tools');

function parseArgs(argv) {
  const args = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const key = a.slice(2);
      if (['remote', 'help'].includes(key)) args[key] = true;
      else args[key] = argv[++i];
    } else args._.push(a);
  }
  return args;
}
function passphraseFrom(args) {
  if (args['passphrase-file']) return fs.readFileSync(args['passphrase-file'], 'utf8').trim();
  return process.env.MCPHOLD_PASSPHRASE || '';
}
function openVault(args, create = false) {
  return Vault.open({ home: args.home || defaultHome(), passphrase: passphraseFrom(args), create });
}
function usage() {
  console.error(`mcphold ${VERSION} — an MCP server that holds your API keys, tasks and notes.

Usage:
  mcphold init                 Create a new encrypted vault
  mcphold serve                Local MCP server over stdio (default)
  mcphold serve --remote       Remote MCP server over HTTP (POST /mcp)
  mcphold status               Show vault counts

Options:
  --home <dir>                 Vault directory (default ~/.mcphold, or $MCPHOLD_HOME)
  --passphrase-file <file>     Read master passphrase from a file (or $MCPHOLD_PASSPHRASE)
  --host <host>                Remote bind host (default 127.0.0.1)
  --port <port>                Remote port (default 8765)

Environment:
  MCPHOLD_PASSPHRASE           Master passphrase (required)
  MCPHOLD_TOKEN                Bearer token for --remote (required there)`);
}

function main(argv = process.argv.slice(2)) {
  const args = parseArgs(argv);
  const command = args._[0] || 'serve';
  if (args.help || command === 'help') { usage(); return; }
  try {
    if (command === 'init') {
      const home = args.home || defaultHome();
      if (Vault.exists(home)) { console.error(`Vault already exists at ${Vault.vaultPath(home)}`); process.exitCode = 1; return; }
      const vault = openVault(args, true);
      console.error(`Created encrypted vault at ${vault.file}`);
      console.error('Keep your master passphrase safe — without it the vault cannot be opened.');
    } else if (command === 'status') {
      const vault = openVault(args);
      console.log(JSON.stringify(callTool(vault, 'vault_status'), null, 2));
    } else if (command === 'serve' && args.remote) {
      const token = process.env.MCPHOLD_TOKEN || '';
      if (!token) throw new Error('Remote mode requires MCPHOLD_TOKEN (bearer token). Refusing to start without one.');
      const vault = openVault(args);
      const host = args.host || '127.0.0.1';
      const port = Number(args.port) || 8765;
      const server = createRemoteServer({ vault, token });
      server.listen(port, host, () => {
        console.error(`mcphold remote listening on http://${host}:${port}/mcp (health: /healthz)`);
        console.error('Warning: put this behind HTTPS/a reverse proxy. The bearer token grants full vault access.');
      });
    } else if (command === 'serve') {
      const vault = openVault(args);
      console.error('mcphold local MCP server on stdio (logs on stderr)');
      serveStdio(vault);
    } else {
      usage(); process.exitCode = 1;
    }
  } catch (e) {
    console.error(`mcphold: ${e.message}`);
    process.exitCode = 1;
  }
}

if (require.main === module) main();
module.exports = { parseArgs, main };
