import assert from 'node:assert/strict';
import {test} from 'node:test';
import {
  ERROR,
  SUPPORTED_PROTOCOL_VERSIONS,
  handleMcpBody,
  type McpServer,
} from './protocol';

const calls: {name: string; args: Record<string, unknown>}[] = [];

const server: McpServer = {
  info: {name: 'test', version: '1.0.0'},
  instructions: 'Read-only.',
  tools: [
    {name: 'echo', description: 'Echoes', inputSchema: {type: 'object', properties: {}}},
  ],
  async callTool(name, args) {
    calls.push({name, args});
    if (args.fail) return {result: {error: 'bad'}, isError: true};
    if (args.crash) throw new Error('boom');
    return {result: {echoed: args}, isError: false};
  },
};

const request = (id: number | string, method: string, params?: unknown) => ({
  jsonrpc: '2.0',
  id,
  method,
  ...(params !== undefined && {params}),
});

test('initialize echoes a supported protocol version', async () => {
  const response = await handleMcpBody(
    request(1, 'initialize', {protocolVersion: '2025-03-26', capabilities: {}}),
    server,
  );
  assert.deepEqual(response, {
    jsonrpc: '2.0',
    id: 1,
    result: {
      protocolVersion: '2025-03-26',
      capabilities: {tools: {listChanged: false}},
      serverInfo: server.info,
      instructions: 'Read-only.',
    },
  });
});

test('initialize answers an unknown version with the newest', async () => {
  const response = await handleMcpBody(
    request(1, 'initialize', {protocolVersion: '1999-01-01'}),
    server,
  );
  assert.ok(response && !Array.isArray(response) && 'result' in response);
  assert.equal(
    (response.result as {protocolVersion: string}).protocolVersion,
    SUPPORTED_PROTOCOL_VERSIONS[0],
  );
});

test('notifications and client responses get no reply', async () => {
  assert.equal(
    await handleMcpBody({jsonrpc: '2.0', method: 'notifications/initialized'}, server),
    null,
  );
  assert.equal(await handleMcpBody({jsonrpc: '2.0', id: 5, result: {}}, server), null);
});

test('ping and tools/list', async () => {
  assert.deepEqual(await handleMcpBody(request('a', 'ping'), server), {
    jsonrpc: '2.0',
    id: 'a',
    result: {},
  });
  assert.deepEqual(await handleMcpBody(request(2, 'tools/list'), server), {
    jsonrpc: '2.0',
    id: 2,
    result: {tools: server.tools},
  });
});

test('tools/call returns the result as JSON text', async () => {
  calls.length = 0;
  const response = await handleMcpBody(
    request(3, 'tools/call', {name: 'echo', arguments: {from: '2026-01-01'}}),
    server,
  );
  assert.deepEqual(calls, [{name: 'echo', args: {from: '2026-01-01'}}]);
  assert.deepEqual(response, {
    jsonrpc: '2.0',
    id: 3,
    result: {
      content: [{type: 'text', text: '{"echoed":{"from":"2026-01-01"}}'}],
      isError: false,
    },
  });
});

test('tools/call without arguments passes an empty object', async () => {
  calls.length = 0;
  await handleMcpBody(request(3, 'tools/call', {name: 'echo'}), server);
  assert.deepEqual(calls, [{name: 'echo', args: {}}]);
});

test('a tool error is a result with isError', async () => {
  const response = await handleMcpBody(
    request(4, 'tools/call', {name: 'echo', arguments: {fail: true}}),
    server,
  );
  assert.deepEqual(response, {
    jsonrpc: '2.0',
    id: 4,
    result: {content: [{type: 'text', text: '{"error":"bad"}'}], isError: true},
  });
});

test('unknown tools, bad arguments and unknown methods are protocol errors', async () => {
  const codeOf = async (body: unknown) => {
    const response = await handleMcpBody(body, server);
    assert.ok(response && !Array.isArray(response) && 'error' in response);
    return response.error.code;
  };
  assert.equal(await codeOf(request(5, 'tools/call', {name: 'nope'})), ERROR.invalidParams);
  assert.equal(
    await codeOf(request(5, 'tools/call', {name: 'echo', arguments: [1]})),
    ERROR.invalidParams,
  );
  assert.equal(await codeOf(request(5, 'resources/list')), ERROR.methodNotFound);
  assert.equal(await codeOf({jsonrpc: '1.0', id: 5, method: 'ping'}), ERROR.invalidRequest);
  assert.equal(await codeOf({jsonrpc: '2.0', id: {}, method: 'ping'}), ERROR.invalidRequest);
  assert.equal(await codeOf(null), ERROR.invalidRequest);
  assert.equal(await codeOf([]), ERROR.invalidRequest);
});

test('a crashing tool is an internal error that hides the message', async (t) => {
  t.mock.method(console, 'error', () => {});
  const response = await handleMcpBody(
    request(6, 'tools/call', {name: 'echo', arguments: {crash: true}}),
    server,
  );
  assert.deepEqual(response, {
    jsonrpc: '2.0',
    id: 6,
    error: {code: ERROR.internal, message: 'Internal error'},
  });
});

test('a batch answers its requests and skips its notifications', async () => {
  const response = await handleMcpBody(
    [
      request(7, 'ping'),
      {jsonrpc: '2.0', method: 'notifications/initialized'},
      request(8, 'ping'),
    ],
    server,
  );
  assert.deepEqual(response, [
    {jsonrpc: '2.0', id: 7, result: {}},
    {jsonrpc: '2.0', id: 8, result: {}},
  ]);
  assert.equal(
    await handleMcpBody([{jsonrpc: '2.0', method: 'notifications/initialized'}], server),
    null,
  );
});
