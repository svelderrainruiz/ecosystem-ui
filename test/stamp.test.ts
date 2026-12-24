import assert from 'node:assert/strict';
import { test } from 'node:test';

import { stampProject, versionFile } from '../src/stamp.ts';
import { parseSemVer } from '../src/semver.ts';

// The block of a packed library build specification as LabVIEW saves it (the property names and the shape
// are those of a saved project of 24 December 2026; the values are shortened).
const project = (open: string, props: string) => `<Project Type="Project" LVVersion="20008000">\n\t<Item Name="My Computer" Type="My Computer">\n\t\t<Item Name="Build Specifications" Type="Build">\n${open}\n${props}\t\t\t</Item>\n\t\t</Item>\n\t</Item>\n</Project>\n`;
const spec = (extra: string) => `\t\t\t<Item Name="Ecosystem UI PPL" Type="Packed Library">\n\t\t\t\t<Property Name="Bld_buildSpecName" Type="Str">Ecosystem UI PPL</Property>\n${extra}\t\t\t</Item>`;
const auto = '\t\t\t\t<Property Name="Bld_autoIncrement" Type="Bool">true</Property>\n';

test('the stamp writes the four numbers and stops the auto-increment inside the block only', () => {
  const text = project(spec(auto + '\t\t\t\t<Property Name="Bld_version.major" Type="Int">1</Property>\n'), '');
  const out = stampProject(text, 'Ecosystem UI PPL', { major: 2, minor: 3, patch: 4, build: 7 });
  assert.match(out, /<Property Name="Bld_autoIncrement" Type="Bool">false<\/Property>/);
  assert.match(out, /<Property Name="Bld_version.major" Type="Int">2<\/Property>/);
  for (const name of ['minor', 'patch', 'build']) assert.match(out, new RegExp(`<Property Name="Bld_version.${name}" Type="Int">\\d+</Property>`));
  assert.match(out, /<Property Name="Bld_version.minor" Type="Int">3<\/Property>/);
  assert.match(out, /<Property Name="Bld_version.patch" Type="Int">4<\/Property>/);
  assert.match(out, /<Property Name="Bld_version.build" Type="Int">7<\/Property>/);
  assert.ok(out.startsWith('<Project Type="Project" LVVersion="20008000">'));
});

test('a project without exactly one packed library specification of the name is refused', () => {
  const text = project(spec(auto), '');
  assert.throws(() => stampProject(text, 'Other PPL', { major: 1, minor: 0, patch: 0, build: 0 }), /exactly one/);
  assert.throws(() => stampProject(project(spec(auto), '') + spec(auto), 'Ecosystem UI PPL', { major: 1, minor: 0, patch: 0, build: 0 }), /exactly one/);
  assert.throws(() => stampProject(project(spec(auto + '\t\t\t\t<Item Name="nested" Type="Str">x</Item>\n'), ''), 'Ecosystem UI PPL', { major: 1, minor: 0, patch: 0, build: 0 }), /nested item/);
});

test('the VERSION file carries the full version, prerelease and build metadata included', () => {
  assert.equal(versionFile(parseSemVer('1.2.3-rc.1+sha.abc')), '1.2.3-rc.1+sha.abc\n');
  assert.equal(versionFile(parseSemVer('1.2.3')), '1.2.3\n');
});