/**
 * Mocha runner used by @vscode/test-electron. Loads every compiled
 * `*.test.js` file in this directory.
 */

import * as path from 'path';
import { readdirSync } from 'fs';
import Mocha from 'mocha';

export function run(): Promise<void> {
  const mocha = new Mocha({
    ui: 'tdd',
    color: true,
    timeout: 15000,
  });

  const testsRoot = path.resolve(__dirname);
  return new Promise((resolve, reject) => {
    for (const file of readdirSync(testsRoot)) {
      if (file.endsWith('.test.js')) {
        mocha.addFile(path.join(testsRoot, file));
      }
    }
    try {
      mocha.run((failures: number) => {
        if (failures > 0) {
          reject(new Error(`${failures} tests failed.`));
        } else {
          resolve();
        }
      });
    } catch (error) {
      reject(error);
    }
  });
}
