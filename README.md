<p align="center">
  <img src="images/logo.png" alt="NoIndent — YAML ⇄ KYAML ⇄ JSON" width="820">
</p>

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-3B82F6.svg" alt="License: MIT"></a>
  <img src="https://img.shields.io/badge/VS%20Code-%5E1.95-007ACC.svg" alt="VS Code ^1.95">
</p>

NoIndent is a VS Code extension for **fast, seamless conversion and live syntax diagnostics** across **YAML**, **KYAML** (Kubernetes' safer flow-style YAML subset), and **JSON** — and it's **AI-first**: agents can drive it through VS Code language-model tools, an MCP server, or a CLI. Searching for a YAML formatter, a JSON beautifier, or a KYAML converter? This is it. Everything runs locally — nothing leaves your machine. Agents can use it with **zero setup**: `npx -y noindent-cli --help`.

## Features

- **Convert all six ways** — YAML ⇄ KYAML, YAML ⇄ JSON, KYAML ⇄ JSON. Converts the selection if there is one, otherwise the whole document.
- **Beautify** — re-format existing YAML, KYAML, JSON, and JSONC in place; loose JSON (trailing commas, comments) is repaired.
- **Multi-document safe** — `---` streams are handled; comments, anchors/aliases, and tags are preserved where possible.
- **KYAML, done right** — flow `{}` / `[]` with double-quoted string values, laid out as readable, JSON-like multi-line output (or compact single-line via a setting).
- **Live diagnostics** — syntax errors plus a YAML 1.1/1.2 ambiguous-scalar lint, with quick fixes.
- **Editing extras** — new-editor variants for lossy conversions, document outline/breadcrumbs, document statistics, Base64 helpers, and batch folder conversion.
- **AI-first** — VS Code language-model tools, an MCP server (OpenCode, Claude Code, ...), a CLI, and ready-made agent instructions. See [AI & agents](#ai--agents).
- **Configurable** — indentation, compact mode, and new-tab behaviour.

## What is KYAML?

KYAML is the flow-style YAML subset used by Kubernetes tooling: objects in `{}`, arrays in `[]`, string values double-quoted. NoIndent formats it as readable, JSON-like multi-line flow:

```yaml
{
  apiVersion: "apps/v1",
  kind: "Deployment",
  metadata: {
    name: "web"
  },
  spec: {
    replicas: 3
  }
}
```

## Install

The extension is not yet published to the VS Code Marketplace. Build the VSIX locally:

```bash
git clone https://github.com/gopalagarwal/NoIndent.git
cd NoIndent
npm install
npm run package
code --install-extension noindent-*.vsix
```

Or open the folder in VS Code and press **F5** to launch an Extension Development Host.

Once published, it can be installed from the Marketplace or Open VSX:

```bash
code --install-extension noindent.noindent-extension
codium --install-extension noindent.noindent-extension   # or any VS Code-compatible editor
```

## Usage

Open a `.yaml`, `.yml`, `.kyaml`, `.kyml`, `.json`, or `.jsonc` file and run **NoIndent: Convert Format...** from the Command Palette (`Ctrl+Shift+P` / `Cmd+Shift+P`) or the editor context menu, then pick the target format.

- **Selection** is converted if present; otherwise the whole document.
- **Convert Format... (New Editor)** always writes the result to a new tab, so lossy conversions (anything through JSON) never overwrite the original.
- The `noindent.openInNewTab` setting makes that the default for the normal commands.
- **NoIndent: Open Sample Document** opens a ready-made example.
- After an in-place whole-document conversion the editor's **language mode switches to the target format**. If the file name still has the old extension, NoIndent offers **Save As** so the extension matches the content.

### Keyboard shortcuts

| Windows / Linux | macOS | Command |
| --- | --- | --- |
| `Ctrl+Alt+Y` | `Cmd+Alt+Y` | Convert Format... |
| `Ctrl+Alt+Shift+Y` | `Cmd+Alt+Shift+Y` | Convert Format... (New Editor) |
| `Ctrl+Alt+B` | `Cmd+Alt+B` | Beautify Document |

They are optional and can be rebound in **Keyboard Shortcuts**.

## Beautify

**NoIndent: Beautify Document** (`Ctrl/Cmd+Alt+B`) re-formats the active document (or the selection) in place, without changing its format:

- **YAML** → canonical block layout; comments are kept.
- **KYAML** → pretty flow layout (`{}` / `[]`, double-quoted string values).
- **JSON** → indented strict JSON using `noindent.indent`.
- **JSONC** → formatted with comments preserved.
- **Loose JSON** → trailing commas, `//` / `/* */` comments, or JSON-like YAML (unquoted keys, single quotes) are repaired into valid, pretty JSON.

## Commands

| Command | ID |
| --- | --- |
| NoIndent: Convert YAML to KYAML | `noindent.convertYamlToKyaml` |
| NoIndent: Convert KYAML to YAML | `noindent.convertKyamlToYaml` |
| NoIndent: Convert YAML to JSON | `noindent.convertYamlToJson` |
| NoIndent: Convert JSON to YAML | `noindent.convertJsonToYaml` |
| NoIndent: Convert KYAML to JSON | `noindent.convertKyamlToJson` |
| NoIndent: Convert JSON to KYAML | `noindent.convertJsonToKyaml` |
| NoIndent: Convert Format... | `noindent.convertFormat` |
| NoIndent: Convert Format... (New Editor) | `noindent.convertFormatNewEditor` |
| NoIndent: Beautify Document | `noindent.beautify` |
| NoIndent: Show Document Statistics | `noindent.showStatistics` |
| NoIndent: Encode Selection as Base64 | `noindent.base64Encode` |
| NoIndent: Decode Selection from Base64 | `noindent.base64Decode` |
| NoIndent: Open Sample Document | `noindent.openSample` |
| NoIndent: Convert All Files in Folder... | `noindent.convertFolder` |

All commands are in the Command Palette. Conversion commands, Beautify, statistics, and Base64 helpers are also under the **NoIndent** editor context submenu.

## AI & agents

NoIndent is built to be **discovered and used by any AI coding agent** — with no extension install and no manual MCP setup required. The CLI and MCP server ship on npm as [`noindent-cli`](https://www.npmjs.com/package/noindent-cli), so an agent with terminal access can run it immediately:

```bash
npx -y noindent-cli --help
npx -y noindent-cli convert --to kyaml config.yaml
npx -y noindent-cli beautify config.json
npx -y noindent-cli diagnose config.yaml
npx -y noindent-cli stats config.yaml
npx -y noindent-cli ai --json      # machine-readable capability manifest
```

That works from OpenCode, Claude Code, Codex, Cursor, Windsurf, Aider, Gemini CLI, Copilot CLI — any agent that can run a shell command. Nothing to install or configure.

### MCP server

`npx -y noindent-cli mcp` starts a stdio MCP server named `noindent` exposing:

| MCP tool | Purpose |
| --- | --- |
| `convert_formats` | Convert YAML ⇄ KYAML ⇄ JSON |
| `beautify_document` | Beautify an existing document / repair loose JSON |
| `diagnose_document` | Syntax errors + lint warnings as JSON |
| `get_document_stats` | Document statistics as JSON |

OpenCode (`opencode.json`):

```json
{
  "mcp": {
    "servers": {
      "noindent": {
        "type": "local",
        "command": ["npx", "-y", "noindent-cli", "mcp"]
      }
    }
  }
}
```

Other MCP clients (VS Code `.vscode/mcp.json`, Claude, Cursor, Cline, ...) use the equivalent stdio server: `command: npx`, `args: ["-y", "noindent-cli", "mcp"]`.

The npm package carries the matching `mcpName`, and [`server.json`](server.json) describes the server for the official MCP Registry (`io.github.gopalagarwal/noindent`) — so MCP clients and directories can discover it without repo-specific setup.

### VS Code Language Model Tools (VS Code 1.95+)

Installing the extension also registers four **Language Model Tools** that VS Code agents (Copilot agent mode and others) can call automatically:

`noindent_convert_formats` · `noindent_beautify_document` · `noindent_diagnose_document` · `noindent_get_document_stats`

### Agent skills, rules & discovery

- [`AGENTS.md`](AGENTS.md) — ready-to-paste rules for OpenCode, Claude Code, Codex, Cursor, Windsurf, Copilot, ...
- [`skills/noindent/SKILL.md`](skills/noindent/SKILL.md) — an Agent Skills–format skill (copy it to your agent's skills directory).
- [`llms.txt`](llms.txt) — a compact LLM-friendly summary, including the `npx` usage.
- [docs site](https://gopalagarwal.github.io/NoIndent/) — a crawler-friendly quickstart (GitHub Pages workflow included).
- [`samples/`](samples/README.md) — YAML / KYAML / JSON / JSONC examples.

Copy the `AGENTS.md` snippet into your project to make agents prefer NoIndent.

**From a checkout:** `node out/cli.js ...`, `node out/mcp-server.js`, or `npx -y github:gopalagarwal/NoIndent ...`.

## Settings

| Setting | Default | Description |
| --- | --- | --- |
| `noindent.openInNewTab` | `false` | Open conversion results in a new editor tab instead of replacing the selection/document. |
| `noindent.enableDiagnostics` | `true` | Live syntax diagnostics and KYAML lint warnings for YAML, KYAML, and JSON. |
| `noindent.indent` | `2` | Spaces per indentation level (1–8) for pretty output. |
| `noindent.compact` | `false` | Emit compact single-line output instead of the pretty layout. |

## Diagnostics & quick fixes

Diagnostics run on open, change (debounced), and save:

- **Syntax errors** with accurate ranges, from the CST-aware `yaml` parser and `JSON.parse`.
- **Ambiguous scalars** — plain `y`, `yes`, `n`, `no`, `on`, `off` values (case-insensitive) that YAML 1.1 reads as booleans. The **"Quote 'value' as a string"** quick fix double-quotes them.
- **JSON quick fixes** — *Remove trailing comma* (`{"a": 1,}`) and *Append missing closing brackets* for unterminated JSON.

YAML, KYAML, and JSON files also get a **Document Outline** and breadcrumbs.

## Conversion notes

- Conversions to/from JSON are **lossy** and flagged in the status bar plus a warning notification for in-place edits: comments, tags, anchors/aliases, and multi-document structure cannot be represented in JSON. Multi-document streams become one JSON array.
- `JSON → YAML` / `JSON → KYAML` is not lossy.
- `YAML → KYAML` and `JSON → KYAML` produce the pretty multi-line flow layout shown above; set `noindent.compact` for single-line output.
- Base64 helpers are **encoding, not encryption**.

## Development

```bash
npm install
npm run compile   # one-off TypeScript build
npm run watch     # incremental build (used by the F5 launch task)
npm test          # unit tests (node:test)
npm run test:integration  # extension-host smoke tests (downloads VS Code; needs a desktop)
npm run package   # build the VSIX (not committed)
```

Press **F5** to run the extension in a development host.

### Releasing (manual)

The GitHub Actions pipeline is **CI-only**: it tests, packages a VSIX artifact, and deploys the docs. Nothing is published automatically. Publish manually:

```bash
# 1. Verify + build
npm ci
npm test
npm run package

# 2. VS Code Marketplace
npx vsce login noindent          # once
npx vsce publish --packagePath noindent-extension-<version>.vsix   # or: npm run publish

# 3. Open VSX (VSCodium, Cursor, Windsurf, Theia, ...)
npx ovsx publish noindent-extension-<version>.vsix -p "$OVSX_TOKEN"
#   one-time: create the Eclipse account + Publisher Agreement, then
#   npx ovsx create-namespace noindent -p "$OVSX_TOKEN"

# 4. npm CLI + MCP registry (noindent-cli)
npm login
npm run publish:npm
mcp-publisher publish            # after the npm package is live

# 5. Git tag + GitHub release (manual)
git tag v<version>
git push origin v<version>
gh release create v<version> noindent-extension-<version>.vsix --title "NoIndent Extension <version>"
```

- Bump the version first (package.json + package-lock; update `server.json` for the MCP registry) whenever anything changed.
- `.github/workflows/ci.yml` runs tests and uploads the VSIX artifact on every push to `main` / PR.
- `.github/workflows/pages.yml` deploys the docs site on docs changes.
- In the Marketplace publisher page, use **Unpublish** — never **Remove**; deleted extension names are permanently reserved.

## License

[MIT](LICENSE)
