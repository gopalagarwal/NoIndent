#!/usr/bin/env node
/**
 * Build the publishable npm CLI package `noindent-cli` from the compiled
 * extension output. The VS Code extension itself stays named `noindent`
 * (that npm name is taken), so the zero-install CLI ships under
 * `noindent-cli` with the same `noindent` binary.
 *
 * Usage: npm run build:npm  ->  npm-package/
 *        npm run publish:npm
 */

'use strict';

const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const outDir = path.join(root, 'npm-package');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));

function copyFile(from, to) {
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.copyFileSync(from, to);
}

function copyJsTree(fromDir, toDir) {
  fs.mkdirSync(toDir, { recursive: true });
  for (const entry of fs.readdirSync(fromDir, { withFileTypes: true })) {
    const from = path.join(fromDir, entry.name);
    const to = path.join(toDir, entry.name);
    if (entry.isDirectory()) {
      copyJsTree(from, to);
    } else if (entry.isFile() && entry.name.endsWith('.js')) {
      copyFile(from, to);
    }
  }
}

// Only remove the generated npm-package folder (never anything else).
if (fs.existsSync(outDir)) {
  const resolved = path.resolve(outDir);
  if (resolved !== path.join(root, 'npm-package')) {
    throw new Error(`Refusing to clean unexpected directory: ${resolved}`);
  }
  fs.rmSync(outDir, { recursive: true, force: true });
}
fs.mkdirSync(path.join(outDir, 'lib'), { recursive: true });

// Compiled CLI + MCP server (no VS Code-only modules are needed here).
copyFile(path.join(root, 'out', 'cli.js'), path.join(outDir, 'lib', 'cli.js'));
copyFile(path.join(root, 'out', 'mcp.js'), path.join(outDir, 'lib', 'mcp.js'));
copyFile(path.join(root, 'out', 'mcp-server.js'), path.join(outDir, 'lib', 'mcp-server.js'));
copyJsTree(path.join(root, 'out', 'convert'), path.join(outDir, 'lib', 'convert'));
fs.chmodSync(path.join(outDir, 'lib', 'cli.js'), 0o755);

// Docs and agent metadata.
copyFile(path.join(root, 'LICENSE'), path.join(outDir, 'LICENSE'));
copyFile(path.join(root, 'llms.txt'), path.join(outDir, 'llms.txt'));
copyFile(path.join(root, 'AGENTS.md'), path.join(outDir, 'AGENTS.md'));
copyFile(path.join(root, 'scripts', 'npm-cli-readme.md'), path.join(outDir, 'README.md'));
const skillsDir = path.join(root, 'skills');
if (fs.existsSync(skillsDir)) {
  fs.cpSync(skillsDir, path.join(outDir, 'skills'), { recursive: true });
}

const repository = pkg.repository
  ? {
      ...pkg.repository,
      url: pkg.repository.url.startsWith('git+')
        ? pkg.repository.url
        : `git+${pkg.repository.url}`,
    }
  : undefined;

const staged = {
  name: 'noindent-cli',
  version: pkg.version,
  description:
    'Offline YAML ⇄ KYAML ⇄ JSON conversion, beautify, diagnostics and statistics — CLI + MCP server for AI agents.',
  keywords: [
    'yaml',
    'yaml formatter',
    'yaml beautifier',
    'json',
    'json formatter',
    'json beautifier',
    'kyaml',
    'kubernetes',
    'k8s',
    'convert',
    'beautify',
    'prettify',
    'diagnostics',
    'mcp',
    'mcp server',
    'ai',
    'agents',
    'opencode',
    'cli',
    'npx',
  ],
  homepage: pkg.homepage,
  bugs: pkg.bugs,
  repository,
  license: pkg.license,
  author: 'NoIndent contributors',
  // `npx noindent-cli` picks the bin that matches the package name; `noindent`
  // remains available when installed globally.
  bin: { noindent: 'lib/cli.js', 'noindent-cli': 'lib/cli.js' },
  files: ['lib', 'README.md', 'LICENSE', 'llms.txt', 'AGENTS.md', 'skills'],
  engines: { node: '>=18' },
  dependencies: {
    'jsonc-parser': pkg.dependencies['jsonc-parser'],
    yaml: pkg.dependencies.yaml,
  },
  // Required by the official MCP Registry to verify ownership of this npm package.
  mcpName: 'io.github.gopalagarwal/noindent',
  publishConfig: { access: 'public' },
};

fs.writeFileSync(
  path.join(outDir, 'package.json'),
  `${JSON.stringify(staged, null, 2)}\n`,
);

console.log(`Built noindent-cli@${pkg.version} in npm-package/`);
console.log('Publish with: npm publish ./npm-package --access public');
