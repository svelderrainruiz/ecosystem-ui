// The rule of the package of a release (ecosystem wiki, Ecosystem-UI-requirements, UI-REQ-007: the release rule and the publication
// workflows): the tree of the released commit without the folder `labview/` and without any file of type `.vi`.
// The functions here work on the rows of `git ls-tree -r -z <commit>` and on bytes; the command line is src/release-cli.ts.

import { createHash } from 'node:crypto';

export interface TreeRow {
  mode: string;
  type: string;
  id: string;
  path: string;
}

export interface SumLine {
  hex: string;
  name: string;
}

export interface Difference {
  path: string;
  reason: string;
}

/** Parses the output of `git ls-tree -r -z <commit>`: one row `<mode> <type> <id> TAB <path>` per record, records separated by NUL. */
export function parseLsTree(text: string): TreeRow[] {
  const rows: TreeRow[] = [];
  for (const record of text.split('\0')) {
    if (record === '') continue;
    const tab = record.indexOf('\t');
    const head = tab < 0 ? '' : record.slice(0, tab);
    const parts = head.split(' ');
    if (tab < 0 || parts.length !== 3 || !/^[0-9a-f]{40}$/.test(parts[2] ?? '')) {
      throw new Error(`not a row of git ls-tree: ${JSON.stringify(record)}`);
    }
    rows.push({ mode: parts[0]!, type: parts[1]!, id: parts[2]!, path: record.slice(tab + 1) });
  }
  return rows;
}

/** True for a path that the package of a release leaves out: a file of the folder `labview/`, or any file of type `.vi`. */
export function excludedFromPackage(filePath: string): boolean {
  return filePath.startsWith('labview/') || filePath.endsWith('.vi');
}

/** The blobs of the tree that the package of the release carries, in the order of git (by path). */
export function packageRows(rows: TreeRow[]): TreeRow[] {
  return rows.filter((row) => row.type === 'blob' && !excludedFromPackage(row.path));
}

/** The id git gives a blob: the SHA-1 of `blob <size> NUL <bytes>`, what `git hash-object` prints and `git ls-tree` lists; the id is compared with the rows of the commit, it protects nothing. */
export function blobId(bytes: Uint8Array): string {
  const head = Buffer.from(`blob ${bytes.length}\0`, 'utf8');
  return createHash('sha1').update(head).update(bytes).digest('hex');
}

/** The SHA-256 of bytes, as 64 lowercase hex characters. */
export function sha256Hex(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}

/** One line of SHA256SUMS in the form `sha256sum` writes: 64 lowercase hex characters, two spaces, the name. */
export function sumLine(line: SumLine): string {
  return `${line.hex}  ${line.name}\n`;
}

/** The order of two paths: that of their UTF-8 bytes, the order git sorts tree entries by (the same on every platform). */
export function byBytes(a: string, b: string): number {
  return Buffer.compare(Buffer.from(a, 'utf8'), Buffer.from(b, 'utf8'));
}

/**
 * Compares the files of an unpacked package (path with `/`, bytes) with the blobs of the commit.
 * Every difference is listed once: a file of the package that is missing, a file that is not in the package, a file whose bytes differ.
 */
export function compareFiles(files: Map<string, Uint8Array>, rows: TreeRow[]): Difference[] {
  const expected = new Map(packageRows(rows).map((row) => [row.path, row.id]));
  const differences: Difference[] = [];
  for (const filePath of expected.keys()) {
    if (!files.has(filePath)) differences.push({ path: filePath, reason: 'missing from the package' });
  }
  for (const [filePath, bytes] of files) {
    const id = expected.get(filePath);
    if (id === undefined) differences.push({ path: filePath, reason: 'not in the package' });
    else if (blobId(bytes) !== id) differences.push({ path: filePath, reason: 'differs from the blob of the commit' });
  }
  return differences.sort((a, b) => byBytes(a.path, b.path));
}
