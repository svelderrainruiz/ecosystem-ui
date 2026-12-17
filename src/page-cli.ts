// Writes the page of a reading: `npm run page -- <frame file>` parses the frame text of the gateway into a reading
// (src/parse.ts) and writes out/page.html; without a file, the page of the example reading (examples/reference-reading.ts) is written.
// The age of the reading is judged against the clock of the run.

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import type { TimeStamp } from '../types/time.ts';
import { reading as exampleReading } from '../examples/reference-reading.ts';
import { parseFrameText } from './parse.ts';
import { renderPage } from './page.ts';

const pad = (n: number): string => String(n).padStart(2, '0');

/** The moment in the fixed format `YYYY-MM-DDTHH:MM:SS+HH:MM`, in the offset of the computer. */
export function nowStamp(date: Date): TimeStamp {
  const offset = -date.getTimezoneOffset();
  const sign = offset >= 0 ? '+' : '-';
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}${sign}${pad(Math.floor(Math.abs(offset) / 60))}:${pad(Math.abs(offset) % 60)}`;
}

const file = process.argv[2];
const now = nowStamp(new Date());
const reading = file === undefined ? exampleReading : parseFrameText(readFileSync(file, 'utf8'), now);
mkdirSync('out', { recursive: true });
writeFileSync('out/page.html', renderPage(reading), 'utf8');
