/**
 * Zero-based line/character position mapping for arbitrary offsets into a
 * source string. Used to convert byte offsets reported by the `yaml` parser
 * (and by `JSON.parse` error messages) into editor positions.
 */

export interface Position {
  /** 0-based line number */
  line: number;
  /** 0-based UTF-16 character offset within the line */
  character: number;
}

export class LineIndex {
  /** Offsets at which each line starts (always begins with 0). */
  private readonly lineStarts: number[];

  constructor(private readonly source: string) {
    this.lineStarts = [0];
    for (let i = 0; i < source.length; i++) {
      if (source.charCodeAt(i) === 10 /* \n */) {
        this.lineStarts.push(i + 1);
      }
    }
  }

  /** Map a character offset to a 0-based position, clamped to the source. */
  position(offset: number): Position {
    const clamped = Math.max(0, Math.min(offset, this.source.length));
    let lo = 0;
    let hi = this.lineStarts.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (this.lineStarts[mid] <= clamped) {
        lo = mid;
      } else {
        hi = mid - 1;
      }
    }
    return { line: lo, character: clamped - this.lineStarts[lo] };
  }
}
