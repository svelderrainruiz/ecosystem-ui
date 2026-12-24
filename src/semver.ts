// The version of the UI is SemVer 2.0.0 (https://semver.org/spec/v2.0.0.html): MAJOR.MINOR.PATCH, an optional
// prerelease (-PRERELEASE) and optional build metadata (+BUILD); the three numbers never hold leading zeros.
// The version is read from the release tag, which is the letter v followed by the version (v1.2.3-rc.1+5).
export interface SemVer {
  major: number;
  minor: number;
  patch: number;
  prerelease: string;
  build: string;
}

const NUM = '0|[1-9]\\d*';
const IDENT = `(?:${NUM}|\\d*[a-zA-Z-][0-9a-zA-Z-]*)`;
const PATTERN = new RegExp(
  `^(${NUM})\\.(${NUM})\\.(${NUM})(?:-(${IDENT}(?:\\.${IDENT})*))?(?:\\+([0-9a-zA-Z-]+(?:\\.[0-9a-zA-Z-]+)*))?$`,
);

export function parseSemVer(version: string): SemVer {
  const m = PATTERN.exec(version);
  if (!m) throw new Error(`not a SemVer 2.0.0 version: ${JSON.stringify(version)}`);
  return {
    major: Number(m[1]),
    minor: Number(m[2]),
    patch: Number(m[3]),
    prerelease: m[4] ?? '',
    build: m[5] ?? '',
  };
}

export function versionFromTag(tag: string): SemVer {
  if (!/^v[^s]/.test(tag)) throw new Error(`a release tag is the letter v followed by a SemVer 2.0.0 version: ${JSON.stringify(tag)}`);
  return parseSemVer(tag.slice(1));
}

// The four numbers LabVIEW keeps for a build (the properties Bld_version.* of a build specification): the build
// number is the build metadata when it is one decimal number (+5 gives 5); any other build metadata (none, +sha.abc,
// +linux.5) gives 0, the full string staying on the VERSION file and on the indicator of the UI.
export function labviewVersion(v: SemVer): { major: number; minor: number; patch: number; build: number } {
  return { major: v.major, minor: v.minor, patch: v.patch, build: /^[0-9]+$/.test(v.build) && v.build.length < 10 ? Number(v.build) : 0 };
}