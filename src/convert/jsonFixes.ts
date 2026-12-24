/**
 * Pure, testable text fixes for common JSON syntax mistakes.
 */

export interface TextEditInfo {
  /** 0-based start offset of the range to replace. */
  start: number;
  /** 0-based exclusive end offset of the range to replace. */
  end: number;
  replacement: string;
}

/**
 * If the text around `errorOffset` (or anywhere before it) ends with a
 * trailing comma before `}`/`]`, return an edit removing that comma.
 */
export function findTrailingCommaFix(
  source: string,
  errorOffset?: number,
): TextEditInfo | null {
  const limit =
    typeof errorOffset === 'number' && errorOffset >= 0
      ? Math.min(errorOffset + 1, source.length)
      : source.length;

  for (let i = limit - 1; i >= 0; i--) {
    if (source[i] !== ',') {
      continue;
    }
    let next = i + 1;
    while (next < source.length && /\s/.test(source[next])) {
      next++;
    }
    if (source[next] === '}' || source[next] === ']') {
      return { start: i, end: i + 1, replacement: '' };
    }
  }
  return null;
}

/**
 * If JSON is unterminated (missing closing brackets/braces), return an edit
 * that appends the missing closers at the end of the document. Returns null
 * when the brackets are balanced or a string is still open.
 */
export function findMissingClosingBracketsFix(
  source: string,
): TextEditInfo | null {
  const stack: string[] = [];
  let inString = false;
  let escaped = false;

  for (let i = 0; i < source.length; i++) {
    const ch = source[i];
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }
    if (ch === '"') {
      inString = true;
    } else if (ch === '{') {
      stack.push('}');
    } else if (ch === '[') {
      stack.push(']');
    } else if (ch === '}' || ch === ']') {
      if (stack.length > 0 && stack[stack.length - 1] === ch) {
        stack.pop();
      }
    }
  }

  if (inString || stack.length === 0) {
    return null;
  }
  const closers = stack.reverse().join('');
  return { start: source.length, end: source.length, replacement: closers };
}
