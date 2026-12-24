// The membership of the packed library's source VIs, as LabVIEW records it in the VI files.
// A VI is a member of a library when LabVIEW has saved the VI as a member: the VI file then holds the file name of the
// owning library (measured 24 December 2026 with LabVIEW 2026: a VI saved as a member of "Missing in Project Tests.lvlib"
// holds that name as plain text; the 41 type VIs of this package, never saved as members, hold no library name).
// A library that only lists such VIs does not build: the LabVIEW CLI (ExecuteBuildSpec) stops at the first member with
// error 56002 "An item with this path already exists in the project"; the same library builds once the members record it.
// The check below tells the two cases apart before the build runs.

export function libraryMembers(lvlib: string): string[] {
  const names: string[] = [];
  const pattern = /<Item Name="([^"]+)" Type="VI" URL="[^"]*"\/>/g;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(lvlib)) !== null) {
    const name = match[1] ?? '';
    if (name.toLowerCase().endsWith('.vi')) names.push(name);
  }
  return names;
}

export function recordsLibrary(vi: Uint8Array, libraryFile: string): boolean {
  const needle = new TextEncoder().encode(libraryFile);
  outer: for (let i = 0; i <= vi.length - needle.length; i += 1) {
    for (let j = 0; j < needle.length; j += 1) {
      if (vi[i + j] !== needle[j]) continue outer;
    }
    return true;
  }
  return false;
}

export interface MemberFile {
  name: string;
  bytes: Uint8Array;
}

export function membersWithoutOwner(members: MemberFile[], libraryFile: string): string[] {
  return members.filter((m) => !recordsLibrary(m.bytes, libraryFile)).map((m) => m.name);
}
