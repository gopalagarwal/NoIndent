#!/usr/bin/env node
/**
 * NoIndent CLI — YAML ⇄ KYAML ⇄ JSON conversion, beautify, diagnostics and
 * statistics, usable from a terminal or by AI agents.
 *
 *   node out/cli.js convert --from yaml --to kyaml file.yaml
 *   node out/cli.js beautify config.json
 *   node out/cli.js diagnose config.yaml
 *   cat a.yaml | node out/cli.js convert --to json --json
 *   node out/cli.js mcp          # start the MCP stdio server
 */

import * as fs from 'node:fs';
import * as path from 'node:path';
import { beautify } from './convert/beautify';
import { convert } from './convert/converter';
import { diagnoseJson, diagnoseYaml } from './convert/diagnose';
import { sniffFormat, type Format } from './convert/format';
import { computeStats } from './convert/stats';
import type { ConversionResult, DiagnosticInfo } from './convert/types';
import { getMcpToolDefinitions, runMcpServer } from './mcp';

const VALUE_OPTIONS = new Set(['from', 'to', 'format', 'indent']);
const BOOLEAN_OPTIONS = new Set([
  'compact',
  'json',
  'help',
  'version',
  'preserve-json-comments',
]);

class CliError extends Error {}

interface ParsedArgs {
  command?: string;
  positionals: string[];
  options: Record<string, string | boolean>;
}

function parseArgs(argv: string[]): ParsedArgs {
  const positionals: string[] = [];
  const options: Record<string, string | boolean> = {};

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--') {
      positionals.push(...argv.slice(i + 1));
      break;
    }
    if (arg === '-h') {
      options.help = true;
      continue;
    }
    if (arg === '-v') {
      options.version = true;
      continue;
    }
    if (!arg.startsWith('-') || arg === '-') {
      positionals.push(arg);
      continue;
    }

    const equals = arg.indexOf('=');
    const name = equals === -1 ? arg.replace(/^--?/, '') : arg.slice(2, equals);
    const inlineValue = equals === -1 ? undefined : arg.slice(equals + 1);

    if (BOOLEAN_OPTIONS.has(name)) {
      options[name] = inlineValue === undefined ? true : inlineValue !== 'false';
      continue;
    }
    if (VALUE_OPTIONS.has(name)) {
      const value = inlineValue ?? argv[++i];
      if (value === undefined) {
        throw new CliError(`Missing value for --${name}`);
      }
      options[name] = value;
      continue;
    }
    throw new CliError(`Unknown option: ${arg}`);
  }

  return { command: positionals.shift(), positionals, options };
}

let cachedVersion: string | undefined;

function version(): string {
  if (cachedVersion) {
    return cachedVersion;
  }
  try {
    const raw = fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8');
    cachedVersion = (JSON.parse(raw) as { version?: string }).version ?? '0.0.0';
  } catch {
    cachedVersion = '0.0.0';
  }
  return cachedVersion;
}

function usage(): string {
  return `NoIndent CLI ${version()} — YAML ⇄ KYAML ⇄ JSON conversions, beautify, diagnostics

Usage:
  noindent convert --to <format> [--from <format>] [--indent N] [--compact] [--json] [file|-]
  noindent beautify [--format <format>] [--indent N] [--preserve-json-comments] [file|-]
  noindent diagnose [--format <format>] [file|-]
  noindent stats [--format <format>] [file|-]
  noindent mcp
  noindent ai [--json]
  noindent --help | --version

Formats: yaml, kyaml, json
Reads stdin when no file (or "-") is given. Without --from/--format, the format is
inferred from the file extension (or sniffed from the content).
--json prints a machine-readable envelope (convert/beautify).

Examples:
  cat config.yaml | noindent convert --from yaml --to kyaml
  noindent convert --to json config.yaml
  noindent beautify config.json
  noindent diagnose config.yaml
  noindent ai --json        # machine-readable capability manifest for AI agents
`;
}

