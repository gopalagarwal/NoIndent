/**
 * The conversion engine. Pure and VS Code-independent.
 *
 * Strategy:
 *   - YAML/KYAML sources are parsed with the `yaml` package's CST-aware
 *     `parseAllDocuments`, which preserves comments and node structure, and
 *     re-serialised with per-format options.
 *   - KYAML is produced with flow collections (`{}`/`[]`) and double-quoted
 *     string values; YAML with block collections and plain strings.
 *   - JSON is produced/consumed with the native JSON parser. Anything routed
 *     through JSON is marked lossy (comments, tags, anchors, multi-doc
 *     streams, and YAML-specific scalar types cannot be represented).
 */

import {
  Document,
  parseAllDocuments,
  stringify,
  type ToStringOptions,
} from 'yaml';
import { collectYamlErrors, YAML_PARSE_OPTIONS } from './diagnose';
import type { Format } from './format';
import { normalizeIndent } from './indent';
import { unquoteValueStrings } from './kyaml';
import { LineIndex } from './position';
import {
  formatKyamlDocument,
  formatKyamlDocuments,
} from './prettyKyaml';
import type { ConversionResult, ConvertOptions, DiagnosticInfo } from './types';

/** Convert source text between formats. */
export function convert(
  source: string,
  from: Format,
  to: Format,
  options: ConvertOptions = {},
): ConversionResult {
  const indent = normalizeIndent(options.indent);
  const compact = options.compact === true;
  if (source.trim().length === 0) {
    return {
      output: '',
      lossy: false,
      lossyReasons: [],
      diagnostics: [],
      documentCount: 0,
    };
  }

  if (from === to) {
    return {
      output: source,
      lossy: false,
      lossyReasons: [],
      diagnostics: [],
      documentCount: 1,
    };
  }

  if (to === 'json') {
    return yamlToJson(source, indent, compact);
  }
  if (from === 'json') {
    return jsonToYaml(source, to, indent, compact);
  }
  return yamlToYaml(source, to, indent, compact);
}

function yamlToJson(
  source: string,
  indent: number,
  compact: boolean,
): ConversionResult {
  const index = new LineIndex(source);
  const docs = parseAllDocuments(source, YAML_PARSE_OPTIONS);
  const errors = collectYamlErrors(docs, index);
  if (errors.length > 0) {
    return {
      output: '',
      lossy: true,
      lossyReasons: [],
      diagnostics: errors,
      documentCount: docs.length,
    };
  }

  let values: unknown[];
  try {
    values = docs.map((doc) => doc.toJS());
  } catch (error) {
    return {
      output: '',
      lossy: true,
      lossyReasons: [],
      diagnostics: [unexpectedError(error, source, index)],
      documentCount: docs.length,
    };
  }

  if (values.length === 0) {
    return {
      output: '',
      lossy: true,
      lossyReasons: ['No YAML documents found (comment-only input).'],
      diagnostics: [],
      documentCount: 0,
    };
  }

  const space = compact ? 0 : indent;
  const output =
    (values.length === 1
      ? JSON.stringify(values[0], null, space)
      : JSON.stringify(values, null, space)) + '\n';

  return {
    output,
    lossy: true,
    lossyReasons: buildJsonLossyReasons(source, values.length),
    diagnostics: [],
    documentCount: values.length,
  };
}

function jsonToYaml(
  source: string,
  to: 'yaml' | 'kyaml',
  indent: number,
  compact: boolean,
): ConversionResult {
  let value: unknown;
  try {
    value = JSON.parse(source);
  } catch (error) {
    const index = new LineIndex(source);
    return {
      output: '',
      lossy: false,
      lossyReasons: [],
      diagnostics: [jsonError(error, source, index)],
      documentCount: 0,
    };
  }

  let output: string;
  if (to === 'kyaml') {
    output = formatKyamlDocument(new Document(value), { indent, compact }) + '\n';
  } else {
    const yamlOptions: ToStringOptions = compact
      ? { collectionStyle: 'flow', lineWidth: 0 }
      : { collectionStyle: 'block', indent };
    output = stringify(value, yamlOptions);
  }

  return {
    output,
    lossy: false,
    lossyReasons: [],
    diagnostics: [],
    documentCount: 1,
  };
}

function yamlToYaml(
  source: string,
  to: 'yaml' | 'kyaml',
  indent: number,
  compact: boolean,
): ConversionResult {
  const index = new LineIndex(source);
  const docs = parseAllDocuments(source, YAML_PARSE_OPTIONS);
  const errors = collectYamlErrors(docs, index);
  if (errors.length > 0) {
    return {
      output: '',
      lossy: false,
      lossyReasons: [],
      diagnostics: errors,
      documentCount: docs.length,
    };
  }

  if (docs.length === 0) {
    return {
      output: source,
      lossy: false,
      lossyReasons: [],
      diagnostics: [],
      documentCount: 0,
    };
  }

  if (to === 'kyaml') {
    return {
      output: formatKyamlDocuments(docs, { indent, compact }),
      lossy: false,
      lossyReasons: [],
      diagnostics: [],
      documentCount: docs.length,
    };
  }

  const yamlOptions: ToStringOptions = compact
    ? { collectionStyle: 'flow', lineWidth: 0 }
    : { collectionStyle: 'block', indent };
  const parts: string[] = [];
  for (const doc of docs) {
    unquoteValueStrings(doc.contents);
    // `Document.toString` already emits the leading `---`/`...` markers for
    // every document that needs one, so no separator of our own is required.
    parts.push(doc.toString(yamlOptions));
  }

  return {
    output: parts.join(''),
    lossy: false,
    lossyReasons: [],
    diagnostics: [],
    documentCount: docs.length,
  };
}

/** Heuristic reasons for lossiness when collapsing YAML/KYAML into JSON. */
function buildJsonLossyReasons(source: string, documentCount: number): string[] {
  const reasons: string[] = [];
  if (documentCount > 1) {
    reasons.push('The multi-document stream was combined into a single JSON array.');
  }
  if (/^\s*#/m.test(source)) {
    reasons.push('Comments are not representable in JSON and were removed.');
  }
  if (/(&[A-Za-z0-9_-]+|\*[A-Za-z0-9_-]+|<<\s*:)/.test(source)) {
    reasons.push('Anchors, aliases, and merge keys were resolved and inlined.');
  }
  if (/!\S/.test(source)) {
    reasons.push('Custom YAML tags were dropped.');
  }
  reasons.push('YAML-specific scalar types (dates, binary, etc.) may be converted.');
  return reasons;
}

function jsonError(
  error: unknown,
  source: string,
  index: LineIndex,
): DiagnosticInfo {
  const message = error instanceof Error ? error.message : String(error);
  const match = /position\s+(\d+)/i.exec(message);
  const offset = match ? parseInt(match[1], 10) : source.length;
  const position = index.position(offset);
  return {
    message,
    severity: 'error',
    startOffset: offset,
    endOffset: Math.min(offset + 1, source.length),
    line: position.line,
    character: position.character,
    code: 'noindent.jsonParseError',
  };
}

function unexpectedError(
  error: unknown,
  source: string,
  index: LineIndex,
): DiagnosticInfo {
  const message = error instanceof Error ? error.message : String(error);
  const position = index.position(0);
  return {
    message: `NoIndent conversion failed: ${message}`,
    severity: 'error',
    startOffset: 0,
    endOffset: source.length,
    line: position.line,
    character: position.character,
    code: 'noindent.conversionError',
  };
}
