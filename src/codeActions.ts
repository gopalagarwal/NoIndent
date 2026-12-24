/**
 * Quick fixes:
 *   - KYAML ambiguous-scalar lint warning → quote the string.
 *   - JSON parse errors → remove a trailing comma, or append missing closing
 *     brackets when the document is unterminated.
 */

import * as vscode from 'vscode';
import { DIAG_CODES } from './convert/diagnose';
import {
  findMissingClosingBracketsFix,
  findTrailingCommaFix,
  type TextEditInfo,
} from './convert/jsonFixes';
import { collectAmbiguousScalars } from './convert/kyaml';

function editAction(
  document: vscode.TextDocument,
  diagnostic: vscode.Diagnostic,
  title: string,
  edit: TextEditInfo,
  preferred: boolean,
): vscode.CodeAction {
  const action = new vscode.CodeAction(title, vscode.CodeActionKind.QuickFix);
  action.diagnostics = [diagnostic];
  action.isPreferred = preferred;
  action.edit = new vscode.WorkspaceEdit();
  action.edit.replace(
    document.uri,
    new vscode.Range(document.positionAt(edit.start), document.positionAt(edit.end)),
    edit.replacement,
  );
  return action;
}

export class NoIndentCodeActionProvider implements vscode.CodeActionProvider {
  static readonly providedCodeActionKinds = [vscode.CodeActionKind.QuickFix];

  provideCodeActions(
    document: vscode.TextDocument,
    _range: vscode.Range | vscode.Selection,
    context: vscode.CodeActionContext,
    _token: vscode.CancellationToken,
  ): vscode.CodeAction[] {
    const actions: vscode.CodeAction[] = [];
    const source = document.getText();
    let ambiguous: ReturnType<typeof collectAmbiguousScalars> | undefined;

    for (const diagnostic of context.diagnostics) {
      if (diagnostic.code === DIAG_CODES.ambiguousScalar) {
        ambiguous ??= collectAmbiguousScalars(source);
        const offset = document.offsetAt(diagnostic.range.start);
        const scalar = ambiguous.find(
          (candidate) => candidate.start <= offset && offset < candidate.end,
        );
        if (!scalar) {
          continue;
        }
        actions.push(
          editAction(
            document,
            diagnostic,
            `Quote '${scalar.value}' as a string`,
            { start: scalar.start, end: scalar.end, replacement: scalar.quoted },
            true,
          ),
        );
        continue;
      }

      if (diagnostic.code === DIAG_CODES.jsonParseError) {
        const offset = document.offsetAt(diagnostic.range.start);
        const trailing = findTrailingCommaFix(source, offset);
        if (trailing) {
          actions.push(
            editAction(document, diagnostic, 'Remove trailing comma', trailing, true),
          );
          continue;
        }
        const missing = findMissingClosingBracketsFix(source);
        if (missing) {
          actions.push(
            editAction(
              document,
              diagnostic,
              `Append missing '${missing.replacement}'`,
              missing,
              false,
            ),
          );
        }
      }
    }

    return actions;
  }
}
