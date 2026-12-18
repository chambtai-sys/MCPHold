'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { Vault, mask } = require('../src/vault');
const { callTool } = require('../src/tools');

function tempHome() { return fs.mkdtempSync(path.join(os.tmpdir(), 'mcphold-test-')); }

test('vault encrypt/decrypt round-trip; file contains no plaintext secret', () => {
  const home = tempHome();
  const v = Vault.open({ home, passphrase: 'correct horse battery staple', create: true });
  callTool(v, 'secret_set', { name: 'demo-key', value: 'sk-FAKE-demo-value-1234' });
  const raw = fs.readFileSync(Vault.vaultPath(home), 'utf8');
  assert.ok(!raw.includes('sk-FAKE-demo-value-1234'));
  const reopened = Vault.open({ home, passphrase: 'correct horse battery staple' });
  assert.equal(callTool(reopened, 'secret_get', { name: 'demo-key', reveal: true }).value, 'sk-FAKE-demo-value-1234');
});

test('wrong passphrase is rejected cleanly', () => {
  const home = tempHome();
  Vault.open({ home, passphrase: 'right-passphrase', create: true });
  assert.throws(() => Vault.open({ home, passphrase: 'wrong-passphrase' }), /wrong passphrase/);
});

test('missing passphrase and missing vault fail with clear errors', () => {
  assert.throws(() => Vault.open({ home: tempHome(), passphrase: '' }), /MCPHOLD_PASSPHRASE/);
  assert.throws(() => Vault.open({ home: tempHome(), passphrase: 'x' }), /mcphold init/);
});

test('secret_get masks by default, reveals only on explicit reveal', () => {
  const home = tempHome();
  const v = Vault.open({ home, passphrase: 'pw-123456', create: true });
  callTool(v, 'secret_set', { name: 'k', value: 'sk-FAKE-abcdef-9999', tags: ['demo'] });
  const masked = callTool(v, 'secret_get', { name: 'k' });
  assert.equal(masked.value, undefined);
  assert.ok(!JSON.stringify(masked).includes('abcdef'));
  assert.equal(masked.masked, mask('sk-FAKE-abcdef-9999'));
  const list = callTool(v, 'secret_list', {});
  assert.ok(!JSON.stringify(list).includes('abcdef'));
  assert.equal(callTool(v, 'secret_list', { tag: 'demo' }).count, 1);
  assert.equal(callTool(v, 'secret_list', { tag: 'nope' }).count, 0);
  assert.equal(callTool(v, 'secret_get', { name: 'k', reveal: true }).value, 'sk-FAKE-abcdef-9999');
  callTool(v, 'secret_delete', { name: 'k' });
  assert.throws(() => callTool(v, 'secret_get', { name: 'k' }), /No secret/);
});

test('task CRUD and filters', () => {
  const home = tempHome();
  const v = Vault.open({ home, passphrase: 'pw-123456', create: true });
  const a = callTool(v, 'task_add', { title: 'Ship alpha', tags: ['work'], priority: 'high' });
  const b = callTool(v, 'task_add', { title: 'Water plants', tags: ['home'] });
  assert.equal(callTool(v, 'task_list', {}).count, 2);
  assert.equal(callTool(v, 'task_list', { tag: 'work' }).count, 1);
  callTool(v, 'task_complete', { id: a.id });
  assert.equal(callTool(v, 'task_list', { status: 'open' }).count, 1);
  assert.equal(callTool(v, 'task_list', { status: 'done' }).count, 1);
  assert.equal(callTool(v, 'task_list', { status: 'all' }).count, 2);
  const updated = callTool(v, 'task_update', { id: b.id, title: 'Water the plants', due: '2026-12-24' });
  assert.equal(updated.title, 'Water the plants');
  assert.equal(updated.due, '2026-12-24');
  callTool(v, 'task_delete', { id: b.id });
  assert.equal(callTool(v, 'task_list', { status: 'all' }).count, 1);
});

test('notes CRUD and vault_status', () => {
  const home = tempHome();
  const v = Vault.open({ home, passphrase: 'pw-123456', create: true });
  callTool(v, 'note_set', { key: 'deploy', value: 'run the thing' });
  assert.equal(callTool(v, 'note_get', { key: 'deploy' }).value, 'run the thing');
  assert.deepEqual(callTool(v, 'note_list', {}).keys, ['deploy']);
  callTool(v, 'note_delete', { key: 'deploy' });
  assert.equal(callTool(v, 'note_list', {}).count, 0);
  const status = callTool(v, 'vault_status', {});
  assert.equal(status.unlocked, true);
  assert.equal(status.secrets, 0);
});

test('audit log records mutations/reveals but never secret values', () => {
  const home = tempHome();
  const v = Vault.open({ home, passphrase: 'pw-123456', create: true });
  callTool(v, 'secret_set', { name: 'k', value: 'sk-FAKE-topsecret-7777' });
  callTool(v, 'secret_get', { name: 'k', reveal: true });
  const audit = callTool(v, 'audit_log', {});
  const text = JSON.stringify(audit);
  assert.ok(text.includes('secret_set'));
  assert.ok(text.includes('secret_get:reveal'));
  assert.ok(!text.includes('topsecret'));
});
