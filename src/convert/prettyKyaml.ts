/**
 * Pretty flow-style formatter for KYAML.
 *
 * The `yaml` package can emit flow style, but with `lineWidth: 0` it puts a
 * whole document on a single line, and with wrapping enabled it breaks nested
 * collections onto separate lines (`key:\n  { ... }`). Neither is pleasant to
 * read.
 *
 * This formatter walks the same CST-aware AST and prints flow collections in
 * a JSON-like layout: one entry per line, configurable indentation, opening/
 * closing brackets hugging their content. It is still valid KYAML — `{}` for
 * objects, `[]` for arrays, double-quoted string values — and it preserves the
 * comments that `parseAllDocuments` attaches to AST nodes, as well as anchors,
 * aliases and explicit tags.
 *
 * With `compact: true` it instead emits a single-line flow document.
 */

import {
  isAlias,
  isMap,
  isNode,
  isPair,
  isScalar,
  isSeq,
  type Document,
  type Pair,
  type Scalar,
} from 'yaml';

const DEFAULT_INDENT = 2;

/** Plain-safe map key: no quoting required in flow context. */
const SAFE_KEY = /^[A-Za-z_$][A-Za-z0-9_$./-]*$/;
/** Words that would be re-interpreted if emitted as a bare key. */
const AMBIGUOUS_KEYWORD = /^(?:y|yes|n|no|on|off|true|false|null|~)$/i;

export interface KyamlFormatOptions {
  /** Spaces per indentation level (1–8). Defaults to 2. */
  indent?: number;
  /** Emit a single-line flow document (comments are omitted). */
  compact?: boolean;
}

function resolveIndent(options?: KyamlFormatOptions): number {
  const value = options?.indent;
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 1) {
    return DEFAULT_INDENT;
  }
  return Math.min(8, Math.floor(value));
}

function spaces(count: number): string {
  return ' '.repeat(count);
}

function isPlainScalar(scalar: Scalar): boolean {
  return scalar.type === undefined || scalar.type === 'PLAIN';
}

/** Render a scalar value. Strings are always double-quoted (KYAML rule). */
function formatScalarValue(scalar: Scalar): string {
  const value: unknown = scalar.value;
  if (typeof value === 'string') {
    return JSON.stringify(value);
  }
  if (value === null || value === undefined) {
    return 'null';
  }
  if (typeof value === 'number') {
    if (Number.isNaN(value)) {
      return '.nan';
    }
    if (value === Infinity) {
      return '.inf';
    }
    if (value === -Infinity) {
      return '-.inf';
    }
    // Preserve source spellings such as 0x1F or 1e3 when they were plain.
    if (
      typeof scalar.source === 'string' &&
      scalar.source.length > 0 &&
      isPlainScalar(scalar)
    ) {
      return scalar.source;
    }
    return String(value);
  }
  if (typeof value === 'boolean') {
    return value ? 'true' : 'false';
  }
  if (typeof value === 'bigint') {
    return value.toString();
  }
  if (value instanceof Date) {
    return JSON.stringify(value.toISOString());
  }
  return JSON.stringify(String(value));
}

function formatTag(tag: string): string {
  if (tag.startsWith('tag:yaml.org,2002:')) {
    return `!!${tag.slice('tag:yaml.org,2002:'.length)}`;
  }
  if (tag.startsWith('!')) {
    return tag;
  }
  return `!<${tag}>`;
}

/** Anchor and explicit-tag properties that precede a node. */
function formatProperties(node: { anchor?: string; tag?: string }): string {
  let prefix = '';
  if (node.anchor) {
    prefix += `&${node.anchor} `;
  }
  if (node.tag) {
    prefix += `${formatTag(node.tag)} `;
  }
  return prefix;
}

function commentBody(comment: string): string[] {
  return comment.split('\n').map((line) => {
    const trimmed = line.trim();
    return trimmed.length === 0 ? '#' : `# ${trimmed}`;
  });
}

function pushComment(
  out: string[],
  comment: string | null | undefined,
  indent: number,
): void {
  if (!comment) {
    return;
  }
  for (const text of commentBody(comment)) {
    out.push(spaces(indent) + text);
  }
}

function inlineComment(comment: string | null | undefined): string {
  if (!comment) {
    return '';
  }
  const trimmed = comment.trim();
  return trimmed.length === 0 ? ' #' : ` # ${trimmed}`;
}

/** Render a map key: plain when safe, double-quoted otherwise. */
function formatKey(node: unknown): string {
  if (isScalar(node)) {
    const value: unknown = node.value;
    if (typeof value === 'string') {
      if (SAFE_KEY.test(value) && !AMBIGUOUS_KEYWORD.test(value)) {
        return value;
      }
      return JSON.stringify(value);
    }
    return formatScalarValue(node);
  }
  // Complex key: flatten any flow rendering to a single line.
  return renderFlowNode(node, 0, DEFAULT_INDENT).replace(/\s*\n\s*/g, ' ');
}

