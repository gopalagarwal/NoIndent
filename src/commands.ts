/**
 * Command registration and handlers.
 *
 * Behaviour:
 *   - A non-empty selection is converted in place; otherwise the whole
 *     document is converted.
 *   - Results open in a new editor when `noindent.openInNewTab` is true or the
 *     "New Editor" variant is used.
 *   - Lossy conversions (anything through JSON) are flagged via the status bar
 *     and, for in-place edits, a warning notification.
 */

import * as path from 'node:path';
import * as vscode from 'vscode';
import { getConvertOptions, openInNewTabSetting } from './config';
import { beautify } from './convert/beautify';
import { convert } from './convert/converter';
import {
  FORMAT_LABELS,
  FORMATS,
  LANGUAGE_IDS,
  formatFromLanguageId,
  sniffFormat,
  type Format,
} from './convert/format';

interface Direction {
  id: string;
  from: Format;
  to: Format;
}

const DIRECTIONS: readonly Direction[] = [
  { id: 'noindent.convertYamlToKyaml', from: 'yaml', to: 'kyaml' },
  { id: 'noindent.convertKyamlToYaml', from: 'kyaml', to: 'yaml' },
  { id: 'noindent.convertYamlToJson', from: 'yaml', to: 'json' },
  { id: 'noindent.convertJsonToYaml', from: 'json', to: 'yaml' },
  { id: 'noindent.convertKyamlToJson', from: 'kyaml', to: 'json' },
  { id: 'noindent.convertJsonToKyaml', from: 'json', to: 'kyaml' },
];

/** Register all conversion commands. */
export function registerConversionCommands(
  context: vscode.ExtensionContext,
): void {
  for (const direction of DIRECTIONS) {
    context.subscriptions.push(
      vscode.commands.registerCommand(direction.id, () =>
        runConversion(direction.from, direction.to),
      ),
    );
  }
  context.subscriptions.push(
    vscode.commands.registerCommand('noindent.convertFormat', () =>
      pickAndConvert(false),
    ),
    vscode.commands.registerCommand('noindent.convertFormatNewEditor', () =>
      pickAndConvert(true),
    ),
    vscode.commands.registerCommand('noindent.beautify', () =>
      beautifyActiveDocument(),
    ),
  );
}

interface RunOptions {
  forceNewEditor?: boolean;
}

async function runConversion(
  from: Format,
  to: Format,
  options: RunOptions = {},
): Promise<void> {
  const editor = vscode.window.activeTextEditor;
  if (!editor) {
    vscode.window.showWarningMessage('NoIndent: there is no active editor to convert.');
    return;
  }

  const document = editor.document;
  const selection = editor.selection;
  const documentText = document.getText();
  const useSelection = !selection.isEmpty;
  const source = useSelection ? document.getText(selection) : documentText;
  const replaceRange = useSelection
    ? selection
    : new vscode.Range(
        document.positionAt(0),
        document.positionAt(documentText.length),
      );
  const replacesWholeDocument =
    !useSelection ||
    (document.offsetAt(selection.start) === 0 &&
      document.offsetAt(selection.end) === documentText.length);

  const result = convert(source, from, to, getConvertOptions());

  const fatal = result.diagnostics.find((d) => d.severity === 'error');
  if (fatal) {
    vscode.window.showErrorMessage(
      `NoIndent: cannot convert ${FORMAT_LABELS[from]} to ${FORMAT_LABELS[to]} — ${fatal.message}`,
    );
    editor.revealRange(
      new vscode.Range(
        document.positionAt(fatal.startOffset),
        document.positionAt(fatal.endOffset),
      ),
      vscode.TextEditorRevealType.InCenter,
    );
    return;
  }

  const fromLabel = FORMAT_LABELS[from];
  const toLabel = FORMAT_LABELS[to];
  const newEditor = options.forceNewEditor || openInNewTabSetting();

  if (newEditor) {
    await openInNewEditor(result.output, to, `${fromLabel} → ${toLabel}`);
  } else {
    const applied = await editor.edit((builder) =>
      builder.replace(replaceRange, result.output),
    );
    if (!applied) {
      vscode.window.showErrorMessage('NoIndent: failed to apply the conversion edit.');
      return;
    }
    if (replacesWholeDocument) {
      await syncLanguageMode(document, to);
    }
  }

  vscode.window.setStatusBarMessage(
    `NoIndent: ${fromLabel} → ${toLabel}${result.lossy ? ' (lossy)' : ''}`,
    5000,
  );

  if (result.lossy && !newEditor) {
    const reasons = result.lossyReasons.length
      ? `\n\n${result.lossyReasons.map((reason) => `• ${reason}`).join('\n')}`
      : '';
    void vscode.window.showWarningMessage(
      `NoIndent: converting ${fromLabel} to ${toLabel} is lossy. ` +
        `Use "NoIndent: Convert Format... (New Editor)" to keep the original.${reasons}`,
      { modal: false },
    );
  }
}

