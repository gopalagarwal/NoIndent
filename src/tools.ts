/**
 * Utility commands: document statistics, Base64 encode/decode, a sample
 * document, and batch folder conversion.
 */

import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import * as vscode from 'vscode';
import { getConvertOptions } from './config';
import { decodeBase64, encodeBase64 } from './convert/base64';
import { convert } from './convert/converter';
import { FORMATS, FORMAT_LABELS, type Format } from './convert/format';
import { computeStats, formatStats } from './convert/stats';

const SAMPLE_YAML = [
  '# NoIndent sample — try "NoIndent: Convert Format..." (Ctrl/Cmd+Alt+Y)',
  '# This file converts to KYAML, JSON, and back.',
  '# (JSON output will warn that comments are dropped.)',
  '',
  'apiVersion: v1',
  'kind: ConfigMap',
  'metadata:',
  '  name: demo-app',
  '  labels:',
  '    app: demo-app',
  '    env: production',
  'data:',
  '  log_level: info',
  '  enable_debug: "yes"',
  '  retries: 3',
  '  endpoints:',
  '    - https://api.example.com',
  '    - https://cdn.example.com',
  '  feature_flags:',
  '    dark_mode: on',
  '    legacy: off',
  '',
].join('\n');

let statsChannel: vscode.OutputChannel | undefined;

export function registerToolCommands(context: vscode.ExtensionContext): void {
  context.subscriptions.push(
    vscode.commands.registerCommand('noindent.showStatistics', showStatistics),
    vscode.commands.registerCommand('noindent.base64Encode', () =>
      transformText((text) => encodeBase64(text), 'encoded as Base64'),
    ),
    vscode.commands.registerCommand('noindent.base64Decode', () =>
      transformText((text) => decodeBase64(text), 'decoded from Base64'),
    ),
    vscode.commands.registerCommand('noindent.openSample', openSample),
    vscode.commands.registerCommand('noindent.convertFolder', convertFolder),
    {
      dispose: () => {
        statsChannel?.dispose();
        statsChannel = undefined;
      },
    },
  );
}

async function showStatistics(): Promise<void> {
  const editor = vscode.window.activeTextEditor;
  if (!editor) {
    void vscode.window.showWarningMessage('NoIndent: there is no active editor.');
    return;
  }
  const source = editor.document.getText();
  if (source.trim().length === 0) {
    void vscode.window.showInformationMessage('NoIndent: the document is empty.');
    return;
  }
  const stats = computeStats(source);
  if (!statsChannel) {
    statsChannel = vscode.window.createOutputChannel('NoIndent Statistics');
  }
  statsChannel.appendLine(`Document: ${editor.document.fileName}`);
  statsChannel.appendLine(formatStats(stats));
  statsChannel.appendLine('');
  statsChannel.show(true);
  void vscode.window.showInformationMessage(
    `NoIndent: ${stats.keys} key(s), ${stats.objects} object(s), ${stats.arrays} array(s), ${stats.documents} document(s).`,
  );
}

async function transformText(
  transform: (text: string) => string,
  description: string,
): Promise<void> {
  const editor = vscode.window.activeTextEditor;
  if (!editor) {
    void vscode.window.showWarningMessage('NoIndent: there is no active editor.');
    return;
  }
  const selection = editor.selection;
  const useSelection = !selection.isEmpty;
  const source = useSelection
    ? editor.document.getText(selection)
    : editor.document.getText();
  if (source.length === 0) {
    void vscode.window.showInformationMessage('NoIndent: nothing to transform.');
    return;
  }
  let result: string;
  try {
    result = transform(source);
  } catch (error) {
    void vscode.window.showErrorMessage(
      `NoIndent: ${error instanceof Error ? error.message : String(error)}`,
    );
    return;
  }
  const range = useSelection
    ? selection
    : new vscode.Range(
        editor.document.positionAt(0),
        editor.document.positionAt(editor.document.getText().length),
      );
  const applied = await editor.edit((builder) => builder.replace(range, result));
  if (applied) {
    vscode.window.setStatusBarMessage(`NoIndent: text ${description}`, 5000);
  }
}

