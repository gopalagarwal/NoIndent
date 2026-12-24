import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';
import {
  decodeBase64,
  encodeBase64,
  isValidBase64,
} from '../../convert/base64';

describe('base64', () => {
  it('encodes and decodes ASCII', () => {
    assert.equal(encodeBase64('hello'), 'aGVsbG8=');
    assert.equal(decodeBase64('aGVsbG8='), 'hello');
  });

  it('round-trips unicode text', () => {
    const text = 'héllo 🌍 世界\n';
    assert.equal(decodeBase64(encodeBase64(text)), text);
  });

  it('ignores whitespace and accepts unpadded / url-safe input', () => {
    assert.equal(decodeBase64('aGVsbG8=\n'), 'hello');
    assert.equal(decodeBase64('aGVsbG8'), 'hello');
    assert.equal(decodeBase64('Pz8-'), '??>');
  });

  it('rejects invalid base64', () => {
    assert.equal(isValidBase64('not base64!!'), false);
    assert.throws(() => decodeBase64('!!!'));
  });
});
