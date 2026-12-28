/**
 * Integration smoke tests that run inside the VS Code extension host.
 * They verify the extension activates cleanly and that its package.json
 * contributions (KYAML language + conversion commands) are registered.
 */

import * as assert from 'assert';
import * as vscode from 'vscode';

suite('NoIndent extension', () => {
  async function getExtension(): Promise<vscode.Extension<unknown>> {
    const extension =
      vscode.extensions.getExtension('noindent.noindent-extension') ??
      vscode.extensions.all.find((candidate) =>
        candidate.id.endsWith('.noindent-extension'),
      );
    assert.ok(extension, 'NoIndent extension not found');
    return extension!;
  }

  test('activates without throwing', async () => {
    const extension = await getExtension();
    await extension.activate();
    assert.ok(extension.isActive, 'extension should be active');
  });

  test('contributes the KYAML language', async () => {
    await (await getExtension()).activate();
    const languages = await vscode.languages.getLanguages();
    assert.ok(languages.includes('kyaml'), 'kyaml language not contributed');
  });

  test('registers all conversion commands', async () => {
    await (await getExtension()).activate();
    const commands = await vscode.commands.getCommands(true);
    for (const id of [
      'noindent.convertYamlToKyaml',
      'noindent.convertKyamlToYaml',
      'noindent.convertYamlToJson',
      'noindent.convertJsonToYaml',
      'noindent.convertKyamlToJson',
      'noindent.convertJsonToKyaml',
      'noindent.convertFormat',
      'noindent.convertFormatNewEditor',
      'noindent.beautify',
    ]) {
      assert.ok(commands.includes(id), `missing command ${id}`);
    }
  });

  test('registers language model tools', async () => {
    await (await getExtension()).activate();
    if (typeof vscode.lm?.registerTool !== 'function') {
      return; // Language Model Tools API is not available in this VS Code.
    }
    const names = vscode.lm.tools.map((tool) => tool.name);
    for (const name of [
      'noindent_convert_formats',
      'noindent_beautify_document',
      'noindent_diagnose_document',
      'noindent_get_document_stats',
    ]) {
      assert.ok(names.includes(name), `missing language model tool ${name}`);
    }
  });
});