async function openSample(): Promise<void> {
  const document = await vscode.workspace.openTextDocument({
    content: SAMPLE_YAML,
    language: 'yaml',
  });
  await vscode.window.showTextDocument(document, { preview: false });
}

function extensionsFor(format: Format): string[] {
  switch (format) {
    case 'yaml':
      return ['.yaml', '.yml'];
    case 'kyaml':
      return ['.kyaml', '.kyml'];
    case 'json':
      return ['.json', '.jsonc'];
  }
}

async function collectFiles(root: string, format: Format): Promise<string[]> {
  const extensions = extensionsFor(format);
  const result: string[] = [];
  const skip = new Set(['node_modules', '.git']);

  const walk = async (dir: string): Promise<void> => {
    const entries = await fs.readdir(dir, { withFileTypes: true });
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (!skip.has(entry.name)) {
          await walk(full);
        }
      } else if (
        entry.isFile() &&
        extensions.includes(path.extname(entry.name).toLowerCase())
      ) {
        result.push(full);
      }
    }
  };

  await walk(root);
  return result;
}

async function convertFolder(): Promise<void> {
  const folderUris = await vscode.window.showOpenDialog({
    canSelectFiles: false,
    canSelectFolders: true,
    canSelectMany: false,
    openLabel: 'Choose folder to convert',
  });
  if (!folderUris || folderUris.length === 0) {
    return;
  }
  const folder = folderUris[0].fsPath;

  const fromPick = await vscode.window.showQuickPick(
    FORMATS.map((format) => ({
      label: FORMAT_LABELS[format],
      description: `Files ending in ${extensionsFor(format).join(', ')}`,
      format,
    })),
    { placeHolder: 'NoIndent: source format to convert' },
  );
  if (!fromPick) {
    return;
  }

  const targetPick = await vscode.window.showQuickPick(
    FORMATS.filter((format) => format !== fromPick.format).map((format) => ({
      label: FORMAT_LABELS[format],
      format,
    })),
    { placeHolder: `NoIndent: convert ${FORMAT_LABELS[fromPick.format]} files to…` },
  );
  if (!targetPick) {
    return;
  }

  let files: string[];
  try {
    files = await collectFiles(folder, fromPick.format);
  } catch (error) {
    void vscode.window.showErrorMessage(
      `NoIndent: could not read folder — ${error instanceof Error ? error.message : String(error)}`,
    );
    return;
  }

  if (files.length === 0) {
    void vscode.window.showInformationMessage(
      `NoIndent: no ${FORMAT_LABELS[fromPick.format]} files found in that folder.`,
    );
    return;
  }

  const confirm = await vscode.window.showWarningMessage(
    `Convert ${files.length} ${FORMAT_LABELS[fromPick.format]} file(s) under "${path.basename(
      folder,
    )}" to ${FORMAT_LABELS[targetPick.format]}? Files are rewritten in place.`,
    { modal: true },
    'Convert',
  );
  if (confirm !== 'Convert') {
    return;
  }

  let converted = 0;
  const failed: string[] = [];
  await vscode.window.withProgress(
    {
      location: vscode.ProgressLocation.Notification,
      title: 'NoIndent: converting folder',
      cancellable: false,
    },
    async (progress) => {
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        progress.report({
          message: `${path.basename(file)} (${i + 1}/${files.length})`,
        });
        try {
          const source = await fs.readFile(file, 'utf8');
          const result = convert(
            source,
            fromPick.format,
            targetPick.format,
            getConvertOptions(),
          );
          if (result.diagnostics.some((diagnostic) => diagnostic.severity === 'error')) {
            failed.push(file);
            continue;
          }
          await fs.writeFile(file, result.output, 'utf8');
          converted++;
        } catch {
          failed.push(file);
        }
      }
    },
  );

  const summary =
    `NoIndent: converted ${converted} file(s)` +
    (failed.length ? `; skipped ${failed.length} due to parse errors` : '');
  if (failed.length) {
    void vscode.window.showWarningMessage(summary);
  } else {
    void vscode.window.showInformationMessage(summary);
  }
}
