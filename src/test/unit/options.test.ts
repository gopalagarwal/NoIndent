import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';
import { convert } from '../../convert/converter';

describe('output options', () => {
  it('honours indent for KYAML', () => {
    const out = convert('a:\n  b: 1\n  c:\n    - 2\n', 'yaml', 'kyaml', {
      indent: 4,
    }).output;
    assert.match(out, /\n {8}b: 1,/);
    assert.match(out, /\n {8}c: \[/);
    assert.match(out, /\n {12}2\n/);
  });

  it('honours indent for JSON', () => {
    const out = convert('a:\n  b: 1\n', 'yaml', 'json', { indent: 4 }).output;
    assert.match(out, /\n {8}"b": 1/);
  });

  it('honours indent for YAML block output', () => {
    const out = convert('{"a":{"b":1}}', 'json', 'yaml', { indent: 4 }).output;
    assert.match(out, /\n {4}b: 1/);
  });

  it('compact JSON fits on one line', () => {
    const out = convert('a: 1\nb:\n  - 2\n', 'yaml', 'json', {
      compact: true,
    }).output;
    assert.equal(out.trim(), '{"a":1,"b":[2]}');
  });

  it('compact KYAML fits on one line', () => {
    const out = convert('a: 1\nb:\n  - two\n', 'yaml', 'kyaml', {
      compact: true,
    }).output;
    assert.equal(out.trim(), '{ a: 1, b: [ "two" ] }');
  });

  it('compact YAML uses flow style on one line', () => {
    const out = convert('{"a":1,"b":[2,3]}', 'json', 'yaml', {
      compact: true,
    }).output;
    assert.equal(out.trim(), '{ a: 1, b: [ 2, 3 ] }');
  });
});
