/**
 * Beautify / format existing documents in place:
 *   - YAML  -> canonical block YAML, preserving comments and scalar styles
 *   - KYAML -> pretty flow layout (`{}` / `[]`, double-quoted values)
 *   - JSON  -> pretty JSON using the configured indent
 *
 * JSON also accepts "loose" JSON: JSONC comments/trailing commas are parsed
 * tolerantly, and JSON-like YAML (single quotes, unquoted keys, `#` comments)
 * falls back to the YAML parser. When `preserveJsonComments` is set (used for
 * `jsonc` documents) the document is formatted in place with jsonc-parser so
 * comments survive.
 */

import {
  applyEdits,
  format as formatJsonc,
  parse as parseJsonc,
  printParseErrorCode,
  type ParseError,
} from 'jsonc-parser';
import { parseAllDocuments } from 'yaml';
import {
  collectYamlErrors,
  DIAG_CODES,
  diagnoseJson,
  YAML_PARSE_OPTIONS,
} from './diagnose';
import type { Format } from './format';
import { normalizeIndent } from './indent';
import { LineIndex } from './position';
import { formatKyamlDocuments } from './prettyKyaml';
import type { ConvertOptions, DiagnosticInfo } from './types';

export interface BeautifyOptions extends ConvertOptions {
  /**
   * Format JSONC text with jsonc-parser so `//`/`/* *\/` comments are kept.
   * Used for `jsonc` documents; plain JSON ignores it.
   */
  preserveJsonComments?: boolean;
}

export interface BeautifyResult {
  output: string;
  diagnostics: DiagnosticInfo[];
  /** True when JSON was not strictly valid and had to be parsed leniently. */
  repaired: boolean;
}

/** Beautify an existing document in the given format. */
export function beautify(
  source: string,
  format: Format,
  options: BeautifyOptions = {},
): BeautifyResult {
  if (source.trim().length === 0) {
    return { output: source, diagnostics: [], repaired: false };
  }
  const indent = normalizeIndent(options.indent);
  switch (format) {
    case 'yaml':
      return beautifyYaml(source, indent);
    case 'kyaml':
      return beautifyKyaml(source, indent);
    case 'json':
      return beautifyJson(source, indent, options.preserveJsonComments === true);
  }
}

function beautifyYaml(source: string, indent: number): BeautifyResult {
  const index = new LineIndex(source);
  const docs = parseAllDocuments(source, YAML_PARSE_OPTIONS);
  const errors = collectYamlErrors(docs, index);
  if (errors.length > 0) {
    return { output: '', diagnostics: errors, repaired: false };
  }
  if (docs.length === 0) {
    return { output: source, diagnostics: [], repaired: false };
  }
  const parts = docs.map((doc) =>
    doc.toString({ collectionStyle: 'block', indent, lineWidth: 0 }),
  );
  return { output: parts.join(''), diagnostics: [], repaired: false };
}

function beautifyKyaml(source: string, indent: number): BeautifyResult {
  const index = new LineIndex(source);
  const docs = parseAllDocuments(source, YAML_PARSE_OPTIONS);
  const errors = collectYamlErrors(docs, index);
  if (errors.length > 0) {
    return { output: '', diagnostics: errors, repaired: false };
  }
  if (docs.length === 0) {
    return { output: source, diagnostics: [], repaired: false };
  }
  return {
    output: formatKyamlDocuments(docs, { indent }),
    diagnostics: [],
    repaired: false,
  };
}

function jsoncErrorToDiagnostic(
  error: ParseError,
  index: LineIndex,
  source: string,
): DiagnosticInfo {
  const start = Math.max(0, Math.min(error.offset, source.length));
  const end = Math.min(source.length, start + Math.max(error.length, 1));
  const position = index.position(start);
  return {
    message: printParseErrorCode(error.error),
    severity: 'error',
    startOffset: start,
    endOffset: end,
    line: position.line,
    character: position.character,
    code: DIAG_CODES.jsonParseError,
  };
}

function formatJsoncDocument(source: string, indent: number): BeautifyResult {
  const index = new LineIndex(source);
  const errors: ParseError[] = [];
  parseJsonc(source, errors, {
    allowTrailingComma: true,
    disallowComments: false,
  });
  if (errors.length > 0) {
    return {
      output: '',
      diagnostics: errors.map((error) => jsoncErrorToDiagnostic(error, index, source)),
      repaired: false,
    };
  }

  const edits = formatJsonc(source, undefined, {
    tabSize: indent,
    insertSpaces: true,
  });
  let output = applyEdits(source, edits);
  if (!output.endsWith('\n')) {
    output += '\n';
  }
  return { output, diagnostics: [], repaired: false };
}

function beautifyJson(
  source: string,
  indent: number,
  preserveJsonComments: boolean,
): BeautifyResult {
  if (preserveJsonComments) {
    return formatJsoncDocument(source, indent);
  }

  try {
    const value = JSON.parse(source);
    return {
      output: `${JSON.stringify(value, null, indent)}\n`,
      diagnostics: [],
      repaired: false,
    };
  } catch {
    // Fall through to the tolerant parsers.
  }

  // 1. JSONC-compatible loose JSON (trailing commas, // and /* */ comments).
  const jsoncErrors: ParseError[] = [];
  const jsoncValue = parseJsonc(source, jsoncErrors, {
    allowTrailingComma: true,
    disallowComments: false,
  });
  if (jsoncErrors.length === 0) {
    return {
      output: `${JSON.stringify(jsoncValue, null, indent)}\n`,
      diagnostics: [],
      repaired: true,
    };
  }

  // 2. JSON-like YAML (single quotes, unquoted keys, `#` comments).
  const index = new LineIndex(source);
  const docs = parseAllDocuments(source, YAML_PARSE_OPTIONS);
  const yamlErrors = collectYamlErrors(docs, index);
  if (yamlErrors.length === 0 && docs.length === 1) {
    try {
      const value = docs[0].toJS();
      return {
        output: `${JSON.stringify(value, null, indent)}\n`,
        diagnostics: [],
        repaired: true,
      };
    } catch {
      // Fall through to the strict JSON diagnostics below.
    }
  }

  return {
    output: '',
    diagnostics: diagnoseJson(source),
    repaired: false,
  };
}
