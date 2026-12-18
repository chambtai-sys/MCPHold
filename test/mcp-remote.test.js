'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { Vault } = require('../src/vault');
const { handleMessage } = require('../src/mcp');
const { createRemoteServer } = require('../src/remote');

function tempVault() {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'mcphold-test-'));
  return Vault.open({ home, passphrase: 'pw-123456', create: true });
}

test('MCP initialize negotiates protocol and identifies server', () => {
  const v = tempVault();
  const res = handleMessage(v, { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2024-11-05' } });
  assert.equal(res.result.protocolVersion, '2024-11-05');
  assert.equal(res.result.serverInfo.name, 'mcphold');
  const res2 = handleMessage(v, { jsonrpc: '2.0', id: 2, method: 'initialize', params: { protocolVersion: '1999-01-01' } });
  assert.equal(res2.result.protocolVersion, '2025-03-26');
});

test('notifications get no response; ping and unknown methods behave', () => {
  const v = tempVault();
  assert.equal(handleMessage(v, { jsonrpc: '2.0', method: 'notifications/initialized' }), null);
  assert.deepEqual(handleMessage(v, { jsonrpc: '2.0', id: 3, method: 'ping' }).result, {});
  assert.equal(handleMessage(v, { jsonrpc: '2.0', id: 4, method: 'nope/nope' }).error.code, -32601);
  assert.equal(handleMessage(v, { hello: 'world' }).error.code, -32600);
});

test('tools/list exposes schemas; tools/call round-trips and errors are isError', () => {
  const v = tempVault();
  const list = handleMessage(v, { jsonrpc: '2.0', id: 1, method: 'tools/list' });
  const names = list.result.tools.map((t) => t.name);
  for (const expected of ['secret_set', 'secret_get', 'secret_list', 'task_add', 'task_list', 'note_set', 'vault_status', 'audit_log']) {
    assert.ok(names.includes(expected), expected);
  }
  for (const tool of list.result.tools) assert.ok(tool.inputSchema && tool.description);
  const set = handleMessage(v, { jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'secret_set', arguments: { name: 'demo', value: 'sk-FAKE-123456' } } });
  assert.equal(set.result.isError, false);
  const bad = handleMessage(v, { jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'secret_get', arguments: { name: 'missing' } } });
  assert.equal(bad.result.isError, true);
});

test('remote requires token: 401 without/with wrong, 200 with correct, healthz open', async () => {
  const v = tempVault();
  const server = createRemoteServer({ vault: v, token: 'test-token-FAKE' });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const health = await fetch(`${base}/healthz`);
    assert.equal(health.status, 200);
    const body = JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' });
    const noAuth = await fetch(`${base}/mcp`, { method: 'POST', body });
    assert.equal(noAuth.status, 401);
    const wrong = await fetch(`${base}/mcp`, { method: 'POST', body, headers: { authorization: 'Bearer wrong-token-xx' } });
    assert.equal(wrong.status, 401);
    const ok = await fetch(`${base}/mcp`, { method: 'POST', body, headers: { authorization: 'Bearer test-token-FAKE', 'content-type': 'application/json' } });
    assert.equal(ok.status, 200);
    const json = await ok.json();
    assert.ok(json.result.tools.length >= 10);
    const notFound = await fetch(`${base}/elsewhere`);
    assert.equal(notFound.status, 404);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('remote refuses to start without a token', () => {
  assert.throws(() => createRemoteServer({ vault: tempVault(), token: '' }), /MCPHOLD_TOKEN/);
});
