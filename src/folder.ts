// Reads the files below a folder for the check of an unpacked package (src/release-cli.ts; the rule itself is src/release.ts).

import { lstat, readdir, readFile, readlink, realpath, stat } from 'node:fs/promises';
import path from 'node:path';

/**
 * Reads every regular file below a folder and gives each file its path relative to the folder (separators `/`, as in the rows of git; the path of the folder it is read in is part of the key) and its bytes.
 * An entry is a link when readlink answers a target (a plain entry answers EINVAL; measured on Node 24.19.0 under Windows: a junction, a link to a folder and a link to a file, broken or not, answer a target). A link is never a folder of the walk: it is described by what it points to (stat of the link itself, which follows it), a regular file being read like the file; any other target is not read and named by warn with the reason (a folder, a target that cannot be read, a special file), so nothing is dropped in silence.
 * A folder is put on the list of folders and its real path into a Set at the same step, so a folder whose real path is already read is not read again; the walk is a loop, not a recursion.
 * A failure of the file system rejects the promise with the error of Node. The order of the entries of the Map is promised to no one: compareFiles sorts what it lists.
 */
export async function readFolder(folder: string, warn: (message: string) => void = (message) => console.warn(message)): Promise<Map<string, Uint8Array>> {
  const files = new Map<string, Uint8Array>();
  const read = new Set<string>([await realpath(folder)]);
  const folders: Array<[folderPath: string, relative: string]> = [[folder, '']];
  for (const [folderPath, relative] of folders) {
    for (const name of await readdir(folderPath)) {
      const key = relative ? `${relative}/${name}` : name;
      const entryPath = path.join(folderPath, name);
      let target: string | undefined;
      try {
        target = await readlink(entryPath);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'EINVAL') throw error;
      }
      if (target !== undefined) {
        let pointedTo: Awaited<ReturnType<typeof stat>>;
        try {
          pointedTo = await stat(entryPath);
        } catch (error) {
          warn(`${key}: a link whose target cannot be read (${(error as NodeJS.ErrnoException).code}); it is not read`);
          continue;
        }
        if (pointedTo.isFile()) files.set(key, new Uint8Array(await readFile(entryPath)));
        else if (pointedTo.isDirectory()) warn(`${key}: a link to a folder; it is not read`);
        else warn(`${key}: a link to a special file; it is not read`);
        continue;
      }
      const entry = await lstat(entryPath);
      if (entry.isDirectory()) {
        const realPath = await realpath(entryPath);
        if (read.has(realPath)) warn(`${key}: a folder already read; it is not read again`);
        else {
          read.add(realPath);
          folders.push([entryPath, key]);
        }
      } else if (entry.isFile()) files.set(key, new Uint8Array(await readFile(entryPath)));
      else warn(`${key}: a special file; it is not read`);
    }
  }
  return files;
}