/**
 * Re-format the active document (or selection) in place, without changing its
 * format. YAML/KYAML keep comments; JSONC keeps comments too.
 */
async function beautifyActiveDocument(): Promise<void> {
  const editor = vscode.window.activeTextEditor;
  if (!editor) {
    vscode.window.showWarningMessage('NoIndent: there is no active editor to beautify.');
    return;
  }

  const document = editor.document;
  const selection = editor.selection;
  const useSelection = !selection.isEmpty;
  const source = useSelection ? document.getText(selection) : document.getText();
  if (source.trim().length === 0) {
    vscode.window.showInformationMessage('NoIndent: nothing to beautify.');
    return;
  }

  const format = formatFromLanguageId(document.languageId) ?? sniffFormat(source);
  const result = beautify(source, format, {
    indent: getConvertOptions().indent,
    preserveJsonComments: document.languageId === 'jsonc',
  });

  const fatal = result.diagnostics.find((diagnostic) => diagnostic.severity === 'error');
  if (fatal) {
    vscode.window.showErrorMessage(`NoIndent: cannot beautify — ${fatal.message}`);
    editor.revealRange(
      new vscode.Range(
        document.positionAt(fatal.startOffset),
        document.positionAt(fatal.endOffset),
      ),
      vscode.TextEditorRevealType.InCenter,
    );
    return;
  }

  const replaceRange = useSelection
    ? selection
    : new vscode.Range(
        document.positionAt(0),
        document.positionAt(document.getText().length),
      );
  const applied = await editor.edit((builder) =>
    builder.replace(replaceRange, result.output),
  );
  if (!applied) {
    vscode.window.showErrorMessage('NoIndent: failed to apply the beautify edit.');
    return;
  }

  const suffix = result.repaired ? ' (repaired loose JSON)' : '';
  vscode.window.setStatusBarMessage(
    `NoIndent: beautified ${FORMAT_LABELS[format]}${suffix}`,
    5000,
  );
}

const TARGET_EXTENSIONS: Record<Format, readonly string[]> = {
  yaml: ['.yaml', '.yml'],
  kyaml: ['.kyaml', '.kyml'],
  json: ['.json', '.jsonc'],
};

/**
 * After an in-place whole-document conversion the document still has its old
 * file extension, so VS Code (and our diagnostics) would keep parsing it in
 * the old language. Switch the language mode to the target format, and offer
 * Save As when the file's extension no longer matches its content.
 */
async function syncLanguageMode(
  document: vscode.TextDocument,
  to: Format,
): Promise<void> {
  if (document.languageId === LANGUAGE_IDS[to]) {
    return;
  }
  await vscode.languages.setTextDocumentLanguage(document, LANGUAGE_IDS[to]);

  if (document.uri.scheme !== 'file') {
    return;
  }
  const filePath = document.uri.fsPath;
  if (TARGET_EXTENSIONS[to].some((ext) => filePath.toLowerCase().endsWith(ext))) {
    return;
  }
  void vscode.window
    .showInformationMessage(
      `NoIndent: converted to ${FORMAT_LABELS[to]} and switched the editor language. ` +
        `The file name still ends in "${path.extname(filePath)}" — use Save As to change the extension.`,
      'Save As…',
    )
    .then((choice) => {
      if (choice === 'Save As…') {
        void vscode.commands.executeCommand('workbench.action.files.saveAs');
      }
    });
}

async function pickAndConvert(forceNewEditor: boolean): Promise<void> {
  const editor = vscode.window.activeTextEditor;
  if (!editor) {
    vscode.window.showWarningMessage('NoIndent: there is no active editor to convert.');
    return;
  }

  const from =
    formatFromLanguageId(editor.document.languageId) ??
    sniffFormat(editor.document.getText());
  const targets = FORMATS.filter((format) => format !== from);

  const picked = await vscode.window.showQuickPick(
    targets.map((target) => ({
      label: FORMAT_LABELS[target],
      description: `Convert ${FORMAT_LABELS[from]} to ${FORMAT_LABELS[target]}`,
      target,
    })),
    { placeHolder: `NoIndent: convert ${FORMAT_LABELS[from]} to…` },
  );

  if (!picked) {
    return;
  }
  await runConversion(from, picked.target, { forceNewEditor });
}

async function openInNewEditor(
  content: string,
  format: Format,
  _label: string,
): Promise<void> {
  const document = await vscode.workspace.openTextDocument({
    content,
    language: LANGUAGE_IDS[format],
  });
  await vscode.window.showTextDocument(document, {
    preview: false,
    viewColumn: vscode.ViewColumn.Beside,
  });
}
