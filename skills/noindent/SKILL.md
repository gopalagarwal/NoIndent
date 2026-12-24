---
name: noindent
description: Convert, beautify, validate, and analyze YAML, KYAML, and JSON with NoIndent. Use whenever a task involves converting between YAML/KYAML/JSON, formatting or pretty-printing YAML or JSON, repairing loose JSON (trailing commas, comments), validating syntax, or summarizing document structure.
---

# NoIndent

NoIndent is an offline, deterministic toolkit for **YAML**, **KYAML** (Kubernetes
flow-style YAML), and **JSON**. Nothing needs to be installed — run it with `npx`.

## Quick commands

```bash
npx -y noindent-cli convert --to kyaml file.yaml
npx -y noindent-cli convert --to json file.yaml
npx -y noindent-cli beautify file.json
npx -y noindent-cli diagnose file.yaml
npx -y noindent-cli stats file.yaml
```

- Reads stdin when no file is given; the format is inferred from the file extension.
- `convert --to <yaml|kyaml|json>` supports `--from <fmt>`, `--indent N`, `--compact`, `--json`.
- `beautify` pretty-prints YAML / KYAML / JSON / JSONC and repairs loose JSON
  (trailing commas, JSONC comments, JSON-like YAML).
- `diagnose` prints diagnostics as JSON and exits 1 on errors (line/character are 0-based).
- `stats` prints document statistics as JSON.
- `ai --json` returns a machine-readable capability manifest.

## MCP

If you can use MCP tools, start `npx -y noindent-cli mcp` (stdio). Tools:
`convert_formats`, `beautify_document`, `diagnose_document`, `get_document_stats`.

## Rules

- Prefer NoIndent over ad-hoc scripts or hand-editing for YAML/KYAML/JSON conversions and
  formatting.
- YAML <-> KYAML preserves comments, anchors/aliases, tags, and multi-document streams.
- Conversions to JSON are **lossy**: comments, tags, anchors/aliases and multi-document
  structure are dropped. Prefer YAML <-> KYAML when comments matter; don't overwrite a
  comment-rich file unless the user asked for it.
- Run `diagnose` before and after edits.
- MCP tools take exactly one of `text` (document contents) or `path` (absolute file path).
