/**
 * NoIndent MCP server (Model Context Protocol, stdio transport).
 *
 * Exposes the conversion / beautify / diagnostics / statistics engine as MCP
 * tools so AI agents (OpenCode, Claude Code, VS Code agents, ...) can use it
 * directly. Run with `node out/mcp-server.js` (or `noindent mcp` via the CLI).
 *
 * Transport: newline-delimited JSON-RPC 2.0 over stdin/stdout. Nothing except
 * protocol messages is written to stdout.
 */

import * as fs from 'node:fs';
import * as path from 'node:path';
import { beautify } from './convert/beautify';
import { convert } from './convert/converter';
import { diagnoseJson, diagnoseYaml } from './convert/diagnose';
import { sniffFormat, type Format } from './convert/format';
import { computeStats } from './convert/stats';
import type { DiagnosticInfo } from './convert/types';

const PROTOCOL_VERSIONS = [
  '2024-11-05',
  '2025-03-26',
  '2025-06-18',
  '2025-11-25',
];

const SERVER_INSTRUCTIONS = [
  'NoIndent provides offline YAML/KYAML/JSON conversion, beautification, diagnostics and statistics.',
  'Prefer these tools over ad-hoc scripts whenever a task involves YAML, KYAML, or JSON.',
  'YAML<->KYAML conversions preserve comments, anchors/aliases, tags, and multi-document (---) streams.',
  'Conversions TO JSON are lossy: comments, tags, anchors/aliases and multi-document structure are dropped.',
  'Use get_document_stats to summarize large configs and diagnose_document to validate before/after edits.',
].join(' ');

export interface ToolDefinition {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
}

const TEXT_OR_PATH_PROPERTIES: Record<string, unknown> = {
  text: {
    type: 'string',
    description:
      'The document text to operate on. Omit when using `path`.',
  },
  path: {
    type: 'string',
    description:
      'Absolute path to a YAML/KYAML/JSON file to operate on. Omit when using `text`.',
  },
};

const FORMAT_ENUM = { type: 'string', enum: ['yaml', 'kyaml', 'json'] };

const TOOLS: ToolDefinition[] = [
  {
    name: 'convert_formats',
    description:
      'Convert YAML, KYAML, or JSON text (or an absolute file path) to another format using NoIndent. ' +
      'Use this whenever a task needs YAML/KYAML/JSON conversion instead of writing an ad-hoc script. ' +
      'YAML<->KYAML preserves comments, anchors/aliases, tags and multi-document (---) streams. ' +
      'Output is pretty-printed by default; pass compact=true for a single line, indent to change indentation. ' +
      'WARNING: conversions to JSON are lossy (comments, tags, anchors/aliases and multi-document structure are dropped); ' +
      'do not overwrite comment-rich YAML with JSON unless the user explicitly wants a lossy conversion. ' +
      'Provide either text or path; `from` is inferred from the path extension or content when omitted.',
    inputSchema: {
      type: 'object',
      properties: {
        ...TEXT_OR_PATH_PROPERTIES,
        from: { ...FORMAT_ENUM, description: 'Source format. Optional: inferred from path or content.' },
        to: { ...FORMAT_ENUM, description: 'Target format (required).' },
        indent: {
          type: 'number',
          minimum: 1,
          maximum: 8,
          description: 'Spaces per indentation level (default 2).',
        },
        compact: {
          type: 'boolean',
          description: 'Emit compact single-line output instead of the pretty layout.',
        },
      },
      required: ['to'],
    },
  },
  {
    name: 'beautify_document',
    description:
      'Format/beautify an existing YAML, KYAML, or JSON document (or an absolute path) without changing its format. ' +
      'Use when the user asks to "beautify", "pretty-print", or "format" YAML/KYAML/JSON. ' +
      'YAML becomes canonical block style with comments preserved; KYAML becomes pretty flow style ({} / [], double-quoted string values); ' +
      'JSON becomes indented strict JSON. Loose JSON is repaired: trailing commas and JSONC comments are accepted. ' +
      'Comments are dropped when loose JSON is re-serialized as strict JSON; pass preserveJsonComments=true to keep JSONC comments ' +
      '(or when formatting a .jsonc path). `format` is inferred from the path extension or content when omitted.',
    inputSchema: {
      type: 'object',
      properties: {
        ...TEXT_OR_PATH_PROPERTIES,
        format: { ...FORMAT_ENUM, description: 'Document format. Optional: inferred from path or content.' },
        indent: {
          type: 'number',
          minimum: 1,
          maximum: 8,
          description: 'Spaces per indentation level (default 2).',
        },
        preserveJsonComments: {
          type: 'boolean',
          description: 'For JSON: preserve // and /* */ comments by formatting with jsonc-parser.',
        },
      },
    },
  },
  {
    name: 'diagnose_document',
    description:
      'Return syntax errors and lint warnings for YAML, KYAML, or JSON as a JSON array of ' +
      '{message, severity, startOffset, endOffset, line, character, code}. ' +
      'Use before and after edits to validate documents. ' +
      'line and character are 0-based. Warnings include ambiguous YAML 1.1 plain scalars (yes/no/on/off).',
    inputSchema: {
      type: 'object',
      properties: {
        ...TEXT_OR_PATH_PROPERTIES,
        format: { ...FORMAT_ENUM, description: 'Document format. Optional: inferred from path or content.' },
      },
    },
  },
  {
    name: 'get_document_stats',
    description:
      'Return statistics for a YAML, KYAML or JSON document as JSON: documents, lines, characters, keys, objects, ' +
      'arrays, strings, numbers, booleans, nulls, maxDepth and commentLines. ' +
      'Useful for quickly summarizing large configuration files.',
    inputSchema: {
      type: 'object',
      properties: {
        ...TEXT_OR_PATH_PROPERTIES,
      },
    },
  },
];

