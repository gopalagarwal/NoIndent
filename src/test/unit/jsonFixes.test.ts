import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';
import {
  findMissingClosingBracketsFix,
  findTrailingCommaFix,
} from '../../convert/jsonFixes';

describe('findTrailingCommaFix', () => {
  it('finds a trailing comma before }', () => {
    assert.deepEqual(findTrailingCommaFix('{"a":1,}', 7), {
      start: 6,
      end: 7,
      replacement: '',
    });
  });

  it('finds a trailing comma before ] without an offset', () => {
    assert.deepEqual(findTrailingCommaFix('[1,2,]'), {
      start: 4,
      end: 5,
      replacement: '',
    });
  });

  it('returns null when there is no trailing comma', () => {
    assert.equal(findTrailingCommaFix('{"a":1}', 7), null);
  });
});

describe('findMissingClosingBracketsFix', () => {
  it('appends missing closers for unterminated JSON', () => {
    assert.deepEqual(findMissingClosingBracketsFix('{"a": [1, 2'), {
      start: 11,
      end: 11,
      replacement: ']}',
    });
  });

  it('ignores brackets inside strings', () => {
    assert.deepEqual(findMissingClosingBracketsFix('{"a": "}"'), {
      start: 9,
      end: 9,
      replacement: '}',
    });
  });

  it('returns null for balanced JSON or an open string', () => {
    assert.equal(findMissingClosingBracketsFix('{"a": 1}'), null);
    assert.equal(findMissingClosingBracketsFix('{"a": "oops'), null);
  });
});
