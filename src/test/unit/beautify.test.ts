import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';
import { beautify } from '../../convert/beautify';

describe('beautify', () => {
  it('pretty-prints JSON with the default indent', () => {
    const result = beautify('{"a":1,"b":[2,3]}', 'json');
    assert.equal(
      result.output,
      '{\n  "a": 1,\n  "b": [\n    2,\n    3\n  ]\n}\n',
    );
    assert.equal(result.repaired, false);
  });

  it('honours a custom indent for JSON', () => {
    const result = beautify('{"a":1}', 'json', { indent: 4 });
    assert.equal(result.output, '{\n    "a": 1\n}\n');
  });

  it('repairs loose JSON with trailing commas', () => {
    const result = beautify('{"a":1,}', 'json');
    assert.equal(result.repaired, true);
    assert.deepEqual(JSON.parse(result.output), { a: 1 });
  });

  it('accepts JSONC comments when not preserving them', () => {
    const result = beautify('{"a":1, // note\n"b":2}', 'json');
    assert.equal(result.repaired, true);
    assert.deepEqual(JSON.parse(result.output), { a: 1, b: 2 });
  });

  it('preserves JSONC comments when requested', () => {
    const result = beautify('{"a":1, // note\n"b":2}', 'json', {
      preserveJsonComments: true,
    });
    assert.match(result.output, /\/\/ note/);
    assert.match(result.output, /"a": 1,/);
    assert.equal(result.repaired, false);
  });

  it('repairs JSON-like YAML (unquoted keys / single quotes)', () => {
    const result = beautify("{a: 'x', b: [1, 2]}", 'json');
    assert.equal(result.repaired, true);
    assert.deepEqual(JSON.parse(result.output), { a: 'x', b: [1, 2] });
  });

  it('beautifies block YAML and preserves comments', () => {
    const result = beautify('# top\na:     1\nb:\n      - x\n      - y\n', 'yaml');
    assert.equal(result.diagnostics.length, 0);
    assert.equal(result.output, '# top\na: 1\nb:\n  - x\n  - y\n');
  });

  it('beautifies KYAML into pretty flow layout', () => {
    const result = beautify('{a: 1, b: "two"}', 'kyaml');
    assert.equal(result.output, '{\n  a: 1,\n  b: "two"\n}\n');
  });

  it('returns diagnostics for invalid JSON', () => {
    const result = beautify('{"a": [1, 2}', 'json');
    assert.ok(result.diagnostics.some((d) => d.severity === 'error'));
    assert.equal(result.output, '');
  });

  it('returns diagnostics for invalid YAML', () => {
    const result = beautify('a: [1,2\n', 'yaml');
    assert.ok(result.diagnostics.some((d) => d.severity === 'error'));
    assert.equal(result.output, '');
  });
});