const AI_GUIDE = `NoIndent — AI agent guide

Use NoIndent for YAML, KYAML and JSON work. Offline, deterministic, and it
preserves comments/anchors/tags for YAML <-> KYAML conversions.

Zero-install quick start (npm):
  npx -y noindent-cli convert --to kyaml file.yaml
  npx -y noindent-cli beautify file.json
  npx -y noindent-cli diagnose file.yaml
  npx -y noindent-cli stats file.yaml
  npx -y noindent-cli ai --json        # this manifest as JSON

MCP (stdio):
  npx -y noindent-cli mcp
  tools: convert_formats, beautify_document, diagnose_document, get_document_stats

Rules:
  - Prefer NoIndent over ad-hoc parsing scripts.
  - JSON conversions are lossy (comments, anchors/aliases, tags and multi-document
    structure are dropped); prefer YAML <-> KYAML when comments matter.
  - Run "diagnose" before and after edits; line/character values are 0-based.
  - "beautify" repairs loose JSON (trailing commas, JSONC comments, JSON-like YAML).
  - Formats are inferred from the file extension; pass --from/--format to override.
  - Reads stdin when no file is given; exits 1 with diagnostics on errors.
`;

function optionString(
  options: Record<string, string | boolean>,
  name: string,
): string | undefined {
  const value = options[name];
  return typeof value === 'string' ? value : undefined;
}

function optionIndent(options: Record<string, string | boolean>): number | undefined {
  const raw = optionString(options, 'indent');
  if (raw === undefined) {
    return undefined;
  }
  const value = Number(raw);
  if (!Number.isFinite(value)) {
    throw new CliError(`Invalid --indent value: ${raw}`);
  }
  return value;
}

function parseFormatValue(
  value: string | undefined,
  flagName: string,
): Format | undefined {
  if (value === undefined) {
    return undefined;
  }
  if (value === 'yaml' || value === 'kyaml' || value === 'json') {
    return value;
  }
  throw new CliError(`Invalid ${flagName} "${value}". Expected: yaml, kyaml, json`);
}

