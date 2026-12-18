'use strict';
/** Local MCPHold: newline-delimited JSON-RPC over stdio. Logs go to stderr. */
const readline = require('node:readline');
const { handleMessage } = require('./mcp');

function serveStdio(vault, input = process.stdin, output = process.stdout) {
  const rl = readline.createInterface({ input, terminal: false });
  rl.on('line', (line) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    let msg;
    try { msg = JSON.parse(trimmed); }
    catch {
      output.write(JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }) + '\n');
      return;
    }
    const messages = Array.isArray(msg) ? msg : [msg];
    for (const m of messages) {
      const response = handleMessage(vault, m);
      if (response) output.write(JSON.stringify(response) + '\n');
    }
  });
  return rl;
}

module.exports = { serveStdio };
