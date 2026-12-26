#!/usr/bin/env node
/**
 * siliconbench-mcp: ローカル完結・外部依存ゼロ MCP (Model Context Protocol) stdio サーバー。
 * JSON-RPC 2.0 (改行区切りJSON / Content-Length フレーム両対応) で動作し、
 * stdout には JSON-RPC レスポンスのみを出力する（診断ログは stderr へ限定）。
 */

import { RESOURCE_DEFINITIONS, TOOL_DEFINITIONS, callTool, readResource } from './tools.mjs';

const SERVER_INFO = {
  name: 'siliconbench-mcp',
  version: '1.0.0',
};

const SUPPORTED_PROTOCOL_VERSIONS = ['2025-03-26', '2024-11-05'];

function makeResult(id, result) {
  return { jsonrpc: '2.0', id, result };
}

function makeError(id, code, message, data = undefined) {
  const err = { code, message };
  if (data !== undefined) err.data = data;
  return { jsonrpc: '2.0', id: id ?? null, error: err };
}

export function handleJsonRpcMessage(msg) {
  if (!msg || typeof msg !== 'object' || Array.isArray(msg)) {
    return makeError(null, -32600, 'Invalid Request');
  }

  const hasId = Object.prototype.hasOwnProperty.call(msg, 'id') && msg.id !== undefined;
  const id = hasId ? msg.id : null;
  const method = msg.method;
  const params = msg.params && typeof msg.params === 'object' ? msg.params : {};

  if (typeof method !== 'string' || !method) {
    return hasId ? makeError(id, -32600, 'Invalid Request: missing method') : null;
  }

  // Notification（応答を返さない）
  if (!hasId || method.startsWith('notifications/')) {
    return null;
  }

  switch (method) {
    case 'initialize': {
      const requested = typeof params.protocolVersion === 'string' ? params.protocolVersion : '';
      const protocolVersion = SUPPORTED_PROTOCOL_VERSIONS.includes(requested)
        ? requested
        : SUPPORTED_PROTOCOL_VERSIONS[0];
      return makeResult(id, {
        protocolVersion,
        capabilities: {
          tools: { listChanged: false },
          resources: { subscribe: false, listChanged: false },
        },
        serverInfo: SERVER_INFO,
      });
    }

    case 'ping':
      return makeResult(id, {});

    case 'tools/list':
      return makeResult(id, { tools: TOOL_DEFINITIONS });

    case 'tools/call': {
      const toolName = params.name;
      if (typeof toolName !== 'string' || !toolName) {
        return makeError(id, -32602, 'Invalid params: tools/call requires tool name');
      }
      const outcome = callTool(toolName, params.arguments || {});
      if (!outcome) {
        return makeError(id, -32602, `Unknown tool: ${toolName}`);
      }
      return makeResult(id, {
        content: [
          {
            type: 'text',
            text: JSON.stringify(outcome.data, null, 2),
          },
        ],
        structuredContent: outcome.data,
        isError: Boolean(outcome.isError),
      });
    }

    case 'resources/list':
      return makeResult(id, { resources: RESOURCE_DEFINITIONS });

    case 'resources/read': {
      const uri = params.uri;
      if (typeof uri !== 'string' || !uri) {
        return makeError(id, -32602, 'Invalid params: resources/read requires uri');
      }
      const item = readResource(uri);
      if (!item) {
        return makeError(id, -32602, `Unknown resource URI: ${uri}`);
      }
      return makeResult(id, { contents: [item] });
    }

    default:
      return makeError(id, -32601, `Method not found: ${method}`);
  }
}

function writeResponse(obj) {
  if (obj !== null && obj !== undefined) {
    process.stdout.write(`${JSON.stringify(obj)}\n`);
  }
}

export const MAX_STDIO_FRAME_BYTES = 1024 * 1024;

