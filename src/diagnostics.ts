/**
 * Live diagnostics manager. Publishes syntax errors and KYAML lint warnings
 * through three `DiagnosticCollection`s (one per format) and re-lints on
 * document open/change/save, debouncing rapid edits.
 */

import * as vscode from 'vscode';
import { diagnoseJson, diagnoseYaml } from './convert/diagnose';
import { formatFromLanguageId, type Format } from './convert/format';
import type { DiagnosticInfo } from './convert/types';

const DEBOUNCE_MS = 300;

export class DiagnosticsManager implements vscode.Disposable {
  private readonly yamlCollection: vscode.DiagnosticCollection;
  private readonly kyamlCollection: vscode.DiagnosticCollection;
  private readonly jsonCollection: vscode.DiagnosticCollection;
  private readonly timers = new Map<string, NodeJS.Timeout>();
  private readonly disposables: vscode.Disposable[] = [];

  constructor(private readonly enabled: () => boolean) {
    this.yamlCollection = vscode.languages.createDiagnosticCollection('NoIndent YAML');
    this.kyamlCollection = vscode.languages.createDiagnosticCollection('NoIndent KYAML');
    this.jsonCollection = vscode.languages.createDiagnosticCollection('NoIndent JSON');

    this.disposables.push(
      this.yamlCollection,
      this.kyamlCollection,
      this.jsonCollection,
      vscode.workspace.onDidOpenTextDocument((doc) => this.update(doc)),
      vscode.workspace.onDidChangeTextDocument((e) => this.schedule(e.document)),
      vscode.workspace.onDidSaveTextDocument((doc) => this.update(doc)),
      vscode.workspace.onDidCloseTextDocument((doc) => this.clear(doc)),
    );
  }

  /** Re-lint every open document (called once on activation). */
  refreshAll(): void {
    for (const document of vscode.workspace.textDocuments) {
      this.update(document);
    }
  }

  dispose(): void {
    for (const timer of this.timers.values()) {
      clearTimeout(timer);
    }
    this.timers.clear();
    for (const disposable of this.disposables) {
      disposable.dispose();
    }
  }

  private schedule(document: vscode.TextDocument): void {
    const existing = this.timers.get(document.uri.toString());
    if (existing) {
      clearTimeout(existing);
    }
    this.timers.set(
      document.uri.toString(),
      setTimeout(() => {
        this.timers.delete(document.uri.toString());
        this.update(document);
      }, DEBOUNCE_MS),
    );
  }

  private update(document: vscode.TextDocument): void {
    this.clear(document);
    if (!this.enabled()) {
      return;
    }
    const format = formatFromLanguageId(document.languageId);
    if (!format) {
      return;
    }

    const source = document.getText();
    const infos = format === 'json' ? diagnoseJson(source) : diagnoseYaml(source);
    const diagnostics = infos.map((info) => this.toVscodeDiagnostic(document, info));

    this.collectionFor(format).set(document.uri, diagnostics);
  }

  private clear(document: vscode.TextDocument): void {
    this.yamlCollection.delete(document.uri);
    this.kyamlCollection.delete(document.uri);
    this.jsonCollection.delete(document.uri);
  }

  private collectionFor(format: Format): vscode.DiagnosticCollection {
    switch (format) {
      case 'yaml':
        return this.yamlCollection;
      case 'kyaml':
        return this.kyamlCollection;
      case 'json':
        return this.jsonCollection;
    }
  }

  private toVscodeDiagnostic(
    document: vscode.TextDocument,
    info: DiagnosticInfo,
  ): vscode.Diagnostic {
    const range = new vscode.Range(
      document.positionAt(info.startOffset),
      document.positionAt(info.endOffset),
    );
    const severity =
      info.severity === 'error'
        ? vscode.DiagnosticSeverity.Error
        : vscode.DiagnosticSeverity.Warning;
    const diagnostic = new vscode.Diagnostic(range, info.message, severity);
    diagnostic.source = 'NoIndent';
    if (info.code) {
      diagnostic.code = info.code;
    }
    return diagnostic;
  }
}
