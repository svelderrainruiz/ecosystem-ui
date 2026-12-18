// Builds the package of a release and checks an unpacked package against the blobs of its commit (UI-REQ-007, the release rule and
// the publication workflows; the rule itself is src/release.ts).
//   npm run release-pack -- <commit> <out-dir>    the tar and zip archives of the package of the commit, and SHA256SUMS, written to <out-dir>
//   npm run release-check -- <commit> <folder>   every file below <folder> (an unpacked archive, its folder named by the prefix) against the blobs of the commit
// Exit 0: done, no difference; 1: differences found (each listed on stdout); 2: a usage error or a failed command.
// The package is the archive of the commit itself (git archive of the commit, one exclude pathspec per path the rule leaves out), so
// every archived file is the blob of the commit and the time of an entry is the commit's: two runs give the same bytes. Measured on this
// host, whose global core.autocrlf is true (the working copies hold CRLF): the two archives of the published commit equal the published
// release assets byte for byte, and the check of the unpacked archive against the commit finds 0 differences.
// core.autocrlf=false is given to every git command on its command line and, for the two archive commands, once more in the
// environment (GIT_CONFIG_COUNT=1): a command-line setting and an environment setting hold against any configuration file.

import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { compareFiles, excludedFromPackage, parseLsTree, sha256Hex, sumLine } from './release.ts';
import { readFolder } from './folder.ts';

const repository = path.resolve(fileURLToPath(import.meta.url), '..', '..');

function git(args: string[], env: NodeJS.ProcessEnv = {}, input?: string): Buffer {
  const run = spawnSync('git', ['-C', repository, '-c', 'core.autocrlf=false', ...args], { env: { ...process.env, ...env }, input, maxBuffer: 64 * 1024 * 1024 });
  if (run.error !== undefined || run.status !== 0) throw new Error(`git ${args.join(' ')}: ${run.error?.message ?? run.stderr.toString('utf8').trim()}`);
  return run.stdout;
}

const text = (bytes: Buffer): string => bytes.toString('utf8');

/** The rows of `git ls-tree -r -z` of a commit, after the commit is resolved to its full id. */
function commitRows(commit: string): { sha: string; rows: ReturnType<typeof parseLsTree> } {
  const sha = text(git(['rev-parse', '--verify', `${commit}^{commit}`])).trim();
  return { sha, rows: parseLsTree(text(git(['ls-tree', '-r', '-z', sha]))) };
}

function pack(commit: string, outDir: string): number {
  const { sha, rows } = commitRows(commit);
  const pkg = JSON.parse(text(git(['show', `${sha}:package.json`]))) as { name: string; version: string };
  const excluded = rows.filter((row) => row.type === 'blob' && excludedFromPackage(row.path)).map((row) => row.path);
  mkdirSync(outDir, { recursive: true });
  const pathspec = ['.', ...excluded.map((filePath) => `:(exclude,literal)${filePath}`)];
  const archiveEnv = { GIT_CONFIG_COUNT: '1', GIT_CONFIG_KEY_0: 'core.autocrlf', GIT_CONFIG_VALUE_0: 'false' };
  const tar = `${pkg.name}-${pkg.version}.tar`;
  const zip = `${pkg.name}-${pkg.version}.zip`;
  const prefix = `${pkg.name}-${pkg.version}/`;
  git(['archive', '--format=tar', `--prefix=${prefix}`, '-o', path.join(outDir, tar), sha, '--', ...pathspec], archiveEnv);
  git(['archive', '--format=zip', `--prefix=${prefix}`, '-o', path.join(outDir, zip), sha, '--', ...pathspec], archiveEnv);
  const lines = [tar, zip].map((name) => ({ hex: sha256Hex(readFileSync(path.join(outDir, name))), name }));
  writeFileSync(path.join(outDir, 'SHA256SUMS'), lines.map(sumLine).join(''), 'utf8');
  console.log(`commit ${sha}`);
  console.log(`${rows.filter((row) => row.type === 'blob').length - excluded.length} files in the package by the rule (${excluded.length} left out); the archives' own content is what check reads`);
  for (const line of lines) console.log(`${line.name}  ${readFileSync(path.join(outDir, line.name)).length} bytes  ${line.hex}`);
  return 0;
}

function list(label: string, differences: { path: string; reason: string }[]): number {
  for (const difference of differences) console.log(`${label}: ${difference.path} ${difference.reason}`);
  console.log(`${label}: ${differences.length} differences`);
  return differences.length === 0 ? 0 : 1;
}

async function check(commit: string, folder: string): Promise<number> {
  const { sha, rows } = commitRows(commit);
  console.log(`commit ${sha}`);
  return list(`check ${folder}`, compareFiles(await readFolder(folder), rows));
}

async function main(argv: string[]): Promise<number> {
  const [command, argument, out] = argv;
  const usage = () => {
    console.log('usage: node src/release-cli.ts pack <commit> <out-dir> | check <commit> <folder>');
    return 2;
  };
  if (argv.length !== 3 || argument === undefined || out === undefined) return usage();
  if (command === 'pack') return run('pack', () => pack(argument, out));
  if (command === 'check') return run('check', () => check(argument, out));
  return usage();
}

async function run(label: string, command: () => number | Promise<number>): Promise<number> {
  try {
    return await command();
  } catch (error) {
    console.log(`${label}: ${error instanceof Error ? error.message : String(error)}`);
    return 2;
  }
}

try {
  process.exitCode = await main(process.argv.slice(2));
} catch (error) {
  // A failure outside the two commands' own handling (a programming error) ends the command with 2, never with 0.
  console.error(error);
  process.exitCode = 2;
}
