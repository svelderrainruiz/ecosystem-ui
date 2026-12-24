// The commands of the publication of the packed library (the workflow .github/workflows/publish-ppl.yml).
//   node src/publish-cli.ts check <tag>
//       exit 0 when the tag is v followed by a SemVer 2.0.0 version, else 1 (the reason on stdout).
//   node src/publish-cli.ts stamp <project .lvproj> <build specification> <tag> <output folder>
//       writes the stamped copy of the project and the file VERSION to the output folder; exit 2 on a usage
//       error or a file that the stamp refuses.
//   node src/publish-cli.ts owners <labview folder> [<library file name>]
//       exit 0 when every .vi member of the library (default: Ecosystem UI.lvlib) records the library in its file;
//       exit 3 with the names of the VIs that do not: the packed library does not build until LabVIEW saves them as
//       members (the build step of the workflow runs this check first).
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import { libraryMembers, membersWithoutOwner } from './membership.ts';
import { stampProject, versionFile, VERSION_FILENAME } from './stamp.ts';
import { labviewVersion, versionFromTag } from './semver.ts';

const [command, a, b, c, d] = process.argv.slice(2);
const usage =
  'usage: publish-cli.ts check <tag> | stamp <project> <build specification> <tag> <output folder> | owners <labview folder> [<library file name>]';

if (command === 'check' && a !== undefined && b === undefined) {
  try {
    const v = versionFromTag(a);
    console.log(`version ${v.major}.${v.minor}.${v.patch}${v.prerelease ? `-${v.prerelease}` : ''}${v.build ? `+${v.build}` : ''}`);
  } catch (error) {
    console.log((error as Error).message);
    process.exit(1);
  }
} else if (command === 'stamp' && a && b && c && d) {
  try {
    const v = versionFromTag(c);
    mkdirSync(d, { recursive: true });
    writeFileSync(path.join(d, path.basename(a)), stampProject(readFileSync(a, 'utf8'), b, labviewVersion(v)));
    writeFileSync(path.join(d, VERSION_FILENAME), versionFile(v));
    console.log(`stamped ${path.basename(a)} with ${v.major}.${v.minor}.${v.patch} (build number ${labviewVersion(v).build})`);
  } catch (error) {
    console.log((error as Error).message);
    process.exit(2);
  }
} else if (command === 'owners' && a) {
  const libraryFile = b ?? 'Ecosystem UI.lvlib';
  try {
    const folder = path.resolve(a);
    const names = libraryMembers(readFileSync(path.join(folder, libraryFile), 'utf8'));
    const present = new Set(readdirSync(folder));
    const missingFiles = names.filter((n) => !present.has(n));
    if (missingFiles.length > 0) throw new Error(`not in ${a}: ${missingFiles.join(', ')}`);
    const members = names.map((n) => ({ name: n, bytes: new Uint8Array(readFileSync(path.join(folder, n))) }));
    const missing = membersWithoutOwner(members, libraryFile);
    if (missing.length > 0) {
      console.log(`${missing.length} of ${members.length} VIs do not record ${libraryFile} (the build stops at the first one with error 56002):`);
      for (const n of missing) console.log(`  ${n}`);
      console.log(`Open ${libraryFile.replace(/\.lvlib$/, '')}.lvproj in LabVIEW, add these VIs to ${libraryFile} and save: LabVIEW writes the library into each VI.`);
      process.exit(3);
    }
    console.log(`${members.length} VIs record ${libraryFile}`);
  } catch (error) {
    console.log((error as Error).message);
    process.exit(2);
  }
} else {
  console.log(usage);
  process.exit(2);
}
