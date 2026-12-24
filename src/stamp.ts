// Stamps the version of a release on the build specification of the packed library in a LabVIEW project file
// (.lvproj, XML): the properties Bld_version.major, Bld_version.minor, Bld_version.patch and Bld_version.build of
// the specification take the four numbers of the tag, and Bld_autoIncrement becomes false, so that the build
// keeps the version the tag fixed (a specification that increments on its own changes the version at every
// build and saves the project). The full SemVer string is written to the file VERSION beside the built library:
// the UI reads it on its indicator when the LabVIEW CLI gives it no argument.
// The stamp changes only the properties named above inside the block of one build specification (from its
// opening Item to the first closing Item). It refuses a file that does not hold exactly one block of that name.

export interface LabVIEWVersion { major: number; minor: number; patch: number; build: number }

export function stampProject(text: string, specName: string, version: LabVIEWVersion): string {
  const open = `<Item Name="${specName}" Type="Packed Library">`;
  if (text.split(open).length !== 2) throw new Error(`the project must hold exactly one packed library build specification named ${JSON.stringify(specName)}`);
  const start = text.indexOf(open);
  const end = text.indexOf('</Item>', start);
  if (end < 0) throw new Error('the build specification has no closing Item');
  let block = text.slice(start, end);
  if (block.includes('<Item ', open.length)) throw new Error('the build specification holds a nested item: the stamp refuses the file');
  const newline = block.includes('\r\n') ? '\r\n' : '\n';
  const set = (name: string, type: 'Int' | 'Bool', value: string): void => {
    const re = new RegExp(`<Property Name="${name}" Type="${type}">[^<]*</Property>`);
    const line = `<Property Name="${name}" Type="${type}">${value}</Property>`;
    if (re.test(block)) {
      block = block.replace(re, line);
    } else {
      block = block.replace(/\s*$/, '') + newline + '\t\t\t\t' + line + newline + '\t\t\t';
    }
  };
  set('Bld_autoIncrement', 'Bool', 'false');
  for (const name of ['major', 'minor', 'patch', 'build'] as const) set(`Bld_version.${name}`, 'Int', String(version[name]));
  return text.slice(0, start) + block + text.slice(end);
}

export const VERSION_FILENAME = 'VERSION';

export function versionFile(v: { prerelease: string; build: string; major: number; minor: number; patch: number }): string {
  return `${v.major}.${v.minor}.${v.patch}${v.prerelease ? `-${v.prerelease}` : ''}${v.build ? `+${v.build}` : ''}\n`;
}