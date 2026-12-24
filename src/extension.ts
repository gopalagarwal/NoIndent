/**
 * Extension entry point.
 */

import * as vscode from 'vscode';
import { diagnosticsEnabled } from './config';
import { NoIndentCodeActionProvider } from './codeActions';
import { registerConversionCommands } from './commands';
import { DiagnosticsManager } from './diagnostics';
import { registerLanguageModelTools } from './lmTools';
import { registerSymbolProvider } from './symbols';
import { registerToolCommands } from './tools';

export function activate(context: vscode.ExtensionContext): void {
  const diagnostics = new DiagnosticsManager(diagnosticsEnabled);
  context.subscriptions.push(diagnostics);

  registerConversionCommands(context);

  context.subscriptions.push(
    vscode.languages.registerCodeActionsProvider(
      [
        { language: 'yaml' },
        { language: 'kyaml' },
        { language: 'json' },
        { language: 'jsonc' },
      ],
      new NoIndentCodeActionProvider(),
      {
        providedCodeActionKinds:
          NoIndentCodeActionProvider.providedCodeActionKinds,
      },
    ),
  );

  registerSymbolProvider(context);
  registerToolCommands(context);
  registerLanguageModelTools(context);

  diagnostics.refreshAll();
}

export function deactivate(): void {
  // Nothing to clean up beyond the disposables registered on the context.
}
