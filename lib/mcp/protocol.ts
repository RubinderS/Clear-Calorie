// A minimal Model Context Protocol server: stateless JSON-RPC over HTTP POST
// (the Streamable HTTP transport, answering with plain JSON, never SSE), with
// tools only. See https://modelcontextprotocol.io/specification.

/** Newest first; a client asking for another version gets the newest. */
export const SUPPORTED_PROTOCOL_VERSIONS = [
  '2025-11-25',
  '2025-06-18',
  '2025-03-26',
  '2024-11-05',
] as const;

export const ERROR = {
  parse: -32700,
  invalidRequest: -32600,
  methodNotFound: -32601,
  invalidParams: -32602,
  internal: -32603,
} as const;

type JsonRpcId = string | number | null;

type JsonRpcResponse = {jsonrpc: '2.0'; id: JsonRpcId} & (
  | {result: unknown}
  | {error: {code: number; message: string}}
);

export type McpTool = {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  annotations?: Record<string, unknown>;
};

export type McpServer = {
  info: {name: string; title?: string; version: string};
  /** Read by the client's model before it uses the tools. */
  instructions?: string;
  tools: readonly McpTool[];
  /** Runs a listed tool. A failure the model can act on is `isError`, not a throw. */
  callTool(
    name: string,
    args: Record<string, unknown>,
  ): Promise<{result: unknown; isError: boolean}>;
};

class RpcError extends Error {
  constructor(
    readonly code: number,
    message: string,
  ) {
    super(message);
  }
}

export function rpcError(id: JsonRpcId, code: number, message: string): JsonRpcResponse {
  return {jsonrpc: '2.0', id, error: {code, message}};
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isId = (value: unknown): value is string | number =>
  typeof value === 'string' || typeof value === 'number';

async function dispatch(
  method: string,
  params: Record<string, unknown>,
  server: McpServer,
): Promise<unknown> {
  switch (method) {
    case 'initialize': {
      const requested = params.protocolVersion;
      const protocolVersion = SUPPORTED_PROTOCOL_VERSIONS.find((v) => v === requested)
        ?? SUPPORTED_PROTOCOL_VERSIONS[0];
      return {
        protocolVersion,
        capabilities: {tools: {listChanged: false}},
        serverInfo: server.info,
        ...(server.instructions && {instructions: server.instructions}),
      };
    }
    case 'ping':
      return {};
    case 'tools/list':
      return {tools: server.tools};
    case 'tools/call': {
      const {name, arguments: args = {}} = params;
      if (typeof name !== 'string' || !server.tools.some((tool) => tool.name === name)) {
        throw new RpcError(ERROR.invalidParams, `Unknown tool: ${String(name)}`);
      }
      if (!isObject(args)) {
        throw new RpcError(ERROR.invalidParams, 'arguments must be an object');
      }
      const {result, isError} = await server.callTool(name, args);
      return {
        content: [{type: 'text', text: JSON.stringify(result)}],
        isError,
      };
    }
    default:
      throw new RpcError(ERROR.methodNotFound, `Method not found: ${method}`);
  }
}

/** The response to one message, or null for a notification or a response. */
async function handleMessage(
  message: unknown,
  server: McpServer,
): Promise<JsonRpcResponse | null> {
  if (!isObject(message) || message.jsonrpc !== '2.0') {
    return rpcError(null, ERROR.invalidRequest, 'Invalid request');
  }
  // A response to a request of ours; this server never sends any.
  if (!('method' in message)) return null;
  const {id, method, params = {}} = message;
  // A notification (e.g. notifications/initialized) needs no reply.
  if (id === undefined) return null;
  if (!isId(id) || typeof method !== 'string' || !isObject(params)) {
    return rpcError(isId(id) ? id : null, ERROR.invalidRequest, 'Invalid request');
  }
  try {
    return {jsonrpc: '2.0', id, result: await dispatch(method, params, server)};
  } catch (error) {
    if (error instanceof RpcError) return rpcError(id, error.code, error.message);
    console.error(`MCP ${method} failed:`, error);
    return rpcError(id, ERROR.internal, 'Internal error');
  }
}

/**
 * Answers a parsed POST body: one message or a batch. Null means there is
 * nothing to send back (only notifications), which is HTTP 202.
 */
export async function handleMcpBody(
  body: unknown,
  server: McpServer,
): Promise<JsonRpcResponse | JsonRpcResponse[] | null> {
  if (!Array.isArray(body)) return handleMessage(body, server);
  if (!body.length) return rpcError(null, ERROR.invalidRequest, 'Empty batch');
  const responses = await Promise.all(body.map((message) => handleMessage(message, server)));
  const sent = responses.filter((response) => response !== null);
  return sent.length ? sent : null;
}
