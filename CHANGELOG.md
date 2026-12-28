# Changelog

## 0.1.2

- Whole-document in-place conversions now switch the editor language mode to
  the target format (offering **Save As** when the file extension is stale),
  so JSON diagnostics no longer flag freshly converted YAML.
- Renamed the VS Code extension ID to `noindent.noindent-extension` (display
  name "NoIndent Extension (YAML ⇄ KYAML ⇄ JSON)") after the original
  Marketplace name became permanently reserved.
- GitHub Actions is CI-only now: tests + VSIX artifact; all publishing is done
  manually.

## 0.1.1

- Added a `noindent-cli` bin alias so `npx -y noindent-cli ...` resolves the
  executable (the `noindent` bin remains available for global installs).
- Normalized npm package metadata (bin paths, repository URL).
- Cross-platform unit-test runner so CI works on Node 20.

## 0.1.0

First public baseline release.

### Conversion

- Convert between YAML, KYAML, and JSON in all six directions.
- Selection-aware: converts the selection or the whole document.
- Multi-document (`---`) stream support; preserves comments, anchors/aliases,
  explicit tags, and document markers.
- KYAML output: flow `{}` / `[]`, double-quoted string values, pretty
  JSON-like multi-line layout.
- Lossiness warnings for anything through JSON.

### Beautify

- `NoIndent: Beautify Document` for YAML, KYAML, JSON, and JSONC.
- Repairs loose JSON (trailing commas, JSONC comments, JSON-like YAML).
- Configurable indentation and compact mode.

### Diagnostics & quick fixes

- Live syntax diagnostics for YAML, KYAML, and JSON with accurate ranges.
- Ambiguous YAML 1.1 scalar lint (`yes`, `no`, `on`, `off`, ...) with a
  "quote as string" quick fix.
- JSON quick fixes: remove trailing comma, append missing closing brackets.

### Editing & tools

- Convert to a new editor for lossy conversions, plus `noindent.openInNewTab`.
- Document outline / breadcrumbs, document statistics, Base64 encode/decode,
  sample document, batch folder conversion.
- KYAML language + grammar, optional non-conflicting keybindings.

### AI & automation

- VS Code Language Model Tools: `noindent_convert_formats`,
  `noindent_beautify_document`, `noindent_diagnose_document`,
  `noindent_get_document_stats`.
- MCP stdio server with `convert_formats`, `beautify_document`,
  `diagnose_document`, `get_document_stats`.
- CLI: `convert`, `beautify`, `diagnose`, `stats`, `mcp`, `ai [--json]`.
- Agent docs: `AGENTS.md`, `llms.txt`, `skills/noindent/SKILL.md`; MCP Registry
  metadata in `server.json`; docs site in `docs/`.

### Packaging

- VS Code extension (`.vsix`), publishable npm CLI (`noindent-cli`), CI and
  release workflows.
