'use strict';
/** MCPHold tool registry: secrets, tasks, notes, status, audit. */
const crypto = require('node:crypto');
const { mask } = require('./vault');

const VERSION = '0.1.0';

function str(v, field) {
  if (typeof v !== 'string' || !v.trim()) throw new Error(`"${field}" must be a non-empty string.`);
  return v.trim();
}
function tags(v) {
  if (v === undefined) return [];
  if (!Array.isArray(v) || v.some((t) => typeof t !== 'string')) throw new Error('"tags" must be an array of strings.');
  return v.map((t) => t.trim()).filter(Boolean);
}
function now() { return new Date().toISOString(); }
function publicSecret(name, s) {
  return { name, masked: mask(s.value), tags: s.tags, note: s.note || '', createdAt: s.createdAt, updatedAt: s.updatedAt };
}

const TOOLS = [
  {
    name: 'secret_set',
    description: 'Store or rotate a secret (API key, token, password) in the encrypted vault. Overwrites any existing secret with the same name.',
    inputSchema: { type: 'object', properties: {
      name: { type: 'string', description: 'Secret name, e.g. "openai-api-key".' },
      value: { type: 'string', description: 'The secret value.' },
      tags: { type: 'array', items: { type: 'string' } },
      note: { type: 'string', description: 'Optional non-secret note about this secret.' },
    }, required: ['name', 'value'] },
    run(vault, a) {
      const name = str(a.name, 'name'); const value = str(a.value, 'value');
      const existing = vault.data.secrets[name];
      vault.data.secrets[name] = {
        value, tags: tags(a.tags), note: a.note ? String(a.note) : (existing?.note || ''),
        createdAt: existing?.createdAt || now(), updatedAt: now(),
      };
      vault.audit('secret_set', name); vault.save();
      return { stored: name, masked: mask(value), rotated: Boolean(existing) };
    },
  },
  {
    name: 'secret_get',
    description: 'Get a secret. Masked by default; pass reveal:true only when the real value is actually needed. Reveals are audit-logged.',
    inputSchema: { type: 'object', properties: {
      name: { type: 'string' },
      reveal: { type: 'boolean', description: 'Return the real value instead of a masked preview.' },
    }, required: ['name'] },
    run(vault, a) {
      const name = str(a.name, 'name');
      const s = vault.data.secrets[name];
      if (!s) throw new Error(`No secret named "${name}".`);
      if (a.reveal === true) {
        vault.audit('secret_get:reveal', name); vault.save();
        return { name, value: s.value, tags: s.tags, note: s.note || '' };
      }
      return publicSecret(name, s);
    },
  },
  {
    name: 'secret_list',
    description: 'List secret names and metadata. Never returns values. Optionally filter by tag.',
    inputSchema: { type: 'object', properties: { tag: { type: 'string' } } },
    run(vault, a) {
      const all = Object.entries(vault.data.secrets)
        .filter(([, s]) => !a.tag || s.tags.includes(a.tag))
        .map(([name, s]) => publicSecret(name, s))
        .sort((x, y) => x.name.localeCompare(y.name));
      return { count: all.length, secrets: all };
    },
  },
  {
    name: 'secret_delete',
    description: 'Delete a secret from the vault.',
    inputSchema: { type: 'object', properties: { name: { type: 'string' } }, required: ['name'] },
    run(vault, a) {
      const name = str(a.name, 'name');
      if (!vault.data.secrets[name]) throw new Error(`No secret named "${name}".`);
      delete vault.data.secrets[name];
      vault.audit('secret_delete', name); vault.save();
      return { deleted: name };
    },
  },
  {
    name: 'task_add',
    description: 'Add a task to the vault task list.',
    inputSchema: { type: 'object', properties: {
      title: { type: 'string' }, notes: { type: 'string' },
      due: { type: 'string', description: 'Due date, e.g. 2026-12-24.' },
      tags: { type: 'array', items: { type: 'string' } },
      priority: { type: 'string', enum: ['low', 'normal', 'high'] },
    }, required: ['title'] },
    run(vault, a) {
      const task = {
        id: crypto.randomBytes(4).toString('hex'), title: str(a.title, 'title'),
        notes: a.notes ? String(a.notes) : '', due: a.due ? String(a.due) : null,
        tags: tags(a.tags), priority: ['low', 'normal', 'high'].includes(a.priority) ? a.priority : 'normal',
        status: 'open', createdAt: now(), completedAt: null,
      };
      vault.data.tasks.push(task);
      vault.audit('task_add', task.id); vault.save();
      return task;
    },
  },
  {
    name: 'task_list',
    description: 'List tasks, optionally filtered by status (open/done/all) or tag.',
    inputSchema: { type: 'object', properties: {
      status: { type: 'string', enum: ['open', 'done', 'all'] }, tag: { type: 'string' },
    } },
    run(vault, a) {
      const status = a.status || 'open';
      const list = vault.data.tasks.filter((t) =>
        (status === 'all' || t.status === status) && (!a.tag || t.tags.includes(a.tag)));
      return { count: list.length, tasks: list };
    },
  },
  {
    name: 'task_update',
    description: 'Update a task by id (title, notes, due, tags, priority, status).',
    inputSchema: { type: 'object', properties: {
      id: { type: 'string' }, title: { type: 'string' }, notes: { type: 'string' },
      due: { type: ['string', 'null'] }, tags: { type: 'array', items: { type: 'string' } },
      priority: { type: 'string', enum: ['low', 'normal', 'high'] },
      status: { type: 'string', enum: ['open', 'done'] },
    }, required: ['id'] },
    run(vault, a) {
      const task = vault.data.tasks.find((t) => t.id === a.id);
      if (!task) throw new Error(`No task with id "${a.id}".`);
      if (a.title !== undefined) task.title = str(a.title, 'title');
      if (a.notes !== undefined) task.notes = String(a.notes);
      if (a.due !== undefined) task.due = a.due;
      if (a.tags !== undefined) task.tags = tags(a.tags);
      if (a.priority !== undefined) task.priority = a.priority;
      if (a.status !== undefined) {
        task.status = a.status;
        task.completedAt = a.status === 'done' ? now() : null;
      }
      vault.audit('task_update', task.id); vault.save();
      return task;
    },
  },
  {
    name: 'task_complete',
    description: 'Mark a task done by id.',
    inputSchema: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] },
    run(vault, a) {
      const task = vault.data.tasks.find((t) => t.id === a.id);
      if (!task) throw new Error(`No task with id "${a.id}".`);
      task.status = 'done'; task.completedAt = now();
      vault.audit('task_complete', task.id); vault.save();
      return task;
    },
  },
  {
    name: 'task_delete',
    description: 'Delete a task by id.',
    inputSchema: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] },
    run(vault, a) {
      const i = vault.data.tasks.findIndex((t) => t.id === a.id);
      if (i < 0) throw new Error(`No task with id "${a.id}".`);
      const [removed] = vault.data.tasks.splice(i, 1);
      vault.audit('task_delete', removed.id); vault.save();
      return { deleted: removed.id, title: removed.title };
    },
  },
  {
    name: 'note_set',
    description: 'Store a plain note/snippet under a key (encrypted at rest like everything else).',
    inputSchema: { type: 'object', properties: {
      key: { type: 'string' }, value: { type: 'string' },
    }, required: ['key', 'value'] },
    run(vault, a) {
      const key = str(a.key, 'key');
      const existing = vault.data.notes[key];
      vault.data.notes[key] = { value: String(a.value), createdAt: existing?.createdAt || now(), updatedAt: now() };
      vault.audit('note_set', key); vault.save();
      return { stored: key };
    },
  },
  {
    name: 'note_get',
    description: 'Get a note by key.',
    inputSchema: { type: 'object', properties: { key: { type: 'string' } }, required: ['key'] },
    run(vault, a) {
      const key = str(a.key, 'key');
      const n = vault.data.notes[key];
      if (!n) throw new Error(`No note with key "${key}".`);
      return { key, value: n.value, updatedAt: n.updatedAt };
    },
  },
  {
    name: 'note_list',
    description: 'List note keys (not values).',
    inputSchema: { type: 'object', properties: {} },
    run(vault) {
      const keys = Object.keys(vault.data.notes).sort();
      return { count: keys.length, keys };
    },
  },
  {
    name: 'note_delete',
    description: 'Delete a note by key.',
    inputSchema: { type: 'object', properties: { key: { type: 'string' } }, required: ['key'] },
    run(vault, a) {
      const key = str(a.key, 'key');
      if (!vault.data.notes[key]) throw new Error(`No note with key "${key}".`);
      delete vault.data.notes[key];
      vault.audit('note_delete', key); vault.save();
      return { deleted: key };
    },
  },
  {
    name: 'vault_status',
    description: 'Vault status: version, counts of secrets/tasks/notes, audit entries.',
    inputSchema: { type: 'object', properties: {} },
    run(vault) {
      return {
        version: VERSION, unlocked: true,
        secrets: Object.keys(vault.data.secrets).length,
        tasksOpen: vault.data.tasks.filter((t) => t.status === 'open').length,
        tasksDone: vault.data.tasks.filter((t) => t.status === 'done').length,
        notes: Object.keys(vault.data.notes).length,
        auditEntries: vault.data.audit.length,
      };
    },
  },
  {
    name: 'audit_log',
    description: 'Recent audit entries (mutations and secret reveals). Never contains secret values.',
    inputSchema: { type: 'object', properties: {
      limit: { type: 'integer', description: 'Max entries, default 50.' },
    } },
    run(vault, a) {
      const limit = Math.min(Math.max(Number(a.limit) || 50, 1), 500);
      return { entries: vault.data.audit.slice(-limit) };
    },
  },
];

function toolDefinitions() {
  return TOOLS.map(({ name, description, inputSchema }) => ({ name, description, inputSchema }));
}
function callTool(vault, name, args = {}) {
  const tool = TOOLS.find((t) => t.name === name);
  if (!tool) throw new Error(`Unknown tool "${name}".`);
  return tool.run(vault, args || {});
}

module.exports = { TOOLS, toolDefinitions, callTool, VERSION };
