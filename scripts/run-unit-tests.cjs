#!/usr/bin/env node
/**
 * Cross-platform unit-test runner.
 *
 * Node's `--test` glob expansion differs between Node versions and shells
 * (Node 20 on GitHub Actions does not expand a quoted glob), so enumerate the
 * compiled test files ourselves and pass explicit paths.
 */

'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const testsDir = path.resolve(__dirname, '..', 'out', 'test', 'unit');
if (!fs.existsSync(testsDir)) {
  console.error(`No compiled tests at ${testsDir}. Run "npm run compile" first.`);
  process.exit(1);
}

const files = fs
  .readdirSync(testsDir)
  .filter((file) => file.endsWith('.test.js'))
  .sort()
  .map((file) => path.join(testsDir, file));

if (files.length === 0) {
  console.error('No unit test files found in out/test/unit.');
  process.exit(1);
}

const result = spawnSync(process.execPath, ['--test', ...files], {
  stdio: 'inherit',
});
process.exit(result.status === null ? 1 : result.status);