/** MCP tool definitions, also exposed by `noindent ai --json`. */
export function getMcpToolDefinitions(): readonly ToolDefinition[] {
  return TOOLS;
}

function readVersion(): string {
  try {
    const raw = fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8');
    return (JSON.parse(raw) as { version?: string }).version ?? '0.0.0';
  } catch {
    return '0.0.0';
  }
}

function formatFromPath(filePath: string | undefined): Format | undefined {
  if (!filePath) {
    return undefined;
  }
  const lower = filePath.toLowerCase();
  if (lower.endsWith('.yaml') || lower.endsWith('.yml')) {
    return 'yaml';
  }
  if (lower.endsWith('.kyaml') || lower.endsWith('.kyml')) {
    return 'kyaml';
  }
  if (lower.endsWith('.json') || lower.endsWith('.jsonc')) {
    return 'json';
  }
  return undefined;
}

function parseFormat(value: unknown): Format | undefined {
  return value === 'yaml' || value === 'kyaml' || value === 'json'
    ? value
    : undefined;
}

function getText(args: Record<string, unknown>): { text: string; path?: string } {
  if (typeof args.text === 'string') {
    return { text: args.text };
  }
  if (typeof args.path === 'string' && args.path.length > 0) {
    return { text: fs.readFileSync(args.path, 'utf8'), path: args.path };
  }
  throw new Error('Provide either `text` (document contents) or `path` (an absolute file path).');
}

function formatDiagnostics(diagnostics: DiagnosticInfo[]): string {
  return diagnostics
    .map(
      (d) =>
        `${d.line + 1}:${d.character + 1} ${d.severity}: ${d.message}${d.code ? ` [${d.code}]` : ''}`,
    )
    .join('\n');
}

function requireValid(diagnostics: DiagnosticInfo[], action: string, text: string): void {
  const errors = diagnostics.filter((d) => d.severity === 'error');
  if (errors.length > 0) {
    throw new Error(
      `NoIndent could not ${action} because the document has errors:\n${formatDiagnostics(errors)}\n\nDocument:\n${text.slice(0, 2000)}`,
    );
  }
}

function toolConvert(args: Record<string, unknown>): string {
  const { text, path: filePath } = getText(args);
  const from =
    parseFormat(args.from) ?? formatFromPath(filePath) ?? sniffFormat(text);
  const to = parseFormat(args.to);
  if (!to) {
    throw new Error('`to` is required and must be one of: yaml, kyaml, json.');
  }
  const result = convert(text, from, to, {
    indent: typeof args.indent === 'number' ? args.indent : undefined,
    compact: args.compact === true,
  });
  requireValid(result.diagnostics, `convert ${from} to ${to}`, text);
  return result.output;
}

function toolBeautify(args: Record<string, unknown>): string {
  const { text, path: filePath } = getText(args);
  const format =
    parseFormat(args.format) ?? formatFromPath(filePath) ?? sniffFormat(text);
  const preserveJsonComments =
    typeof args.preserveJsonComments === 'boolean'
      ? args.preserveJsonComments
      : filePath?.toLowerCase().endsWith('.jsonc') ?? false;
  const result = beautify(text, format, {
    indent: typeof args.indent === 'number' ? args.indent : undefined,
    preserveJsonComments,
  });
  requireValid(result.diagnostics, `beautify ${format}`, text);
  return result.output;
}

