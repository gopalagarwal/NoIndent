/**
 * Integration test entry point (run with `npm run test:integration`).
 * Downloads a matching VS Code build and runs the suite inside the extension
 * host via @vscode/test-electron.
 */

import * as path from 'path';
import { runTests } from '@vscode/test-electron';

async function main(): Promise<void> {
  try {
    const extensionDevelopmentPath = path.resolve(__dirname, '../../');
    const extensionTestsPath = path.resolve(__dirname, './suite/index');
    await runTests({ extensionDevelopmentPath, extensionTestsPath });
  } catch (error) {
    console.error('Failed to run integration tests:', error);
    process.exit(1);
  }
}

void main();
