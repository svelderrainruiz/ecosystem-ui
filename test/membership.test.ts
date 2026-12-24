import assert from 'node:assert/strict';
import { test } from 'node:test';

import { libraryMembers, membersWithoutOwner, recordsLibrary } from '../src/membership.ts';

const encoder = new TextEncoder();
const lvlib = [
  '<Library LVVersion="20008000">',
  '\t<Item Name="Age.vi" Type="VI" URL="../Age.vi"/>',
  '\t<Item Name="Age.ctl" Type="VI" URL="../Age.ctl"/>',
  '\t<Item Name="Ecosystem UI.vi" Type="VI" URL="../Ecosystem UI.vi"/>',
  '</Library>',
].join('\n');

test('the library lists its .vi members, not the controls', () => {
  assert.deepEqual(libraryMembers(lvlib), ['Age.vi', 'Ecosystem UI.vi']);
});

test('a VI saved as a member records the library file name, a free VI does not', () => {
  const saved = encoder.encode('LabVIEW ... Owner ... Ecosystem UI.lvlib ...');
  assert.equal(recordsLibrary(saved, 'Ecosystem UI.lvlib'), true);
  assert.equal(recordsLibrary(encoder.encode('no library here'), 'Ecosystem UI.lvlib'), false);
  assert.equal(recordsLibrary(new Uint8Array(0), 'Ecosystem UI.lvlib'), false);
});

test('the members without the owner record are named', () => {
  const owned = encoder.encode('Ecosystem UI.lvlib');
  assert.deepEqual(
    membersWithoutOwner([{ name: 'Age.vi', bytes: owned }, { name: 'Unit.vi', bytes: encoder.encode('x') }], 'Ecosystem UI.lvlib'),
    ['Unit.vi'],
  );
});
