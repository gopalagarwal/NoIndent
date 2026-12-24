/**
 * KYAML-specific rules.
 *
 * KYAML is Kubernetes' safer, flow-style YAML subset:
 *   - `{}` for objects and `[]` for arrays (flow collections),
 *   - double-quoted string values.
 *
 * This module implements the AST traversal that returns string *values* to
 * plain style (without touching keys), and the lint rule that flags plain
 * scalars whose meaning differs between the YAML 1.1 and 1.2 core schemas
 * (`y`, `yes`, `n`, `no`, `on`, `off`).
 */

import {
  isMap,
  isPair,
  isScalar,
  isSeq,
  parseAllDocuments,
  type Scalar,
} from 'yaml';

/** YAML 1.1 boolean words that YAML 1.2 core schema reads as plain strings. */
export const AMBIGUOUS_SCALAR_RE = /^(y|yes|n|no|on|off)$/i;

/** A plain ambiguous scalar together with the text that would fix it. */
export interface AmbiguousScalar {
  /** Offset of the first character of the scalar (inclusive). */
  start: number;
  /** Offset one past the last character of the scalar (exclusive). */
  end: number;
  /** The parsed string value. */
  value: string;
  /** The double-quoted replacement text (JSON.stringify escaping). */
  quoted: string;
}

/**
 * Visit every scalar *value* (including sequence items and the root scalar)
 * in the tree, skipping map keys, aliases, and collection nodes themselves.
 */
function walkValues(node: unknown, visit: (scalar: Scalar) => void): void {
  if (isScalar(node)) {
    visit(node);
  } else if (isMap(node)) {
    for (const item of node.items) {
      if (isPair(item)) {
        walkValues(item.value, visit);
      }
    }
  } else if (isSeq(node)) {
    for (const item of node.items) {
      walkValues(item, visit);
    }
  }
}

/**
 * Return string values to plain style for idiomatic block YAML. Multi-line
 * strings stay double-quoted (plain scalars cannot span lines cleanly). The
 * stringifier re-quotes any value that would otherwise change type (e.g.
 * `"true"`, `"123"`, `"null"`).
 */
export function unquoteValueStrings(root: unknown): void {
  walkValues(root, (scalar) => {
    if (
      typeof scalar.value === 'string' &&
      (scalar.type === 'QUOTE_DOUBLE' || scalar.type === 'QUOTE_SINGLE') &&
      !scalar.value.includes('\n')
    ) {
      scalar.type = 'PLAIN';
    }
  });
}

/**
 * Find all plain scalar values whose text is ambiguous between YAML 1.1 and
 * 1.2 (e.g. `yes`, `NO`, `on`, `off`). `range[1]` (value-end) is used so the
 * replacement never swallows a trailing newline.
 */
export function collectAmbiguousScalars(source: string): AmbiguousScalar[] {
  const result: AmbiguousScalar[] = [];
  const docs = parseAllDocuments(source, {
    prettyErrors: false,
    uniqueKeys: false,
  });
  for (const doc of docs) {
    walkValues(doc.contents, (scalar) => {
      const plain = scalar.type === undefined || scalar.type === 'PLAIN';
      if (
        plain &&
        typeof scalar.value === 'string' &&
        AMBIGUOUS_SCALAR_RE.test(scalar.value) &&
        scalar.range
      ) {
        result.push({
          start: scalar.range[0],
          end: scalar.range[1],
          value: scalar.value,
          quoted: JSON.stringify(scalar.value),
        });
      }
    });
  }
  return result;
}
