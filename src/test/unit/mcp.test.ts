import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';
import { spawnSync } from 'node:child_process';
import * as path from 'node:path';

const server = path.resolve(__dirname, '../../mcp-server.js');

function exchange(messages: object[]): Array<{ id?: number; result?: any; error?: any }> {
  const input = messages.map((message) => JSON.stringify(message)).join('\n') + '\n';
  const result = spawnSync(process.execPath, [server], {
    input,
    encoding: 'utf8',
  });
  assert.equal(result.status, 0, result.stderr);
  return result.stdout
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line));
}

describe('MCP server', () => {
  it('handles initialize, tools/list and tools/call', () => {
    const responses = exchange([
      {
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: {
          protocolVersion: '2025-11-25',
          capabilities: {},
          clientInfo: { name: 'test', version: '1' },
        },
      },
      { jsonrpc: '2.0', method: 'notifications/initialized' },
      { jsonrpc: '2.0', id: 2, method: 'tools/list' },
      {
        jsonrpc: '2.0',
        id: 3,
        method: 'tools/call',
        params: {
          name: 'convert_formats',
          arguments: { text: 'a: 1\n', to: 'kyaml' },
        },
      },
    ]);

    // Notifications (no id) get no response.
    assert.equal(responses.length, 3);
    const init = responses.find((r) => r.id === 1)!;
    assert.equal(init.result.serverInfo.name, 'noindent');
    assert.ok(init.result.capabilities.tools);

    const list = responses.find((r) => r.id === 2)!;
    assert.deepEqual(
      list.result.tools.map((tool: { name: string }) => tool.name),
      ['convert_formats', 'beautify_document', 'diagnose_document', 'get_document_stats'],
    );

    const convert = responses.find((r) => r.id === 3)!;
    assert.equal(convert.result.content[0].text, '{\n  a: 1\n}\n');
  });

  it('returns isError for a bad tool call', () => {
    const responses = exchange([
      {
        jsonrpc: '2.0',
        id: 1,
        method: 'tools/call',
        params: {
          name: 'convert_formats',
          arguments: { text: 'a: 1', to: 'nope' },
        },
      },
    ]);
    assert.equal(responses[0].result.isError, true);
    assert.match(responses[0].result.content[0].text, /NoIndent error/);
  });

  it('answers ping', () => {
    const responses = exchange([{ jsonrpc: '2.0', id: 9, method: 'ping' }]);
    assert.deepEqual(responses[0].result, {});
  });
});
