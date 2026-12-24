/**
 * Pure, VS Code-independent data types shared by the conversion engine, the
 * diagnostics engine, and the unit tests.
 */

export type Severity = 'error' | 'warning';

/** A source issue (parse error or lint warning) with an accurate range. */
export interface DiagnosticInfo {
  message: string;
  severity: Severity;
  /** 0-based character offset of the first highlighted character. */
  startOffset: number;
  /** 0-based character offset one past the last highlighted character. */
  endOffset: number;
  /** 0-based line of `startOffset`. */
  line: number;
  /** 0-based character within `line`. */
  character: number;
  /** Stable machine-readable code, used to attach quick fixes. */
  code?: string;
}

/** Options controlling the generated output. */
export interface ConvertOptions {
  /** Spaces per indentation level for pretty output (1–8). Defaults to 2. */
  indent?: number;
  /** Emit compact single-line output (JSON, KYAML, and flow-style YAML). */
  compact?: boolean;
}

/** Result of converting a source text from one format to another. */
export interface ConversionResult {
  /** The converted text (empty when a fatal parse error occurred). */
  output: string;
  /** Whether information may have been lost in the conversion. */
  lossy: boolean;
  /** Human-readable explanations of what was lost (empty when not lossy). */
  lossyReasons: string[];
  /** Source issues discovered while reading the input. */
  diagnostics: DiagnosticInfo[];
  /** Number of source documents that were parsed. */
  documentCount: number;
}
