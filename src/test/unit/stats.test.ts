import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';
import { computeStats, formatStats } from '../../convert/stats';

const SAMPLE =
  '# c\nname: app\nports:\n  - 80\n  - 443\nenabled: true\nempty: null\n';

describe('computeStats', () => {
  it('counts keys, collections and scalar types', () => {
    const stats = computeStats(SAMPLE);
    assert.equal(stats.documents, 1);
    assert.equal(stats.keys, 4);
    assert.equal(stats.objects, 1);
    assert.equal(stats.arrays, 1);
    assert.equal(stats.strings, 1);
    assert.equal(stats.numbers, 2);
    assert.equal(stats.booleans, 1);
    assert.equal(stats.nulls, 1);
    assert.equal(stats.maxDepth, 2);
    assert.equal(stats.commentLines, 1);
    assert.equal(stats.lines, 7);
  });

  it('counts multiple documents', () => {
    const stats = computeStats('a: 1\n---\nb: 2\n');
    assert.equal(stats.documents, 2);
    assert.equal(stats.keys, 2);
  });

  it('formats a readable report', () => {
    const text = formatStats(computeStats(SAMPLE));
    assert.match(text, /Mapping keys: 4/);
    assert.match(text, /Max nesting depth: 2/);
  });
});