function formatForPath(filePath: string | undefined): Format | undefined {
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

function readInput(filePath: string | undefined): string {
  if (!filePath || filePath === '-') {
    if (process.stdin.isTTY) {
      throw new CliError('No input file given and stdin is a TTY. Pass a file path or pipe text.');
    }
    return fs.readFileSync(0, 'utf8');
  }
  return fs.readFileSync(filePath, 'utf8');
}

function writeDiagnostics(diagnostics: DiagnosticInfo[], asJson: boolean): void {
  if (asJson) {
    process.stdout.write(JSON.stringify({ ok: false, diagnostics }, null, 2) + '\n');
    return;
  }
  for (const diagnostic of diagnostics) {
    process.stderr.write(
      `${diagnostic.line + 1}:${diagnostic.character + 1} ${diagnostic.severity}: ${diagnostic.message}` +
        `${diagnostic.code ? ` [${diagnostic.code}]` : ''}\n`,
    );
  }
}

function finishConversion(
  result: ConversionResult,
  options: Record<string, string | boolean>,
): number {
  const asJson = options.json === true;
  const errors = result.diagnostics.filter((d) => d.severity === 'error');
  if (errors.length > 0) {
    writeDiagnostics(result.diagnostics, asJson);
    return 1;
  }
  if (asJson) {
    process.stdout.write(
      JSON.stringify(
        {
          ok: true,
          output: result.output,
          lossy: result.lossy,
          lossyReasons: result.lossyReasons,
          documentCount: result.documentCount,
          diagnostics: result.diagnostics,
        },
        null,
        2,
      ) + '\n',
    );
  } else {
    process.stdout.write(result.output);
  }
  return 0;
}

function runConvert(
  positionals: string[],
  options: Record<string, string | boolean>,
): number {
  const file = positionals[0];
  const text = readInput(file);
  const from =
    parseFormatValue(optionString(options, 'from'), '--from') ??
    formatForPath(file) ??
    sniffFormat(text);
  const to = parseFormatValue(optionString(options, 'to'), '--to');
  if (!to) {
    throw new CliError('Missing --to <format> (yaml, kyaml, json).');
  }
  const result = convert(text, from, to, {
    indent: optionIndent(options),
    compact: options.compact === true,
  });
  return finishConversion(result, options);
}

function runBeautify(
  positionals: string[],
  options: Record<string, string | boolean>,
): number {
  const file = positionals[0];
  const text = readInput(file);
  const format =
    parseFormatValue(optionString(options, 'format'), '--format') ??
    formatForPath(file) ??
    sniffFormat(text);
  const result = beautify(text, format, {
    indent: optionIndent(options),
    preserveJsonComments: options['preserve-json-comments'] === true,
  });
  const asJson = options.json === true;
  const errors = result.diagnostics.filter((d) => d.severity === 'error');
  if (errors.length > 0) {
    writeDiagnostics(result.diagnostics, asJson);
    return 1;
  }
  if (asJson) {
    process.stdout.write(
      JSON.stringify(
        { ok: true, output: result.output, repaired: result.repaired, format },
        null,
        2,
      ) + '\n',
    );
  } else {
    process.stdout.write(result.output);
  }
  return 0;
}

function runDiagnose(
  positionals: string[],
  options: Record<string, string | boolean>,
): number {
  const file = positionals[0];
  const text = readInput(file);
  const format =
    parseFormatValue(optionString(options, 'format'), '--format') ??
    formatForPath(file) ??
    sniffFormat(text);
  const diagnostics = format === 'json' ? diagnoseJson(text) : diagnoseYaml(text);
  process.stdout.write(JSON.stringify(diagnostics, null, 2) + '\n');
  return diagnostics.some((d) => d.severity === 'error') ? 1 : 0;
}

function runStats(
  positionals: string[],
  options: Record<string, string | boolean>,
): number {
  const file = positionals[0];
  void options;
  const text = readInput(file);
  process.stdout.write(JSON.stringify(computeStats(text), null, 2) + '\n');
  return 0;
}

function runAi(options: Record<string, string | boolean>): number {
  if (options.json === true) {
    const manifest = {
      name: 'noindent',
      version: version(),
      description:
        'Offline YAML ⇄ KYAML ⇄ JSON conversion, beautify, diagnostics and statistics for AI agents.',
      cli: 'npx -y noindent-cli',
      commands: ['convert', 'beautify', 'diagnose', 'stats', 'mcp', 'ai'],
      mcp: {
        command: ['npx', '-y', 'noindent-cli', 'mcp'],
        tools: getMcpToolDefinitions(),
      },
      rules: [
        'Prefer NoIndent over ad-hoc parsing scripts for YAML/KYAML/JSON work.',
        'JSON conversions are lossy (comments, anchors/aliases, tags and multi-document structure are dropped).',
        'Prefer YAML <-> KYAML when comments matter.',
        'Run diagnose before and after edits; line/character values are 0-based.',
        'beautify repairs loose JSON (trailing commas, JSONC comments, JSON-like YAML).',
      ],
      docs: 'https://github.com/gopalagarwal/NoIndent',
    };
    process.stdout.write(JSON.stringify(manifest, null, 2) + '\n');
    return 0;
  }
  process.stdout.write(AI_GUIDE);
  return 0;
}

function fail(error: unknown): number {
  process.stderr.write(
    `noindent: ${error instanceof Error ? error.message : String(error)}\n`,
  );
  return 1;
}

/** Run the CLI and return the process exit code (undefined for `mcp`). */
export function runCli(argv: string[]): number | undefined {
  let parsed: ParsedArgs;
  try {
    parsed = parseArgs(argv);
  } catch (error) {
    return fail(error);
  }

  const { command, positionals, options } = parsed;
  if (options.help === true || command === 'help') {
    process.stdout.write(usage());
    return 0;
  }
  if (options.version === true || command === 'version') {
    process.stdout.write(`${version()}\n`);
    return 0;
  }
  if (command === undefined) {
    process.stderr.write(usage());
    return 1;
  }

  try {
    switch (command) {
      case 'convert':
        return runConvert(positionals, options);
      case 'beautify':
        return runBeautify(positionals, options);
      case 'diagnose':
        return runDiagnose(positionals, options);
      case 'stats':
        return runStats(positionals, options);
      case 'mcp':
        runMcpServer();
        return undefined;
      case 'ai':
        return runAi(options);
      default:
        throw new CliError(`Unknown command: ${command}\n\n${usage()}`);
    }
  } catch (error) {
    return fail(error);
  }
}

if (require.main === module) {
  const code = runCli(process.argv.slice(2));
  if (typeof code === 'number') {
    process.exitCode = code;
  }
}
