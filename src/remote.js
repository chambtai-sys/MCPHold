'use strict';
/** Remote MCPHold: same MCP tools over HTTP POST /mcp, bearer-token auth. */
const http = require('node:http');
const crypto = require('node:crypto');
const { handleMessage } = require('./mcp');

const MAX_BODY = 1024 * 1024; // 1 MiB

function tokenMatches(provided, expected) {
  const a = Buffer.from(String(provided || ''));
  const b = Buffer.from(String(expected || ''));
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function createRemoteServer({ vault, token }) {
  if (!token) throw new Error('Remote mode requires a bearer token. Set MCPHOLD_TOKEN.');
  return http.createServer((req, res) => {
    const send = (status, obj) => {
      const body = JSON.stringify(obj);
      res.writeHead(status, { 'content-type': 'application/json', 'content-length': Buffer.byteLength(body) });
      res.end(body);
    };
    const url = new URL(req.url, 'http://localhost');
    if (req.method === 'GET' && url.pathname === '/healthz') {
      return send(200, { ok: true, service: 'mcphold' });
    }
    if (url.pathname !== '/mcp') return send(404, { error: 'not found' });
    if (req.method !== 'POST') return send(405, { error: 'method not allowed; POST JSON-RPC to /mcp' });

    const auth = req.headers.authorization || '';
    const provided = auth.startsWith('Bearer ') ? auth.slice(7) : '';
    if (!tokenMatches(provided, token)) return send(401, { error: 'unauthorized' });

    let size = 0; const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY) { send(413, { error: 'request too large' }); req.destroy(); return; }
      chunks.push(chunk);
    });
    req.on('end', () => {
      let msg;
      try { msg = JSON.parse(Buffer.concat(chunks).toString('utf8')); }
      catch { return send(400, { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }); }
      const messages = Array.isArray(msg) ? msg : [msg];
      const responses = messages.map((m) => handleMessage(vault, m)).filter(Boolean);
      if (responses.length === 0) { res.writeHead(202); return res.end(); }
      return send(200, Array.isArray(msg) ? responses : responses[0]);
    });
  });
}

module.exports = { createRemoteServer, tokenMatches };
