/**
 * Document outline (Outline view + breadcrumbs) for YAML, KYAML and JSON.
 *
 * All three formats are parsed with the same CST-aware YAML AST (JSON is a
 * YAML 1.2 subset), which gives accurate source ranges for every node.
 */

import * as vscode from 'vscode';
import {
  isAlias,
  isMap,
  isPair,
  isScalar,
  isSeq,
  parseAllDocuments,
  type Pair,
  type YAMLMap,
  type YAMLSeq,
} from 'yaml';
import { YAML_PARSE_OPTIONS } from './convert/diagnose';

const LANGUAGES = ['yaml', 'kyaml', 'json', 'jsonc'];

type Range3 = [number, number, number];

export function registerSymbolProvider(context: vscode.ExtensionContext): void {
  context.subscriptions.push(
    vscode.languages.registerDocumentSymbolProvider(LANGUAGES, {
      provideDocumentSymbols(
        document: vscode.TextDocument,
      ): vscode.DocumentSymbol[] {
        try {
          return buildDocumentSymbols(document);
        } catch {
          return [];
        }
      },
    }),
  );
}

function buildDocumentSymbols(
  document: vscode.TextDocument,
): vscode.DocumentSymbol[] {
  const docs = parseAllDocuments(document.getText(), YAML_PARSE_OPTIONS);
  const symbols: vscode.DocumentSymbol[] = [];

  if (docs.length <= 1) {
    if (docs.length === 1 && docs[0].contents != null) {
      symbols.push(...symbolsForCollection(docs[0].contents, document));
    }
    return symbols;
  }

  docs.forEach((doc, index) => {
    if (doc.contents == null) {
      return;
    }
    const range = nodeRange(doc.contents, document);
    if (!range) {
      return;
    }
    const symbol = new vscode.DocumentSymbol(
      `Document ${index + 1}`,
      '',
      vscode.SymbolKind.Object,
      range,
      range,
    );
    symbol.children = symbolsForCollection(doc.contents, document);
    symbols.push(symbol);
  });
  return symbols;
}

function nodeRange(
  node: unknown,
  document: vscode.TextDocument,
): vscode.Range | undefined {
  const range = (node as { range?: Range3 | null } | null | undefined)?.range;
  if (!range) {
    return undefined;
  }
  return new vscode.Range(
    document.positionAt(range[0]),
    document.positionAt(range[2]),
  );
}

function pairRange(
  pair: Pair,
  document: vscode.TextDocument,
): vscode.Range | undefined {
  const keyRange = (pair.key as { range?: Range3 | null } | null | undefined)?.range;
  const valueRange = (pair.value as { range?: Range3 | null } | null | undefined)
    ?.range;
  const starts = [keyRange?.[0], valueRange?.[0]].filter(
    (value): value is number => typeof value === 'number',
  );
  const ends = [keyRange?.[2], valueRange?.[2]].filter(
    (value): value is number => typeof value === 'number',
  );
  if (starts.length === 0 || ends.length === 0) {
    return undefined;
  }
  return new vscode.Range(
    document.positionAt(Math.min(...starts)),
    document.positionAt(Math.max(...ends)),
  );
}

function contains(outer: vscode.Range, inner: vscode.Range): boolean {
  return (
    outer.start.isBeforeOrEqual(inner.start) && outer.end.isAfterOrEqual(inner.end)
  );
}

function keyLabel(key: unknown): string {
  if (isScalar(key)) {
    const value: unknown = key.value;
    if (value === null || value === undefined) {
      return 'null';
    }
    const text = typeof value === 'string' ? value : String(value);
    return text.length > 80 ? `${text.slice(0, 77)}…` : text;
  }
  return '?';
}

function preview(value: unknown): string {
  if (value === null || value === undefined) {
    return 'null';
  }
  let text: string;
  if (typeof value === 'string') {
    text = JSON.stringify(value);
  } else if (value instanceof Date) {
    text = value.toISOString();
  } else {
    text = String(value);
  }
  return text.length > 48 ? `${text.slice(0, 45)}…` : text;
}

function scalarKind(value: unknown): vscode.SymbolKind {
  if (value === null || value === undefined) {
    return vscode.SymbolKind.Null;
  }
  switch (typeof value) {
    case 'string':
      return vscode.SymbolKind.String;
    case 'number':
    case 'bigint':
      return vscode.SymbolKind.Number;
    case 'boolean':
      return vscode.SymbolKind.Boolean;
    default:
      return vscode.SymbolKind.Object;
  }
}

function symbolsForCollection(
  node: unknown,
  document: vscode.TextDocument,
): vscode.DocumentSymbol[] {
  if (isMap(node)) {
    return symbolsForMap(node, document);
  }
  if (isSeq(node)) {
    return symbolsForSeq(node, document);
  }
  return [];
}

function symbolsForMap(
  map: YAMLMap,
  document: vscode.TextDocument,
): vscode.DocumentSymbol[] {
  const symbols: vscode.DocumentSymbol[] = [];
  for (const pair of map.items) {
    const symbol = buildPairSymbol(pair, document);
    if (symbol) {
      symbols.push(symbol);
    }
  }
  return symbols;
}

function symbolsForSeq(
  seq: YAMLSeq,
  document: vscode.TextDocument,
): vscode.DocumentSymbol[] {
  const symbols: vscode.DocumentSymbol[] = [];
  seq.items.forEach((item, index) => {
    if (isPair(item)) {
      const pairSymbol = buildPairSymbol(item, document);
      if (pairSymbol) {
        symbols.push(pairSymbol);
      }
      return;
    }
    const range = nodeRange(item, document);
    if (!range) {
      return;
    }
    if (isMap(item) || isSeq(item)) {
      const symbol = new vscode.DocumentSymbol(
        `[${index}]`,
        '',
        isMap(item) ? vscode.SymbolKind.Object : vscode.SymbolKind.Array,
        range,
        range,
      );
      symbol.children = symbolsForCollection(item, document);
      symbols.push(symbol);
    } else {
      const value = isScalar(item) ? item.value : undefined;
      symbols.push(
        new vscode.DocumentSymbol(
          `[${index}]`,
          preview(value),
          scalarKind(value),
          range,
          range,
        ),
      );
    }
  });
  return symbols;
}

function buildPairSymbol(
  pair: Pair,
  document: vscode.TextDocument,
): vscode.DocumentSymbol | undefined {
  const fullRange = pairRange(pair, document);
  if (!fullRange) {
    return undefined;
  }
  const keyRange = nodeRange(pair.key, document);
  const selection =
    keyRange && contains(fullRange, keyRange) ? keyRange : fullRange;
  const name = keyLabel(pair.key);
  const value = pair.value;

  if (isMap(value) || isSeq(value)) {
    const symbol = new vscode.DocumentSymbol(
      name,
      '',
      isMap(value) ? vscode.SymbolKind.Object : vscode.SymbolKind.Array,
      fullRange,
      selection,
    );
    symbol.children = symbolsForCollection(value, document);
    return symbol;
  }
  if (isAlias(value)) {
    return new vscode.DocumentSymbol(
      name,
      `*${value.source}`,
      vscode.SymbolKind.Object,
      fullRange,
      selection,
    );
  }
  const scalarValue = isScalar(value) ? value.value : undefined;
  return new vscode.DocumentSymbol(
    name,
    preview(scalarValue),
    scalarKind(scalarValue),
    fullRange,
    selection,
  );
}