function renderPair(
  pair: Pair,
  indent: number,
  isLast: boolean,
  step: number,
): string[] {
  const out: string[] = [];
  const key = pair.key;
  const value = pair.value;

  pushComment(out, isNode(key) ? key.commentBefore : undefined, indent);
  pushComment(out, isNode(value) ? value.commentBefore : undefined, indent);

  const needsBlank =
    (isNode(key) && key.spaceBefore) || (isNode(value) && value.spaceBefore);
  if (needsBlank) {
    out.push('');
  }

  let line =
    spaces(indent) +
    formatKey(key) +
    ': ' +
    renderFlowNode(value, indent, step);
  if (!isLast) {
    line += ',';
  }
  const inline =
    (isNode(value) && value.comment) || (isNode(key) && key.comment) || null;
  line += inlineComment(inline);
  out.push(line);
  return out;
}

function renderSeqItem(
  item: unknown,
  indent: number,
  isLast: boolean,
  step: number,
): string[] {
  const out: string[] = [];
  pushComment(out, isNode(item) ? item.commentBefore : undefined, indent);
  if (isNode(item) && item.spaceBefore) {
    out.push('');
  }

  let body: string;
  if (isPair(item)) {
    body = formatKey(item.key) + ': ' + renderFlowNode(item.value, indent, step);
  } else {
    body = renderFlowNode(item, indent, step);
  }

  let line = spaces(indent) + body;
  if (!isLast) {
    line += ',';
  }
  if (isNode(item) && item.comment) {
    line += inlineComment(item.comment);
  }
  out.push(line);
  return out;
}

/**
 * Render one node in prettified flow style. `indent` is the indentation of
 * the line the node starts on (a nested collection is printed with its
 * closing bracket at that indentation).
 */
export function renderFlowNode(
  node: unknown,
  indent: number,
  step: number = DEFAULT_INDENT,
): string {
  if (node === null || node === undefined) {
    return 'null';
  }
  if (isAlias(node)) {
    return `*${node.source}`;
  }

  const props = formatProperties(node as { anchor?: string; tag?: string });

  if (isScalar(node)) {
    return props + formatScalarValue(node);
  }

  if (isMap(node)) {
    if (node.items.length === 0) {
      return props + '{}';
    }
    const lines: string[] = [props + '{'];
    const inner = indent + step;
    for (let i = 0; i < node.items.length; i++) {
      lines.push(
        ...renderPair(node.items[i], inner, i === node.items.length - 1, step),
      );
    }
    lines.push(spaces(indent) + '}');
    return lines.join('\n');
  }

  if (isSeq(node)) {
    if (node.items.length === 0) {
      return props + '[]';
    }
    const lines: string[] = [props + '['];
    const inner = indent + step;
    for (let i = 0; i < node.items.length; i++) {
      lines.push(
        ...renderSeqItem(node.items[i], inner, i === node.items.length - 1, step),
      );
    }
    lines.push(spaces(indent) + ']');
    return lines.join('\n');
  }

  return 'null';
}

/** Single-line flow rendering used by `compact` mode. */
function renderCompactNode(node: unknown): string {
  if (node === null || node === undefined) {
    return 'null';
  }
  if (isAlias(node)) {
    return `*${node.source}`;
  }

  const props = formatProperties(node as { anchor?: string; tag?: string });

  if (isScalar(node)) {
    return props + formatScalarValue(node);
  }

  if (isMap(node)) {
    if (node.items.length === 0) {
      return props + '{}';
    }
    const entries = node.items.map(
      (pair) => formatKey(pair.key) + ': ' + renderCompactNode(pair.value),
    );
    return props + `{ ${entries.join(', ')} }`;
  }

  if (isSeq(node)) {
    if (node.items.length === 0) {
      return props + '[]';
    }
    const entries = node.items.map((item) =>
      isPair(item)
        ? formatKey(item.key) + ': ' + renderCompactNode(item.value)
        : renderCompactNode(item),
    );
    return props + `[ ${entries.join(', ')} ]`;
  }

  return 'null';
}

/** Pretty-format a single parsed document. */
export function formatKyamlDocument(
  doc: Document,
  options: KyamlFormatOptions = {},
): string {
  if (options.compact) {
    if (doc.contents === null || doc.contents === undefined) {
      return '';
    }
    return renderCompactNode(doc.contents);
  }

  const step = resolveIndent(options);
  const lines: string[] = [];
  if (doc.commentBefore) {
    pushComment(lines, doc.commentBefore, 0);
  }
  if (doc.contents !== null && doc.contents !== undefined) {
    // A comment right after a `---` separator attaches to the root node.
    if (isNode(doc.contents) && doc.contents.commentBefore) {
      pushComment(lines, doc.contents.commentBefore, 0);
    }
    lines.push(renderFlowNode(doc.contents, 0, step));
  }
  if (doc.comment) {
    pushComment(lines, doc.comment, 0);
  }
  return lines.join('\n');
}

/** Pretty-format a stream of documents, separating them with `---`. */
export function formatKyamlDocuments(
  docs: readonly Document[],
  options: KyamlFormatOptions = {},
): string {
  return docs.map((doc) => formatKyamlDocument(doc, options)).join('\n---\n') + '\n';
}