function startStdioLoop() {
  let buffer = Buffer.alloc(0);

  const processBuffer = () => {
    while (buffer.length > 0) {
      const preview = buffer.slice(0, Math.min(buffer.length, 64)).toString('utf8');
      // Content-Length ヘッダー形式（LSP/旧MCPクライアント互換）
      if (preview.startsWith('Content-Length:')) {
        const headerEnd = buffer.indexOf('\r\n\r\n');
        if (headerEnd === -1) {
          if (buffer.length > MAX_STDIO_FRAME_BYTES) {
            buffer = Buffer.alloc(0);
            writeResponse(makeError(null, -32600, 'Invalid Request: frame exceeds maximum size'));
          }
          break;
        }
        const headerStr = buffer.slice(0, headerEnd).toString('utf8');
        const match = /Content-Length:\s*(\d+)/i.exec(headerStr);
        if (!match) {
          buffer = buffer.slice(headerEnd + 4);
          continue;
        }
        const len = Number.parseInt(match[1], 10);
        if (!Number.isFinite(len) || len < 0 || len > MAX_STDIO_FRAME_BYTES) {
          buffer = Buffer.alloc(0);
          writeResponse(makeError(null, -32600, 'Invalid Request: frame exceeds maximum size'));
          break;
        }
        const bodyStart = headerEnd + 4;
        if (buffer.length < bodyStart + len) break;
        const body = buffer.slice(bodyStart, bodyStart + len).toString('utf8');
        buffer = buffer.slice(bodyStart + len);
        try {
          const parsed = JSON.parse(body);
          writeResponse(handleJsonRpcMessage(parsed));
        } catch (err) {
          writeResponse(makeError(null, -32700, 'Parse error', String(err?.message || err)));
        }
        continue;
      }

      // 標準的な改行区切り JSON-RPC (NDJSON)
      const nlIdx = buffer.indexOf(0x0a);
      if (nlIdx === -1) {
        if (buffer.length > MAX_STDIO_FRAME_BYTES) {
          buffer = Buffer.alloc(0);
          writeResponse(makeError(null, -32600, 'Invalid Request: frame exceeds maximum size'));
        }
        break;
      }
      if (nlIdx > MAX_STDIO_FRAME_BYTES) {
        buffer = buffer.slice(nlIdx + 1);
        writeResponse(makeError(null, -32600, 'Invalid Request: frame exceeds maximum size'));
        continue;
      }
      const line = buffer.slice(0, nlIdx).toString('utf8').trim();
      buffer = buffer.slice(nlIdx + 1);
      if (!line) continue;
      try {
        const parsed = JSON.parse(line);
        writeResponse(handleJsonRpcMessage(parsed));
      } catch (err) {
        writeResponse(makeError(null, -32700, 'Parse error', String(err?.message || err)));
      }
    }
  };

  process.stdin.on('data', (chunk) => {
    if (buffer.length + chunk.length > MAX_STDIO_FRAME_BYTES && !buffer.slice(0, 15).toString('utf8').startsWith('Content-Length:')) {
      const nlInChunk = chunk.indexOf(0x0a);
      buffer = nlInChunk === -1 ? Buffer.alloc(0) : chunk.slice(nlInChunk + 1);
      writeResponse(makeError(null, -32600, 'Invalid Request: frame exceeds maximum size'));
      if (buffer.length > 0) processBuffer();
      return;
    }
    buffer = Buffer.concat([buffer, chunk]);
    processBuffer();
  });

  process.stdin.on('end', () => {
    const trailing = buffer.toString('utf8').trim();
    if (trailing && !trailing.startsWith('Content-Length:')) {
      if (Buffer.byteLength(trailing, 'utf8') > MAX_STDIO_FRAME_BYTES) {
        writeResponse(makeError(null, -32600, 'Invalid Request: frame exceeds maximum size'));
        return;
      }
      try {
        const parsed = JSON.parse(trailing);
        writeResponse(handleJsonRpcMessage(parsed));
      } catch (err) {
        writeResponse(makeError(null, -32700, 'Parse error', String(err?.message || err)));
      }
    }
  });
}

// 直接 CLI 実行された場合のみ stdio ループを起動する（import テスト時は起動しない）
const isMain = process.argv[1] && new URL(import.meta.url).pathname === new URL(`file://${process.argv[1]}`).pathname;
if (isMain) {
  startStdioLoop();
}
