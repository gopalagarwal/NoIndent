import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';
import { parse, parseAllDocuments } from 'yaml';
import { convert } from '../../convert/converter';
import type { ConversionResult } from '../../convert/types';

function assertNoErrors(result: ConversionResult): void {
  const errors = result.diagnostics.filter((d) => d.severity === 'error');
  assert.deepEqual(
    errors,
    [],
    `expected no errors, got: ${JSON.stringify(errors, null, 2)}`,
  );
}

/** Assert two YAML/KYAML/JSON inputs parse to the same JS value. */
function assertSameValue(expected: string, actual: string): void {
  assert.deepEqual(parse(actual), parse(expected));
}

const YAML_SOURCE = [
  '# deployment comment',
  'name: my-app',
  'enabled: "yes"',
  'replicas: 3',
  'labels:',
  '  app: web',
  '  env: prod',
  'ports:',
  '  - 80',
  '  - 443',
  '',
].join('\n');

describe('YAML → KYAML', () => {
  it('produces flow collections and double-quoted string values', () => {
    const result = convert(YAML_SOURCE, 'yaml', 'kyaml');
    assertNoErrors(result);
    assert.equal(result.lossy, false);

    const out = result.output;
    assert.ok(out.trimStart().startsWith('{'), 'expected a flow map');
    assert.match(
      out,
      /ports: \[\n\s+80,\n\s+443\n\s+\]/,
      'expected a multi-line flow sequence',
    );
    assert.ok(out.split('\n').length > 3, 'expected multi-line output');
    assert.match(out, /"my-app"/, 'string value should be double-quoted');
    assert.match(out, /"web"/, 'nested string value should be double-quoted');
    assert.match(out, /replicas: 3/, 'numbers should stay unquoted');
    assertSameValue(YAML_SOURCE, out);
  });

  it('preserves comments', () => {
    const out = convert(YAML_SOURCE, 'yaml', 'kyaml').output;
    assert.match(out, /# deployment comment/);
  });
});

describe('beautified KYAML layout', () => {
  it('renders JSON-like multi-line layout (one entry per line)', () => {
    const json =
      '{"a":1,"b":"two","c":[1,2],"d":{"e":"f"},"g":{},"h":[]}';
    const out = convert(json, 'json', 'kyaml').output;

    assert.equal(
      out,
      [
        '{',
        '  a: 1,',
        '  b: "two",',
        '  c: [',
        '    1,',
        '    2',
        '  ],',
        '  d: {',
        '    e: "f"',
        '  },',
        '  g: {},',
        '  h: []',
        '}',
        '',
      ].join('\n'),
    );
    assert.deepEqual(parse(out), JSON.parse(json));
  });

  it('keeps anchors, aliases and explicit tags semantically intact', () => {
    const source = 'base: &b\n  x: 1\ncopy: *b\ntagged: !!str hi\n';
    const out = convert(source, 'yaml', 'kyaml').output;

    assert.match(out, /&b/);
    assert.match(out, /\*b/);
    assert.match(out, /!!str/);
    assert.deepEqual(parse(out), parse(source));
  });

  it('preserves a comment attached right after a --- separator', () => {
    const out = convert('a: 1\n---\n# second doc\nkind: Service\n', 'yaml', 'kyaml').output;
    assert.match(out, /# second doc/);
  });

  it('formats a root scalar as a double-quoted value', () => {
    const out = convert('hello', 'yaml', 'kyaml').output;
    assert.equal(out, '"hello"\n');
  });
});

describe('KYAML → YAML', () => {
  it('produces block style with plain strings and round-trips', () => {
    const kyaml = '{ name: "my-app", enabled: "yes", replicas: 3, ports: [ 80, 443 ] }\n';
    const result = convert(kyaml, 'kyaml', 'yaml');
    assertNoErrors(result);
    assert.equal(result.lossy, false);

    const out = result.output;
    assert.ok(!out.trimStart().startsWith('{'), 'expected block (no flow braces)');
    assert.match(out, /^name: my-app$/m);
    assert.match(out, /^enabled: yes$/m, 'quotes should be removed where safe');
    assert.match(out, /^replicas: 3$/m);
    assertSameValue(kyaml, out);
  });
});

describe('YAML → JSON', () => {
  it('converts to valid JSON and marks lossy', () => {
    const result = convert(YAML_SOURCE, 'yaml', 'json');
    assertNoErrors(result);
    assert.equal(result.lossy, true);
    assert.ok(result.lossyReasons.length > 0);

    assert.deepEqual(JSON.parse(result.output), parse(YAML_SOURCE));
  });
});

describe('JSON → YAML', () => {
  it('converts to block YAML', () => {
    const json = '{"name":"my-app","replicas":3,"ports":[80,443]}';
    const result = convert(json, 'json', 'yaml');
    assertNoErrors(result);
    assert.equal(result.lossy, false);

    const out = result.output;
    assert.ok(!out.includes('{'), 'expected block style');
    assert.match(out, /^name: my-app$/m);
    assert.deepEqual(parse(result.output), JSON.parse(json));
  });
});

describe('KYAML → JSON', () => {
  it('converts flow-style KYAML to JSON and marks lossy', () => {
    const kyaml = '{ "name": "my-app", "replicas": 3 }\n';
    const result = convert(kyaml, 'kyaml', 'json');
    assertNoErrors(result);
    assert.equal(result.lossy, true);

    assert.deepEqual(JSON.parse(result.output), { name: 'my-app', replicas: 3 });
  });
});

describe('JSON → KYAML', () => {
  it('produces flow style with double-quoted string values', () => {
    const json = '{"name":"my-app","replicas":3,"labels":{"app":"web"}}';
    const result = convert(json, 'json', 'kyaml');
    assertNoErrors(result);
    assert.equal(result.lossy, false);

    const out = result.output;
    assert.match(out, /\{/);
    assert.match(out, /"my-app"/);
    assert.match(out, /"web"/);
    assert.match(out, /replicas: 3/);
    assert.ok(out.split('\n').length > 4, 'expected multi-line output, not a single line');
    assert.ok(out.endsWith('\n'), 'expected trailing newline');
    assert.deepEqual(parse(result.output), JSON.parse(json));
  });
});

describe('multi-document streams', () => {
  const multi = 'a: 1\n---\nb: 2\n---\nc: 3\n';

  it('YAML → JSON collapses into a JSON array', () => {
    const result = convert(multi, 'yaml', 'json');
    assertNoErrors(result);
    assert.equal(result.documentCount, 3);
    assert.equal(result.lossy, true);
    assert.deepEqual(JSON.parse(result.output), [{ a: 1 }, { b: 2 }, { c: 3 }]);
  });

  it('YAML → KYAML preserves the --- separators', () => {
    const result = convert(multi, 'yaml', 'kyaml');
    assertNoErrors(result);
    assert.equal(result.documentCount, 3);
    assert.equal(result.output.split('---').length, 3);

    const docs = parseAllDocuments(result.output);
    assert.equal(docs.length, 3);
    assert.deepEqual(
      docs.map((d) => d.toJS()),
      [{ a: 1 }, { b: 2 }, { c: 3 }],
    );
  });

  it('KYAML → YAML preserves the --- separators', () => {
    const multiKyaml = '{ "a": 1 }\n---\n{ "b": 2 }\n';
    const result = convert(multiKyaml, 'kyaml', 'yaml');
    assertNoErrors(result);
    assert.equal(result.output.split('---').length, 2);

    const docs = parseAllDocuments(result.output);
    assert.equal(docs.length, 2);
    assert.deepEqual(
      docs.map((d) => d.toJS()),
      [{ a: 1 }, { b: 2 }],
    );
  });
});

describe('error cases', () => {
  it('returns diagnostics and empty output for invalid YAML', () => {
    const result = convert('a: 1\nb: [unclosed\nc: 2\n', 'yaml', 'kyaml');
    assert.ok(
      result.diagnostics.some((d) => d.severity === 'error'),
      'expected at least one error diagnostic',
    );
    assert.equal(result.output, '');
  });

  it('returns diagnostics and empty output for invalid JSON', () => {
    const result = convert('{"a": }', 'json', 'yaml');
    assert.ok(
      result.diagnostics.some((d) => d.severity === 'error'),
      'expected at least one error diagnostic',
    );
    assert.equal(result.output, '');
  });

  it('does not mark JSON → YAML as lossy (nothing to lose)', () => {
    const result = convert('{"a": 1}', 'json', 'yaml');
    assertNoErrors(result);
    assert.equal(result.lossy, false);
  });
});
