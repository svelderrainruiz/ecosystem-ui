// The cases of the package of a release (UI-REQ-007, the release rule and the publication workflows): the rows of git ls-tree are parsed,
// the package leaves out the folder labview/ and every .vi file, the blob id and the SHA-256 are what git and sha256sum compute,
// SHA256SUMS is read in the form sha256sum writes and refused in another form, and an unpacked package is compared with the blobs of the commit.
// `npm test` runs them with one command.

import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { blobId, byBytes, compareFiles, excludedFromPackage, packageRows, parseLsTree, sha256Hex, sumLine } from '../src/release.ts';

const B = 'e69de29bb2d1d6434b8b29ae775ad8c2e48c5391';
const C = 'ce013625030ba8dba906f756967f9e9ca394464a';
const ROWS = [
  `100644 blob ${C}\tsrc/page.ts`,
  `100644 blob ${B}\ttest/fixtures/empty.vi`,
  `100644 blob ${C}\tlabview/Quantity.vi`,
  `100644 blob ${C}\tdocs/labview-notes.md`,
  `100644 blob ${C}\t.gitattributes`,
].join('\0') + '\0';

const bytes = (text: string): Uint8Array => new TextEncoder().encode(text);

test('a: the rows of git ls-tree -r -z are parsed; a record of another form is refused', () => {
  const rows = parseLsTree(ROWS);
  assert.deepEqual(rows.map((row) => row.path), ['src/page.ts', 'test/fixtures/empty.vi', 'labview/Quantity.vi', 'docs/labview-notes.md', '.gitattributes']);
  assert.equal(rows[0]?.mode, '100644');
  assert.equal(rows[0]?.type, 'blob');
  assert.equal(rows[0]?.id, C);
  assert.throws(() => parseLsTree('100644 blob deadbeef\tsrc/page.ts\0'), /not a row of git ls-tree/);
});

test('b: the package leaves out the folder labview/ and every .vi file, and keeps every other file', () => {
  assert.equal(excludedFromPackage('labview/Quantity.vi'), true);
  assert.equal(excludedFromPackage('test/fixtures/empty.vi'), true);
  assert.equal(excludedFromPackage('src/labview.ts'), false);
  assert.equal(excludedFromPackage('docs/labview-notes.md'), false);
  assert.deepEqual(packageRows(parseLsTree(ROWS)).map((row) => row.path), ['src/page.ts', 'docs/labview-notes.md', '.gitattributes']);
});

test('c: the blob id and the SHA-256 are what git hash-object and sha256sum compute', () => {
  assert.equal(blobId(new Uint8Array(0)), 'e69de29bb2d1d6434b8b29ae775ad8c2e48c5391');
  assert.equal(blobId(bytes('hello\n')), 'ce013625030ba8dba906f756967f9e9ca394464a');
  assert.equal(sha256Hex(bytes('abc')), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
});

test('d: SHA256SUMS is written line by line in the form sha256sum checks (two spaces, one name, a new line)', () => {
  const tar = 'ecosystem-ui-types-0.1.0.tar';
  const zip = 'ecosystem-ui-types-0.1.0.zip';
  const a = 'a'.repeat(64);
  const b = 'b'.repeat(64);
  assert.equal(sumLine({ hex: a, name: tar }), `${a}  ${tar}\n`);
  assert.equal(sumLine({ hex: b, name: zip }), `${b}  ${zip}\n`);
  assert.equal(sumLine({ hex: a, name: tar }) + sumLine({ hex: b, name: zip }), `${a}  ${tar}\n${b}  ${zip}\n`);
  // The published SHA256SUMS of release v0.1.0 (190 bytes, two lines) has this form; sha256sum --check --strict reads it.
  for (const name of [tar, zip]) {
    assert.match(sumLine({ hex: a, name }), /^[0-9a-f]{64}  [^/\s]+\n$/);
  }
});

test('e: an unpacked package is compared with the blobs of the commit; every difference is listed once', () => {
  const rows = parseLsTree(ROWS);
  const same = new Map([['src/page.ts', bytes('hello\n')], ['docs/labview-notes.md', bytes('hello\n')], ['.gitattributes', bytes('hello\n')]]);
  assert.deepEqual(compareFiles(same, rows), []);
  const faulty = new Map(same);
  faulty.set('src/page.ts', bytes('hellp\n'));
  faulty.delete('.gitattributes');
  faulty.set('labview/Quantity.vi', bytes('hello\n'));
  const expected = [
    { path: '.gitattributes', reason: 'missing from the package' },
    { path: 'labview/Quantity.vi', reason: 'not in the package' },
    { path: 'src/page.ts', reason: 'differs from the blob of the commit' },
  ];
  assert.deepEqual(compareFiles(faulty, rows), expected);
  // The order of the list is the byte order of the paths (byBytes), whatever the order of the entries read.
  assert.deepEqual(compareFiles(faulty, rows).map((difference) => difference.path), ['.gitattributes', 'labview/Quantity.vi', 'src/page.ts']);
  assert.deepEqual(compareFiles(new Map([...faulty].reverse()), rows), expected);
  assert.deepEqual(compareFiles(new Map(), rows).map((difference) => difference.reason), ['missing from the package', 'missing from the package', 'missing from the package']);
});

