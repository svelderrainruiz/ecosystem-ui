import assert from 'node:assert/strict';
import { test } from 'node:test';

import { labviewVersion, parseSemVer, versionFromTag } from '../src/semver.ts';

test('a SemVer 2.0.0 version is read into its five parts', () => {
  const v = parseSemVer('1.2.3-rc.1+sha.abc');
  assert.deepEqual([v.major, v.minor, v.patch, v.prerelease, v.build], [1, 2, 3, 'rc.1', 'sha.abc']);
  const plain = parseSemVer('0.0.0');
  assert.deepEqual([plain.prerelease, plain.build], ['', '']);
});

test('what SemVer 2.0.0 refuses is refused', () => {
  for (const bad of ['1.2', '1.2.3.4', '01.2.3', '1.02.3', '1.2.03', '1.2.3-', '1.2.3+', '1.2.3-01', '1.2.3-rc.01', '1.2.3+b+c', 'v1.2.3', '1.2.3-rc+']) {
    assert.throws(() => parseSemVer(bad), /not a SemVer 2.0.0 version/, bad);
  }
});

test('a tag is v and the version; a number that is not a version is refused', () => {
  assert.equal(versionFromTag('v2.0.0').major, 2);
  assert.throws(() => versionFromTag('2.0.0'), /letter v/);
  assert.throws(() => versionFromTag('vx'), /not a SemVer 2.0.0 version/);
});

test('the four numbers LabVIEW keeps: the build is the build metadata only when it is one number', () => {
  assert.deepEqual(labviewVersion(parseSemVer('1.2.3+5')), { major: 1, minor: 2, patch: 3, build: 5 });
  assert.equal(labviewVersion(parseSemVer('1.2.3')).build, 0);
  assert.equal(labviewVersion(parseSemVer('1.2.3+sha.abc')).build, 0);
  assert.equal(labviewVersion(parseSemVer('1.2.3-rc.1')).build, 0);
});