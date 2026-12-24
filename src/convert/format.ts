/**
 * Format identifiers, display labels, language-id mapping, and lightweight
 * content sniffing for the QuickPick command.
 */

export type Format = 'yaml' | 'kyaml' | 'json';

export const FORMATS: readonly Format[] = ['yaml', 'kyaml', 'json'];

export const FORMAT_LABELS: Record<Format, string> = {
  yaml: 'YAML',
  kyaml: 'KYAML',
  json: 'JSON',
};

/** VS Code language id to write when a conversion result opens in a new tab. */
export const LANGUAGE_IDS: Record<Format, string> = {
  yaml: 'yaml',
  kyaml: 'kyaml',
  json: 'json',
};

/** Map a VS Code `languageId` to a format, or `undefined` when unsupported. */
export function formatFromLanguageId(languageId: string): Format | undefined {
  switch (languageId) {
    case 'yaml':
    case 'yml':
      return 'yaml';
    case 'kyaml':
    case 'kyml':
      return 'kyaml';
    case 'json':
    case 'jsonc':
      return 'json';
    default:
      return undefined;
  }
}

/**
 * Best-effort format detection from raw text, used only when the document's
 * language id is not one we recognise (e.g. an untitled editor).
 */
export function sniffFormat(text: string): Format {
  const trimmed = text.trim();
  if (trimmed === '') {
    return 'yaml';
  }
  if (
    /^[{["\d-]/.test(trimmed) ||
    /^(true|false|null)\b/.test(trimmed)
  ) {
    try {
      JSON.parse(trimmed);
      return 'json';
    } catch {
      // Not valid JSON; fall through to the flow-style KYAML heuristic.
    }
  }
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    return 'kyaml';
  }
  return 'yaml';
}
