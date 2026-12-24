import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';
import { parseDocument } from 'yaml';
import {
  collectAmbiguousScalars,
  unquoteValueStrings,
} from '../../convert/kyaml';

describe('collectAmbiguousScalars', () => {
  it('finds ambiguous plain string values (YAML 1.1 boolean words)', () => {
    const source = [
      'a: yes',
      'b: NO',
      'c: on',
      'd: off',
      'e: true',
      'f: 123',
      'g: "yes"',
      'h: hello',
      '',
    ].join('\n');
    const values = collectAmbiguousScalars(source).map((s) => s.value);
    assert.deepEqual(values.sort(), ['NO', 'off', 'on', 'yes']);
  });

  it('does not flag map keys, numbers, or already-quoted strings', () => {
    const source = 'on: value\nno: 1\n"off": 2\nreplicas: 3\n';
    assert.deepEqual(collectAmbiguousScalars(source), []);
  });

  it('provides a replacement range that quotes only the scalar', () => {
    const source = 'enabled: yes\n';
    const found = collectAmbiguousScalars(source);
    assert.equal(found.length, 1);
    assert.equal(found[0].quoted, '"yes"');

    const fixed =
      source.slice(0, found[0].start) + found[0].quoted + source.slice(found[0].end);
    assert.equal(fixed, 'enabled: "yes"\n');
    // The fix round-trips to the same string value.
    assert.equal(parseDocument(fixed).toJS().enabled, 'yes');
  });
});

describe('unquoteValueStrings', () => {
  it('returns safe single-line values to plain style', () => {
    const doc = parseDocument('{ a: "true", b: "hello world", c: "yes" }\n');
    unquoteValueStrings(doc.contents);
    const out = doc.toString({ collectionStyle: 'block' });
    assert.match(out, /a: "true"/, 'ambiguous string is re-quoted automatically');
    assert.match(out, /b: hello world/);
    assert.match(out, /c: yes/);
  });

  it('keeps multi-line values double-quoted', () => {
    const doc = parseDocument('{ "notes": "line1\\nline2" }\n');
    unquoteValueStrings(doc.contents);
    const out = doc.toString({ collectionStyle: 'block' });
    assert.match(out, /"notes": "line1\\nline2"/);
    assert.ok(!out.includes('line1\n'), 'multi-line value should not become a block scalar');
  });

  it('does not disturb keys', () => {
    const doc = parseDocument('{ "name": "app" }\n');
    unquoteValueStrings(doc.contents);
    const out = doc.toString({ collectionStyle: 'block' });
    assert.match(out, /"name": app/, 'key quoting is preserved, value is unquoted');
  });
});