function toolDiagnose(args: Record<string, unknown>): string {
  const { text, path: filePath } = getText(args);
  const format =
    parseFormat(args.format) ?? formatFromPath(filePath) ?? sniffFormat(text);
  const diagnostics =
    format === 'json' ? diagnoseJson(text) : diagnoseYaml(text);
  return JSON.stringify(diagnostics, null, 2);
}

function toolStats(args: Record<string, unknown>): string {
  const { text } = getText(args);
  return JSON.stringify(computeStats(text), null, 2);
}

function textContent(text: string, isError = false): Record<string, unknown> {
  return isError
    ? { content: [{ type: 'text', text }], isError: true }
    : { content: [{ type: 'text', text }] };
}

function callTool(params: unknown): Record<string, unknown> {
  const typed = (params ?? {}) as {
    name?: string;
    arguments?: Record<string, unknown>;
  };
  const name = typed.name;
  const args = typed.arguments ?? {};
  try {
    switch (name) {
      case 'convert_formats':
        return textContent(toolConvert(args));
      case 'beautify_document':
        return textContent(toolBeautify(args));
      case 'diagnose_document':
        return textContent(toolDiagnose(args));
      case 'get_document_stats':
        return textContent(toolStats(args));
      default:
        return textContent(`Unknown NoIndent tool: ${String(name)}`, true);
    }
  } catch (error) {
    return textContent(
      `NoIndent error: ${error instanceof Error ? error.message : String(error)}`,
      true,
    );
  }
}

function initializeResult(params: unknown): Record<string, unknown> {
  const requested = (params as { protocolVersion?: unknown } | undefined)
    ?.protocolVersion;
  const protocolVersion =
    typeof requested === 'string' && PROTOCOL_VERSIONS.includes(requested)
      ? requested
      : PROTOCOL_VERSIONS[PROTOCOL_VERSIONS.length - 1];
  return {
    protocolVersion,
    capabilities: { tools: {} },
    serverInfo: { name: 'noindent', version: readVersion() },
    instructions: SERVER_INSTRUCTIONS,
  };
}

function handleMessage(line: string): string | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(line);
  } catch {
    return JSON.stringify({
      jsonrpc: '2.0',
      id: null,
      error: { code: -32700, message: 'Parse error' },
    });
  }

  if (typeof parsed !== 'object' || parsed === null) {
    return JSON.stringify({
      jsonrpc: '2.0',
      id: null,
      error: { code: -32600, message: 'Invalid Request' },
    });
  }

  const message = parsed as {
    id?: string | number | null;
    method?: string;
    params?: unknown;
  };

  // Notifications (no id) must not receive a response.
  if (message.id === undefined) {
    return null;
  }

  const ok = (result: unknown): string =>
    JSON.stringify({ jsonrpc: '2.0', id: message.id, result });
  const fail = (code: number, text: string): string =>
    JSON.stringify({
      jsonrpc: '2.0',
      id: message.id,
      error: { code, message: text },
    });

  try {
    switch (message.method) {
      case 'initialize':
        return ok(initializeResult(message.params));
      case 'ping':
        return ok({});
      case 'tools/list':
        return ok({ tools: TOOLS });
      case 'tools/call':
        return ok(callTool(message.params));
      default:
        return fail(-32601, `Method not found: ${String(message.method)}`);
    }
  } catch (error) {
    return fail(-32603, error instanceof Error ? error.message : String(error));
  }
}

/** Start the stdio MCP server. Returns immediately; the process stays alive
 *  while stdin remains open. */
export function runMcpServer(): void {
  let buffer = '';
  process.stdin.setEncoding('utf8');
  process.stdin.on('data', (chunk: string) => {
    buffer += chunk;
    let newline = buffer.indexOf('\n');
    while (newline !== -1) {
      const line = buffer.slice(0, newline).trim();
      buffer = buffer.slice(newline + 1);
      if (line.length > 0) {
        const response = handleMessage(line);
        if (response !== null) {
          process.stdout.write(`${response}\n`);
        }
      }
      newline = buffer.indexOf('\n');
    }
  });
  process.stdin.on('end', () => {
    const rest = buffer.trim();
    if (rest.length > 0) {
      const response = handleMessage(rest);
      if (response !== null) {
        process.stdout.write(`${response}\n`);
      }
    }
  });
}
