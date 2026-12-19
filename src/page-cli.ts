// Writes the page of a reading: `npm run page -- <frame file> [--threads <N>]` parses the frame text of the gateway into a reading
// and writes out/page.html; without a frame file, the page of the example reading (examples/reference-reading.ts) is written.
// --threads <N> parses the fact rows of the frame on N CPU threads (src/threads.ts, UI-REQ-009); without the option the parser of
// src/parse.ts runs, which stays the reference and gives the same reading (test/threads.test.ts, case a).
// The example reading is a Reading and not a frame, so --threads needs a frame file.
// The age of the reading is judged against the clock of the run.
// Exit 0: the page is written and nothing is printed; 2: a wrong argument (the reason on stderr).

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import type { TimeStamp } from '../types/time.ts';
import { reading as exampleReading } from '../examples/reference-reading.ts';
import { parseFrameText } from './parse.ts';
import { renderPage } from './page.ts';
import { parseFrameTextThreaded } from './threads.ts';

const pad = (n: number): string => String(n).padStart(2, '0');

/** The moment in the fixed format `YYYY-MM-DDTHH:MM:SS+HH:MM`, in the offset of the computer. */
export function nowStamp(date: Date): TimeStamp {
  const offset = -date.getTimezoneOffset();
  const sign = offset >= 0 ? '+' : '-';
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}${sign}${pad(Math.floor(Math.abs(offset) / 60))}:${pad(Math.abs(offset) % 60)}`;
}

/** The arguments of the page command: a frame file (optional) and `--threads <N>` (optional, after the file). */
export interface PageArguments {
  file: string | undefined;
  threads: number | undefined;
}

/**
 * Reads the arguments of the page command. The two forms are `<frame file>` and `<frame file> --threads <N>`;
 * no argument gives the example reading. Each wrong argument is a RangeError that names what is wrong.
 */
export function pageArguments(args: string[]): PageArguments {
  if (args.length === 0) return { file: undefined, threads: undefined };
  const [file, option, value] = args;
  if (file === undefined || file.startsWith('-')) {
    throw new RangeError(`page: a frame file is expected first (page <frame file> [--threads <N>]), not ${file}`);
  }
  if (args.length === 1) return { file, threads: undefined };
  if (option !== '--threads') {
    throw new RangeError(`page: the only option is --threads <N>, not ${args.slice(1).join(' ')}`);
  }
  if (value === undefined) {
    throw new RangeError(`--threads: the number of CPU threads is missing (page ${file} --threads <N>)`);
  }
  if (args.length !== 3) {
    throw new RangeError(`page: the arguments are <frame file> [--threads <N>], not ${args.join(' ')}`);
  }
  if (!/^[1-9]\d*$/.test(value)) {
    throw new RangeError(`--threads: a positive whole number of CPU threads is expected, not ${value}`);
  }
  return { file, threads: Number(value) };
}

// Not exported: the page command runs only under the main-module check below, whose catch
// prints the reason of a RangeError and sets exit 2; no other module can call it.
async function main(args: string[]): Promise<void> {
  const { file, threads } = pageArguments(args);
  const now = nowStamp(new Date());
  const reading = file === undefined
    ? exampleReading
    : threads === undefined
      ? parseFrameText(readFileSync(file, 'utf8'), now)
      : await parseFrameTextThreaded(readFileSync(file, 'utf8'), now, { threads });
  mkdirSync('out', { recursive: true });
  writeFileSync('out/page.html', renderPage(reading), 'utf8');
}

if (process.argv[1] !== undefined && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  try {
    await main(process.argv.slice(2));
  } catch (error) {
    if (!(error instanceof RangeError)) throw error;
    console.error(error.message);
    process.exitCode = 2;
  }
}
