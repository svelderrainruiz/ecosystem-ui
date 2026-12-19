// The cases of one fact per CPU thread (UI-REQ-009): the threaded parse equals the single-threaded parse on every frame built here for 1, 2 and the
// default count of threads; the default count is the logical CPUs the host offers; a count that is not a positive integer is refused; no CPU thread
// holds two facts at one time; no thread is started beyond the count of fact rows; the page command reads its `--threads` option
// and refuses a wrong argument. `npm test` runs every case with the other cases of the package.

import assert from 'node:assert/strict';
import test from 'node:test';
import { availableParallelism } from 'node:os';
import { frameText } from '../src/format.ts';
import { parseBody, parseFrameText, parseReading } from '../src/parse.ts';
import { pageArguments } from '../src/page-cli.ts';
import { parseFrameTextThreaded, parseReadingThreaded, threadCount } from '../src/threads.ts';
import type { ThreadHooks } from '../src/threads.ts';

const NOW = '2026-12-17T08:05:05+01:00';
const TAKEN = 'reading taken 08:05:00+01:00';

/** A body of the panel's form: the state and why lines, the reading-taken line, `facts` fact rows in groups of ten, a plain row, a row without fact form and the health row. */
function bodyOf(facts: number): string {
  const rows: string[] = ['A \nwhy', TAKEN];
  for (let i = 0; i < facts; i += 1) {
    rows.push(`group${i % 10} | fact ${i}: ${i} / 61 GiB used (${i % 100} %; limit 90 %); ${i % 3 === 0 ? 'green' : 'amber'}`);
  }
  if (facts > 0) {
    rows.push('a plain line without separator', 'records | : no name in this line');
  }
  rows.push(`facts read ${facts} of ${facts} groups | ${facts} seconds`);
  return rows.join('\n') + '\n';
}

const SMALL = 'A \nwhy\n' + TAKEN + '\nworkstation | memory: 3.3 / 61 GiB used (5 %; limit 90 %); green\nrunner | what a developer can do now: not read\nrecords | : no name in this line\na plain line without separator\nfacts read 2 of 2 groups | 1 seconds\n';
const STALE = 'R\nthe reading is stale: 90 s old, older than 30 s; the rows below belong to that reading\n' + TAKEN + '\nworkstation | host: up\nworkstation | memory: 3.3 / 61 GiB used (5 %; limit 90 %); green\nfacts read 2 of 2 groups | 1 seconds\n';
const NO_FACTS = 'A \nwhy\n' + TAKEN + '\nfacts read 0 of 0 groups | 0 seconds\n';

function wrappedRow(): string {
  const row = 'workstation | note: ' + Array.from({ length: 30 }, (_, i) => 'word' + i).join(' ') + '; green';
  const cut = row.lastIndexOf(' ', 209);
  return row.slice(0, cut).trimEnd() + '\n    ' + row.slice(cut).trimStart() + '\n';
}

const FRAMES: [string, string][] = [
  ['the reading of three rows and a plain row', SMALL],
  ['a stale reading', STALE],
  ['a reading of one wrapped row', 'A \nwhy\n' + TAKEN + '\n' + wrappedRow() + 'facts read 1 of 1 groups | 1 seconds\n'],
  ['a frame built by frameText', bodyOf(40)],
  ['a reading of 320 facts', bodyOf(320)],
];

for (const [name, body] of FRAMES) {
  test(`a: the threaded reading equals the single-threaded reading (${name})`, async () => {
    const expected = parseReading(parseBody(body), NOW);
    assert.equal(expected.facts.length > 0, true);
    for (const threads of [1, 2, undefined]) {
      const actual = await parseReadingThreaded(parseBody(body), NOW, threads === undefined ? {} : { threads });
      assert.deepStrictEqual(actual, expected);
    }
    const text = frameText(body);
    assert.deepStrictEqual(await parseFrameTextThreaded(text, NOW, { threads: 3 }), parseFrameText(text, NOW));
  });
}

test('b: the default count of threads is the logical CPUs the host offers; a named count is cut to the CPUs offered and to the fact rows', () => {
  const available = availableParallelism();
  assert.ok(available >= 1);
  assert.equal(threadCount(1000, {}, available), available);
  assert.equal(threadCount(2, {}, available), Math.min(2, available));
  assert.equal(threadCount(1000, { threads: available + 5 }, available), available);
  assert.equal(threadCount(3, { threads: 8 }, 4), 3);
  for (const named of [0, -1, 1.5, Number.NaN]) {
    assert.throws(() => threadCount(5, { threads: named }), RangeError);
  }
  assert.throws(() => threadCount(5, {}, 0), RangeError);
});

