import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';
import { diagnoseJson, diagnoseYaml, DIAG_CODES } from '../../convert/diagnose';

describe('diagnoseYaml', () => {
  it('reports syntax errors with in-bounds ranges', () => {
    const source = 'a: 1\nb: [unclosed\nc: 2\n';
    const diagnostics = diagnoseYaml(source, { lintAmbiguous: false });
    const errors = diagnostics.filter((d) => d.severity === 'error');
    assert.ok(errors.length > 0, 'expected at least one error');

    for (const error of errors) {
      assert.equal(error.code, DIAG_CODES.yamlParseError);
      assert.ok(error.startOffset >= 0);
      assert.ok(error.endOffset <= source.length);
      assert.ok(error.endOffset >= error.startOffset);
    }
  });

  it('reports ambiguous scalar warnings with accurate ranges', () => {
    const source = 'enabled: yes\n';
    const diagnostics = diagnoseYaml(source);
    const warnings = diagnostics.filter((d) => d.severity === 'warning');
    assert.equal(warnings.length, 1);
    assert.equal(warnings[0].code, DIAG_CODES.ambiguousScalar);
    assert.equal(warnings[0].startOffset, source.indexOf('yes'));
    assert.equal(warnings[0].endOffset, source.indexOf('yes') + 3);
    assert.equal(warnings[0].line, 0);
  });

  it('returns nothing for clean YAML', () => {
    assert.deepEqual(diagnoseYaml('name: my-app\nreplicas: 3\n'), []);
  });
});

describe('diagnoseJson', () => {
  it('returns no diagnostics for valid JSON', () => {
    assert.deepEqual(diagnoseJson('{"a": 1, "b": [1, 2]}'), []);
  });

  it('reports a syntax error for invalid JSON', () => {
    const diagnostics = diagnoseJson('{\n  "a": }\n');
    assert.equal(diagnostics.length, 1);
    assert.equal(diagnostics[0].severity, 'error');
    assert.equal(diagnostics[0].code, DIAG_CODES.jsonParseError);
    assert.ok(diagnostics[0].startOffset >= 0);
    assert.ok(diagnostics[0].endOffset <= '{\n  "a": }\n'.length);
  });
});
