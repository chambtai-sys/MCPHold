'use strict';
/** Minimal MCP JSON-RPC handler shared by local (stdio) and remote (HTTP). */
const { toolDefinitions, callTool, VERSION } = require('./tools');

const SUPPORTED_PROTOCOLS = ['2025-03-26', '2024-11-05'];

function result(id, value) { return { jsonrpc: '2.0', id, result: value }; }
function error(id, code, message) { return { jsonrpc: '2.0', id, error: { code, message } }; }

/** Handle one JSON-RPC message. Returns a response object, or null for notifications. */
function handleMessage(vault, msg) {
  if (!msg || typeof msg !== 'object' || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') {
    return error(msg && msg.id !== undefined ? msg.id : null, -32600, 'Invalid Request');
  }
  const isNotification = msg.id === undefined;
  const id = isNotification ? null : msg.id;
  try {
    switch (msg.method) {
      case 'initialize': {
        const requested = msg.params && msg.params.protocolVersion;
        const protocolVersion = SUPPORTED_PROTOCOLS.includes(requested) ? requested : SUPPORTED_PROTOCOLS[0];
        return result(id, {
          protocolVersion,
          capabilities: { tools: {} },
          serverInfo: { name: 'mcphold', version: VERSION },
        });
      }
      case 'notifications/initialized':
      case 'notifications/cancelled':
        return null;
      case 'ping':
        return result(id, {});
      case 'tools/list':
        return result(id, { tools: toolDefinitions() });
      case 'tools/call': {
        const name = msg.params && msg.params.name;
        const args = (msg.params && msg.params.arguments) || {};
        if (typeof name !== 'string') return error(id, -32602, 'tools/call requires params.name');
        try {
          const value = callTool(vault, name, args);
          return result(id, { content: [{ type: 'text', text: JSON.stringify(value, null, 2) }], isError: false });
        } catch (e) {
          return result(id, { content: [{ type: 'text', text: `Error: ${e.message}` }], isError: true });
        }
      }
      default:
        return isNotification ? null : error(id, -32601, `Method not found: ${msg.method}`);
    }
  } catch (e) {
    return isNotification ? null : error(id, -32603, `Internal error: ${e.message}`);
  }
}

module.exports = { handleMessage, SUPPORTED_PROTOCOLS };