/** The hand-outs and the returns per CPU thread, recorded by the hooks: the facts in hand at one time never exceed one per thread. */
function recorder(): { hooks: ThreadHooks; inHand: Map<number, number>; threads: Set<number>; maxInHand: number } {
  const inHand = new Map<number, number>();
  const threads = new Set<number>();
  const record = { hooks: {} as ThreadHooks, inHand, threads, maxInHand: 0 };
  record.hooks = {
    onHandOut: (thread: number): void => {
      threads.add(thread);
      const now = (inHand.get(thread) ?? 0) + 1;
      inHand.set(thread, now);
      record.maxInHand = Math.max(record.maxInHand, now);
    },
    onReturn: (thread: number): void => {
      const now = (inHand.get(thread) ?? 0) - 1;
      inHand.set(thread, now);
      assert.ok(now >= 0);
    },
  };
  return record;
}

test('c: no CPU thread holds two facts at one time, and no thread is started beyond the count of fact rows', async () => {
  const body = parseBody(bodyOf(25));
  for (const threads of [1, 2, 5, undefined]) {
    const record = recorder();
    const reading = await parseReadingThreaded(body, NOW, { ...(threads === undefined ? {} : { threads }), hooks: record.hooks });
    assert.equal(reading.facts.length, 25);
    assert.equal(record.maxInHand, 1);
    for (const count of record.inHand.values()) {
      assert.equal(count, 0);
    }
    const expectedThreads = threadCount(25, threads === undefined ? {} : { threads });
    assert.ok(record.threads.size >= 1);
    assert.ok(record.threads.size <= expectedThreads);
    if (threads === 1) {
      assert.equal(record.threads.size, 1);
    }
  }
});

test('d: a reading without a fact row starts no CPU thread', async () => {
  const record = recorder();
  const reading = await parseReadingThreaded(parseBody(NO_FACTS), NOW, { hooks: record.hooks });
  assert.equal(reading.facts.length, 0);
  assert.equal(record.threads.size, 0);
  assert.deepStrictEqual(reading, parseReading(parseBody(NO_FACTS), NOW));
});

test('e: the page command takes a frame file and --threads <N>, and refuses a wrong argument', () => {
  assert.deepStrictEqual(pageArguments([]), { file: undefined, threads: undefined });
  assert.deepStrictEqual(pageArguments(['frame.txt']), { file: 'frame.txt', threads: undefined });
  assert.deepStrictEqual(pageArguments(['frame.txt', '--threads', '4']), { file: 'frame.txt', threads: 4 });
  // Each refusal names what is wrong, so no wrong argument passes as another case: every refused argument list
  // is checked for its own message.
  const reason = (args: string[]): string => {
    try {
      pageArguments(args);
    } catch (error) {
      assert.ok(error instanceof RangeError, `${args.join(' ')}: not a RangeError`);
      return (error as RangeError).message;
    }
    throw new Error(`pageArguments(${args.join(' ')}) was accepted`);
  };
  const notANumber = /^--threads: a positive whole number of CPU threads is expected, not /;
  // Each pattern is anchored at both ends: the message of a refusal is the whole line.
const refused: ReadonlyArray<readonly [string[], RegExp]> = [
    [['--threads', '4'], /^page: a frame file is expected first .*--threads$/],
    [['frame.txt', '--threads'], /--threads: the number of CPU threads is missing \(page frame\.txt --threads <N>\)$/],
    [['frame.txt', '--threads', '4', 'more'], /^page: the arguments are <frame file> \[--threads <N>\], not frame\.txt --threads 4 more$/],
    [['frame.txt', '--jobs', '4'], /^page: the only option is --threads <N>, not --jobs 4$/],
    [['frame.txt', '--threads', '0'], /^--threads: a positive whole number of CPU threads is expected, not 0$/],
    [['frame.txt', '--threads', '-1'], /^--threads: a positive whole number of CPU threads is expected, not -1$/],
    [['frame.txt', '--threads', '1.5'], /^--threads: a positive whole number of CPU threads is expected, not 1\.5$/],
    [['frame.txt', '--threads', 'four'], /^--threads: a positive whole number of CPU threads is expected, not four$/],
  ];
  for (const [args, expected] of refused) {
    assert.match(reason(args), expected);
  }
  for (const value of ['04', ' 4', '4e0', '+4', '', '4.0']) {
    assert.match(reason(['frame.txt', '--threads', value]), notANumber);
  }
});
