import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { fileURLToPath } from 'node:url';

const folder = new URL('../installer/windows/', import.meta.url);
const read = (name: string) => readFileSync(fileURLToPath(new URL(name, folder)), 'utf8');

// The installer writes only what its footprint declares: the declared folder, shortcuts and keys are
// those of the script, the install is per user, and the outbox of the user is never removed.
test('the installer script stays inside its declared footprint', () => {
  const footprint = JSON.parse(read('footprint.json')) as {
    folder: { path: string; installed: string[]; kept: string[] };
    shortcuts: string[];
    registry: string[];
  };
  const nsi = read('EcosystemUi.nsi');
  assert.match(nsi, /RequestExecutionLevel user/);
  assert.doesNotMatch(nsi, /SetShellVarContext all/);
  assert.match(nsi, /InstallDir "\$LOCALAPPDATA\\EcosystemUi"/);
  assert.match(nsi, /CreateShortcut "\$\{MENULNK\}"/);
  assert.match(nsi, /CreateShortcut "\$\{STARTLNK\}"/);
  assert.ok(footprint.shortcuts[1]?.includes('Startup\\Ecosystem UI.lnk') === true);
  for (const [key, line] of [['Software\\EcosystemUi', '"${KEY}" "InstallDir"'], ['Uninstall\\EcosystemUi', '"${UNINSTKEY}" "UninstallString"']] as const) {
    assert.ok(footprint.registry.some((entry) => entry.includes(key)), key);
    assert.ok(nsi.includes(`WriteRegStr HKCU ${line}`), key);
  }
  assert.ok(footprint.folder.kept.some((entry) => entry.startsWith('outbox')));
  assert.doesNotMatch(nsi, /Delete "\$INSTDIR\\outbox|RMDir \/r "\$INSTDIR"/);
  for (const file of ['app\\EcosystemUi.exe', 'app\\types\\types.json', 'app\\VERSION']) {
    assert.ok(footprint.folder.installed.some((entry) => entry.startsWith(file)), file);
  }
  assert.match(nsi, /File \/oname=EcosystemUi\.exe "\$\{PAYLOAD\}"/);
  assert.match(nsi, /File \/oname=types\.json "\$\{TYPES\}"/);
});

test('the installer is built with the NSIS pin of the ecosystem-control installer', () => {
  const build = read('build.py');
  assert.match(build, /"sha256": "fcdce3229717a2a148e7cda0ab5bdb667f39d8fb33ede1da8dabc336bd5ad110"/);
  assert.match(build, /"url": "https:\/\/downloads\.sourceforge\.net\/project\/nsis\/NSIS%203\/3\.10\/nsis-3\.10\.zip"/);
  assert.match(build, /refused: the checkout has changes/);
});
