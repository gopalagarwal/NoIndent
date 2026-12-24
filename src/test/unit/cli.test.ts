import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';
import { spawnSync } from 'node:child_process';
import * as path from 'node:path';

const cli = path.resolve(__dirname, '../../cli.js');

function run(args: string[], input?: string): {
  status: number | null;
  stdout: string;
  stderr: string;
} {
  const result = spawnSync(process.execPath, [cli, ...args], {
    input,
    encoding: 'utf8',
  });
  return { status: result.status, stdout: result.stdout, stderr: result.stderr };
}

describe('CLI', () => {
  it('converts stdin from YAML to KYAML', () => {
    const result = run(['convert', '--from', 'yaml', '--to', 'kyaml'], 'a: 1\n');
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stdout, '{\n  a: 1\n}\n');
  });

  it('prints a JSON envelope with --json', () => {
    const result = run(['convert', '--to', 'json', '--json'], 'a: 1\n');
    assert.equal(result.status, 0, result.stderr);
    const envelope = JSON.parse(result.stdout) as {
      ok: boolean;
      output: string;
      lossy: boolean;
    };
    assert.equal(envelope.ok, true);
    assert.equal(envelope.lossy, true);
    assert.deepEqual(JSON.parse(envelope.output), { a: 1 });
  });

  it('beautifies stdin JSON', () => {
    const result = run(['beautify', '--format', 'json'], '{"a":1,"b":[2,3]}');
    assert.equal(result.status, 0, result.stderr);
    assert.equal(
      result.stdout,
      '{\n  "a": 1,\n  "b": [\n    2,\n    3\n  ]\n}\n',
    );
  });

  it('exits 1 and emits diagnostics for invalid YAML', () => {
    const result = run(['diagnose', '--format', 'yaml'], 'a: [1,2\n');
    assert.equal(result.status, 1);
    const diagnostics = JSON.parse(result.stdout) as Array<{ severity: string }>;
    assert.ok(diagnostics.some((d) => d.severity === 'error'));
  });

  it('prints help and version', () => {
    const help = run(['--help']);
    assert.equal(help.status, 0);
    assert.match(help.stdout, /Usage:/);
    const version = run(['--version']);
    assert.equal(version.status, 0);
    assert.match(version.stdout.trim(), /^\d+\.\d+\.\d+$/);
  });
});
