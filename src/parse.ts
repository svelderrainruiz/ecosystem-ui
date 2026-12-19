// The parser of the frame into a Reading (phase 1b of the official UI, UI-REQ-006).
// The grammar is the gateway's (Program.cs: Reading.SplitFact, Reading.FromScriptOutput, ReadingCache.Frame); every rule here names its twin.

import type { Age, Banner, Change, ChangeEntry, Colour, Entry, Fact, FrameBody, Health, Limit, Line, Quantity, Reading, State, TimeStamp, Unit } from '../types/index.ts';
import { decodeFrame, FRAME_FORMAT } from './format.ts';
import { normalizeStamp, readingDate, secondsBetween, stampOf, timeOf } from './time.ts';

/** The parts of a fact row between the split and the record: group, name, description (the text in parentheses, '' when none) and the value. */
export interface SplitFact {
  group: string;
  name: string;
  description: string;
  value: string;
}

const STATE_OF: Record<string, State> = { green: 'G', amber: 'A', red: 'R' };
const LAMP_OF: Record<State, Colour> = { G: 'green', A: 'amber', R: 'red', N: 'off' };
const UNITS: Record<string, Unit> = { '%': 'percent', degC: 'degC', degF: 'degF', W: 'W', GiB: 'GiB', MiB: 'MiB', GB: 'GB', MB: 'MB', Gbps: 'Gbps', Mbps: 'Mbps', 'GB/s': 'GB/s', 'MB/s': 'MB/s', s: 's', min: 'min', h: 'h', d: 'd' };
const NO_LIMIT: Limit = { kind: 'none', value: 0, unit: 'none', brokenState: 'G' };
const EMPTY_AGE: Age = { seconds: 0, limitSeconds: 0, state: 'N' };

/** The default of a Fact: the value of a `Read` whose `read` is false (UI-REQ-005). */
export function emptyFact(): Fact {
  return { group: '', name: '', description: '', entries: [], state: 'N', taken: '', age: EMPTY_AGE };
}

/** The default of a Change. */
export function emptyChange(): Change {
  return { since: '', watched: 0, changed: 0, entries: [] };
}

/** The fact row grammar of the script, the gateway's `Reading.SplitFact`: `group | name (description): value` or `group | name: value`; null when the line has no fact form. */
export function splitFact(line: string): SplitFact | null {
  const bar = line.indexOf(' | ');
  if (bar < 0) {
    return null;
  }
  const rest = line.slice(bar + 3);
  const descEnd = rest.indexOf('): ');
  let head: string;
  let value: string;
  if (descEnd >= 0 && rest.slice(0, descEnd).includes('(')) {
    head = rest.slice(0, descEnd);
    value = rest.slice(descEnd + 3);
  } else {
    const colon = rest.indexOf(': ');
    if (colon < 0) {
      return null;
    }
    head = rest.slice(0, colon);
    value = rest.slice(colon + 2);
  }
  const h = head.trimEnd();
  const open = h.indexOf('(');
  const name = (open >= 0 ? h.slice(0, open) : h).trim();
  return { group: line.slice(0, bar).trim(), name, description: open >= 0 ? h.slice(open + 1).trim() : '', value: value.trim() };
}

/** The four header lines of the body: state, why, the time of the reading, and the block as it follows. */
export function parseBody(body: string): FrameBody {
  const lines = body.split('\n');
  const first = (lines[0] ?? '').trim();
  const state: State = first === 'G' || first === 'A' || first === 'R' ? first : 'R';
  const taken = lines[2] ?? '';
  return {
    state,
    why: (lines[1] ?? '').trim(),
    readingTaken: taken.startsWith('reading taken ') ? taken.slice('reading taken '.length).trim() : '',
    block: lines.slice(3).join('\n'),
  };
}

/** Whether the body is a stale frame: the gateway's `ReadingCache.Frame` replaces the reason by a banner that starts with these words. */
export function isStaleBody(body: FrameBody): boolean {
  return body.why.startsWith('the reading is stale: ');
}

