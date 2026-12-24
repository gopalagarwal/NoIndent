/**
 * VS Code Language Model Tools (`vscode.lm.registerTool`), which let agents in
 * VS Code (Copilot agent mode, and any chat participant using lm.invokeTool)
 * invoke NoIndent directly. These mirror the MCP server tools.
 *
 * Requires the Language Model Tools API (VS Code 1.95+). The registration is
 * feature-detected so the extension still activates on older VS Code builds.
 */

import * as vscode from 'vscode';
import { beautify } from './convert/beautify';
import { convert } from './convert/converter';
import { diagnoseJson, diagnoseYaml } from './convert/diagnose';
import { sniffFormat, type Format } from './convert/format';
import { computeStats } from './convert/stats';
import type { DiagnosticInfo } from './convert/types';

interface SourceInput {
  text?: string;
  path?: string;
}

interface ConvertInput extends SourceInput {
  from?: string;
  to: string;
  indent?: number;
  compact?: boolean;
}

interface BeautifyInput extends SourceInput {
  format?: string;
  indent?: number;
  preserveJsonComments?: boolean;
}

interface DiagnoseInput extends SourceInput {
  format?: string;
}

type StatsInput = SourceInput;

function asFormat(value: unknown): Format | undefined {
  return value === 'yaml' || value === 'kyaml' || value === 'json'
    ? value
    : undefined;
}

function formatFromFilePath(filePath: string | undefined): Format | undefined {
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

async function readSource(input: SourceInput): Promise<{ text: string; filePath?: string }> {
  if (typeof input.text === 'string') {
    return { text: input.text };
  }
  if (typeof input.path === 'string' && input.path.length > 0) {
    const bytes = await vscode.workspace.fs.readFile(vscode.Uri.file(input.path));
    return { text: new TextDecoder().decode(bytes), filePath: input.path };
  }
  throw new Error(
    'NoIndent: provide either `text` (the document contents) or `path` (an absolute file path).',
  );
}

function describeErrors(diagnostics: DiagnosticInfo[]): string {
  return diagnostics
    .filter((d) => d.severity === 'error')
    .map(
      (d) =>
        `${d.line + 1}:${d.character + 1}: ${d.message}${d.code ? ` [${d.code}]` : ''}`,
    )
    .join('\n');
}

function textResult(text: string): vscode.LanguageModelToolResult {
  return new vscode.LanguageModelToolResult([new vscode.LanguageModelTextPart(text)]);
}

class ConvertTool implements vscode.LanguageModelTool<ConvertInput> {
  async invoke(
    options: vscode.LanguageModelToolInvocationOptions<ConvertInput>,
    _token: vscode.CancellationToken,
  ): Promise<vscode.LanguageModelToolResult> {
    const input = options.input;
    const { text, filePath } = await readSource(input);
    const from =
      asFormat(input.from) ?? formatFromFilePath(filePath) ?? sniffFormat(text);
    const to = asFormat(input.to);
    if (!to) {
      throw new Error('NoIndent: `to` must be one of: yaml, kyaml, json.');
    }
    const result = convert(text, from, to, {
      indent: input.indent,
      compact: input.compact,
    });
    const errors = result.diagnostics.filter((d) => d.severity === 'error');
    if (errors.length > 0) {
      throw new Error(`NoIndent could not convert:\n${describeErrors(errors)}`);
    }
    return textResult(result.output);
  }

  prepareInvocation(): vscode.PreparedToolInvocation {
    return { invocationMessage: 'NoIndent: converting format…' };
  }
}

class BeautifyTool implements vscode.LanguageModelTool<BeautifyInput> {
  async invoke(
    options: vscode.LanguageModelToolInvocationOptions<BeautifyInput>,
    _token: vscode.CancellationToken,
  ): Promise<vscode.LanguageModelToolResult> {
    const input = options.input;
    const { text, filePath } = await readSource(input);
    const format =
      asFormat(input.format) ?? formatFromFilePath(filePath) ?? sniffFormat(text);
    const preserveJsonComments =
      typeof input.preserveJsonComments === 'boolean'
        ? input.preserveJsonComments
        : filePath?.toLowerCase().endsWith('.jsonc') ?? false;
    const result = beautify(text, format, {
      indent: input.indent,
      preserveJsonComments,
    });
    const errors = result.diagnostics.filter((d) => d.severity === 'error');
    if (errors.length > 0) {
      throw new Error(`NoIndent could not beautify:\n${describeErrors(errors)}`);
    }
    return textResult(result.output);
  }

  prepareInvocation(): vscode.PreparedToolInvocation {
    return { invocationMessage: 'NoIndent: beautifying document…' };
  }
}

class DiagnoseTool implements vscode.LanguageModelTool<DiagnoseInput> {
  async invoke(
    options: vscode.LanguageModelToolInvocationOptions<DiagnoseInput>,
    _token: vscode.CancellationToken,
  ): Promise<vscode.LanguageModelToolResult> {
    const input = options.input;
    const { text, filePath } = await readSource(input);
    const format =
      asFormat(input.format) ?? formatFromFilePath(filePath) ?? sniffFormat(text);
    const diagnostics =
      format === 'json' ? diagnoseJson(text) : diagnoseYaml(text);
    if (diagnostics.length === 0) {
      return textResult('No diagnostics: the document looks valid.');
    }
    return textResult(JSON.stringify(diagnostics, null, 2));
  }

  prepareInvocation(): vscode.PreparedToolInvocation {
    return { invocationMessage: 'NoIndent: diagnosing document…' };
  }
}

class StatsTool implements vscode.LanguageModelTool<StatsInput> {
  async invoke(
    options: vscode.LanguageModelToolInvocationOptions<StatsInput>,
    _token: vscode.CancellationToken,
  ): Promise<vscode.LanguageModelToolResult> {
    const { text } = await readSource(options.input);
    return textResult(JSON.stringify(computeStats(text), null, 2));
  }

  prepareInvocation(): vscode.PreparedToolInvocation {
    return { invocationMessage: 'NoIndent: computing document statistics…' };
  }
}

export function registerLanguageModelTools(context: vscode.ExtensionContext): void {
  const lm = (vscode as { lm?: typeof vscode.lm }).lm;
  if (!lm || typeof lm.registerTool !== 'function') {
    return;
  }
  context.subscriptions.push(
    lm.registerTool<ConvertInput>('noindent_convert_formats', new ConvertTool()),
    lm.registerTool<BeautifyInput>('noindent_beautify_document', new BeautifyTool()),
    lm.registerTool<DiagnoseInput>('noindent_diagnose_document', new DiagnoseTool()),
    lm.registerTool<StatsInput>('noindent_get_document_stats', new StatsTool()),
  );
}
