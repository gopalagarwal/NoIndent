/**
 * Typed helpers around the `noindent.*` workspace settings.
 */

import * as vscode from 'vscode';
import type { ConvertOptions } from './convert/types';

export function getConvertOptions(): ConvertOptions {
  const config = vscode.workspace.getConfiguration('noindent');
  return {
    indent: config.get<number>('indent', 2),
    compact: config.get<boolean>('compact', false),
  };
}

export function openInNewTabSetting(): boolean {
  return vscode.workspace
    .getConfiguration('noindent')
    .get<boolean>('openInNewTab', false);
}

export function diagnosticsEnabled(): boolean {
  return vscode.workspace
    .getConfiguration('noindent')
    .get<boolean>('enableDiagnostics', true);
}