/** Splits a value on `;` outside parentheses (a value may hold a parenthesis with its own semicolons: `3.8 / 61 GiB used (6 %; limit 90 %)`). */
export function splitSegments(value: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let current = '';
  for (const ch of value) {
    if (ch === '(') {
      depth++;
    } else if (ch === ')') {
      depth = Math.max(0, depth - 1);
    }
    if (ch === ';' && depth === 0) {
      parts.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  if (current.trim().length > 0) {
    parts.push(current.trim());
  }
  return parts;
}

const NUMBER_TOKEN = /^(-?\d+(?:\.\d+)?)([A-Za-z%])?$/;
const PUNCTUATION = /^[(),;:]+|[(),;:]+$/g;

/** The words of a text, without the punctuation that brackets them (`(1 h)` gives `1` and `h`; `%);` gives `%`). */
export function tokensOf(text: string): string[] {
  return text.split(/\s+/).map((w) => w.replace(PUNCTUATION, '')).filter((w) => w.length > 0);
}

/** The first number of a text as a word (`3.8` of `3.8 / 61 GiB used`, `1` of `(1 h)`), never a digit inside a word (`Data1`, `word0`, `2026-12-17`), and the unit written after it or attached (`%`); a number with a letter attached (`476.9G`) has the unit `none`. The value is 0 when the text holds no number as a word; the text is then the value. */
export function firstNumber(text: string): { value: number; unit: Unit } {
  const tokens = tokensOf(text);
  for (let i = 0; i < tokens.length; i++) {
    const m = NUMBER_TOKEN.exec(tokens[i] ?? '');
    if (m === null) {
      continue;
    }
    const attached = m[2] ?? '';
    const unit: Unit = attached === '%' ? 'percent' : attached.length > 0 ? 'none' : (UNITS[tokens[i + 1] ?? ''] ?? 'none');
    return { value: Number(m[1]), unit };
  }
  return { value: 0, unit: 'none' };
}

/** The key of a value segment: its last purely alphabetic word when that word is not a unit (`57.2 GiB free`, `24 threads`), else its first lower-case word when the segment has several words (`load 0.41`, `device sda`), else '' (`Intel Core Ultra 9 275HX`). */
export function keyOf(text: string): string {
  const words = tokensOf(text);
  for (let i = words.length - 1; i >= 0; i--) {
    const w = words[i] ?? '';
    if (/^[A-Za-z]+$/.test(w) && !(w in UNITS) && w !== 'limit') {
      return w;
    }
  }
  const first = words[0] ?? '';
  return words.length > 1 && /^[a-z][a-z0-9-]*$/.test(first) ? first : '';
}

/** One value segment (`57.2 GiB free`, `54 degC (limit 85)`): the text as shown, its first number and its unit, and the limit when the text states one (a ceiling, the script's convention). */
export function parseEntry(text: string): Entry {
  const limit = /limit (\d+(?:\.\d+)?) *(%|degC|degF|W|GiB|MiB|GB|MB|Gbps|Mbps|s|min|h|d)?/.exec(text);
  const lim: Limit = limit === null ? NO_LIMIT : { kind: 'maximum', value: Number(limit[1]), unit: limit[2] === undefined || limit[2] === '' ? 'none' : (UNITS[limit[2]] ?? 'none'), brokenState: 'A' };
  const quantity: Quantity = { ...firstNumber(text), text };
  return { key: keyOf(text), quantity, limit: lim };
}

/** The state a value segment states by its first word (`green`, `amber (older than 26 h)`, `red (result failed)`); 'N' when it starts with another word. */
export function segmentState(segment: string): State {
  const word = segment.split(/[\s(]/)[0] ?? '';
  return STATE_OF[word.toLowerCase()] ?? 'N';
}

/** The state of a value: the state its last segment states; 'N' when that segment states none (not read, or a row that states none). */
export function stateOf(value: string): State {
  const segments = splitSegments(value);
  return segmentState(segments[segments.length - 1] ?? '');
}

/** A fact record from the parts of its row; the time and the age are the reading's (every fact of a reading shares them). The last segment of the value is the fact's state when it states one (`; green`); it is not an entry (open point 7). */
export function parseFact(parts: SplitFact, taken: TimeStamp, age: Age): Fact {
  const segments = splitSegments(parts.value);
  const state = segmentState(segments[segments.length - 1] ?? '');
  const entries: Entry[] = (state === 'N' ? segments : segments.slice(0, -1)).map(parseEntry);
  return { group: parts.group, name: parts.name, description: parts.description, entries, state, taken, age };
}

const HEALTH = /^facts read (\d+) of (\d+) groups \| (\d+(?:\.\d+)?) seconds \| facts script exit (-?\d+)(?: \| change: (.*))?$/;
const CHANGE_NONE = /^since the last run(?: \((\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}[+-]\d{2}:\d{2})\))?: no change in (\d+) watched facts$/;
const CHANGE_SOME = /^since the last run(?: \((\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}[+-]\d{2}:\d{2})\))? ?: ?(\d+) changed: (.*)$/;

/** The change line as the script writes it (dx-status.ps1): no change, a list of changes (`group | name: before -> after`, joined by ` ; `), a first run, or a history not written. */
export function parseChange(text: string): Health['change'] {
  const none = CHANGE_NONE.exec(text);
  if (none !== null) {
    return { read: true, value: { since: normalizeStamp(none[1] ?? ''), watched: Number(none[2]), changed: 0, entries: [] }, reason: '' };
  }
  const some = CHANGE_SOME.exec(text);
  if (some !== null) {
    const entries: ChangeEntry[] = (some[3] ?? '').split(' ; ').map((e) => {
      const m = /^(.*?): (.*?) -> (.*)$/.exec(e);
      return { name: m === null ? e : (m[1] ?? ''), before: m === null ? '' : (m[2] ?? ''), after: m === null ? '' : (m[3] ?? '') };
    });
    return { read: true, value: { since: normalizeStamp(some[1] ?? ''), watched: 0, changed: Number(some[2]), entries }, reason: '' };
  }
  return { read: false, value: emptyChange(), reason: text };
}

/** The health row: the script's trailer, the exit code and the change line (`facts read N of M groups | S seconds | facts script exit N | change: ...`). */
export function parseHealth(row: string): Health {
  const m = HEALTH.exec(row);
  if (m === null) {
    return { groupsRead: 0, groupsTotal: 0, seconds: 0, exitCode: 0, change: { read: false, value: emptyChange(), reason: 'no health row' } };
  }
  const change = m[5] === undefined ? { read: false, value: emptyChange(), reason: 'no change line in the health row' } : parseChange(m[5]);
  return { groupsRead: Number(m[1]), groupsTotal: Number(m[2]), seconds: Number(m[3]), exitCode: Number(m[4]), change };
}

/** One row of the block with its kind and, for a fact row, its record. */
export function parseLine(row: string, taken: TimeStamp, age: Age): Line {
  if (row.startsWith('facts read ')) {
    return { kind: 'health', text: row, fact: { read: false, value: emptyFact(), reason: 'health row (not a fact)' } };
  }
  if (row.startsWith('change | ')) {
    return { kind: 'change', text: row, fact: { read: false, value: emptyFact(), reason: 'change row (not a fact)' } };
  }
  const parts = splitFact(row);
  if (parts !== null && parts.name.length > 0 && parts.value.length > 0) {
    return { kind: 'fact', text: row, fact: { read: true, value: parseFact(parts, taken, age), reason: '' } };
  }
  return { kind: 'plain', text: row, fact: { read: false, value: emptyFact(), reason: 'line without the fact form' } };
}

/** Joins the continuation rows of the block to their row (the gateway wraps a long row at `factColumns` and indents the continuation by four spaces). */
export function joinWrapped(rows: string[]): string[] {
  const joined: string[] = [];
  for (const row of rows) {
    if (row.startsWith('    ') && joined.length > 0) {
      joined[joined.length - 1] = (joined[joined.length - 1] ?? '') + ' ' + row.trim();
    } else {
      joined.push(row.trimEnd());
    }
  }
  return joined;
}

function staleAge(why: string): number {
  const m = /the reading is stale: (\d+) s old, older than (\d+) s/.exec(why);
  return m === null ? -1 : Number(m[1]);
}

function staleLimit(why: string): number {
  const m = /older than (\d+) s/.exec(why);
  return m === null ? FRAME_FORMAT.freshSeconds : Number(m[1]);
}

/** The dating of a reading: the stale flag, the time stamp of the reading and its age (the computations before its rows). */
export interface Dating {
  stale: boolean;
  taken: TimeStamp;
  age: Age;
}

/** The dating of a reading from the body of a frame and `now` (the same computations for every way of parsing the rows). */
export function datingOf(body: FrameBody, now: TimeStamp): Dating {
  const stale = isStaleBody(body);
  const bannerAge = stale ? staleAge(body.why) : -1;
  const limitSeconds = bannerAge >= 0 ? staleLimit(body.why) : FRAME_FORMAT.freshSeconds;
  const ageSeconds = secondsBetween(body.readingTaken, timeOf(now));
  const age: Age = stale
    ? { seconds: bannerAge, limitSeconds, state: 'A' }
    : { seconds: ageSeconds, limitSeconds: FRAME_FORMAT.freshSeconds, state: ageSeconds > FRAME_FORMAT.freshSeconds ? 'A' : 'G' };
  const taken = stampOf(readingDate(now, body.readingTaken), body.readingTaken);
  return { stale, taken, age };
}

/** The reading from the lines of its block (the rows joined, in the order of the frame): the health row, the facts, the count of malformed rows and the banner. */
export function readingOf(body: FrameBody, logical: string[], lines: Line[], dating: Dating): Reading {
  const health = parseHealth(logical.find((r) => r.startsWith('facts read ')) ?? '');
  const facts: Fact[] = [];
  let malformed = 0;
  for (const line of lines) {
    if (line.kind === 'fact') {
      facts.push(line.fact.value);
    } else if (line.kind === 'plain' && line.text.includes(' | ')) {
      malformed++;
    }
  }
  const banner: Banner = { state: body.state, why: body.why, taken: dating.taken, lamp: LAMP_OF[body.state] };
  return { banner, health, lines, facts, malformedLines: malformed, age: dating.age, stale: dating.stale };
}

/** The rows of the block as the parser reads them: split on new lines, without the blank rows, continuation rows joined to their row. */
export function logicalRows(body: FrameBody): string[] {
  return joinWrapped(body.block.split('\n').filter((r) => r.trim().length > 0));
}

/** A fact row (the rows `parseLine` reads as facts): the fact form with a name and a value. */
export function isFactRow(row: string): boolean {
  const parts = splitFact(row);
  return parts !== null && parts.name.length > 0 && parts.value.length > 0;
}

/**
 * The reading from the body of a frame. `now` (a time stamp) dates the reading: the frame carries the time of day only, so the date of `now` is the
 * reading's date (a reading later than `now` belongs to the day before); the age is the seconds from the reading to `now`.
 */
export function parseReading(body: FrameBody, now: TimeStamp): Reading {
  const logical = logicalRows(body);
  const dating = datingOf(body, now);
  const lines: Line[] = logical.map((row) => parseLine(row, dating.taken, dating.age));
  return readingOf(body, logical, lines, dating);
}

/** A frame as read, parsed in one call: the text of the frame (as the gateway sends it) to a Reading. */
export function parseFrameText(text: string, now: TimeStamp): Reading {
  return parseReading(parseBody(decodeFrame(text).body), now);
}
