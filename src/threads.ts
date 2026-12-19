// One fact per CPU thread (UI-REQ-009): the facts of a reading parsed on the CPU threads of the host.
// The count of CPU threads is the number of logical CPUs the host offers the process (os.availableParallelism) unless the caller names a smaller count;
// each CPU thread holds at most one fact at a time (it takes one fact row, parses it, returns the record, then takes the next); no thread is started
// beyond the count of fact rows. The reading equals the single-threaded parse fact for fact and in the same order (the tests compare them on every frame they build).

import { availableParallelism } from 'node:os';
import { Worker } from 'node:worker_threads';
import type { FrameBody, Line, Reading, TimeStamp } from '../types/index.ts';
import { decodeFrame } from './format.ts';
import { datingOf, isFactRow, logicalRows, parseBody, parseLine, readingOf } from './parse.ts';
import type { Dating } from './parse.ts';

/** The observers of the hand-outs and the returns of the CPU threads (the tests read them; the parse does not depend on them). */
export interface ThreadHooks {
  /** A CPU thread (by its index, from 0) receives the fact row at `row` (an index in the joined rows of the block). */
  onHandOut?(thread: number, row: number): void;
  /** A CPU thread (by its index) returned the record of the fact row at `row`. */
  onReturn?(thread: number, row: number): void;
}

/** The options of the threaded parse. */
export interface ThreadOptions {
  /** The count of CPU threads; undefined: the number of logical CPUs the host offers the process. */
  threads?: number;
  hooks?: ThreadHooks;
}

/** The message of the main thread to a worker: the job (an index in the list of fact rows) and the fact row. */
interface Job {
  job: number;
  row: string;
}

/** The answer of a worker: the job and the parsed row. */
interface Answer {
  job: number;
  line: Line;
}

/**
 * The count of CPU threads used for a reading: the named count when it is given, else the CPUs the host offers; never more than the CPUs offered
 * and never more than the fact rows (no thread beyond the count of facts); at least 1 when there is a fact. A named count that is not a positive
 * integer is refused (RangeError).
 */
export function threadCount(factRows: number, options: ThreadOptions = {}, available: number = availableParallelism()): number {
  const named = options.threads;
  if (!Number.isInteger(available) || available < 1) {
    throw new RangeError(`the host offers no logical CPU (availableParallelism is ${String(available)})`);
  }
  if (named !== undefined && (!Number.isInteger(named) || named < 1)) {
    throw new RangeError(`the count of CPU threads must be a positive integer, not ${String(named)}`);
  }
  const offered = named === undefined ? available : Math.min(named, available);
  return Math.max(1, Math.min(offered, factRows));
}

/** A fact row as the main thread sees it: its index in the joined rows of the block. */
interface FactJob {
  row: number;
}

/**
 * The reading from the body of a frame, its fact rows parsed on CPU threads (UI-REQ-009). The other rows (health, change, plain) are read in the
 * calling thread; each fact row is handed to one worker at a time and the record comes back to its place, so the lines stand in the row order of
 * the frame, whatever the count of threads. A worker that fails rejects the promise; every worker is ended in either case (a worker keeps nothing
 * between two facts and holds no handle on another worker, so an ended worker leaves nothing behind but the fact row it held).
 */
export async function parseReadingThreaded(body: FrameBody, now: TimeStamp, options: ThreadOptions = {}): Promise<Reading> {
  const logical = logicalRows(body);
  const dating = datingOf(body, now);
  const factJobs: FactJob[] = [];
  for (let row = 0; row < logical.length; row += 1) {
    if (isFactRow(logical[row] ?? '')) {
      factJobs.push({ row });
    }
  }
  const factAt = new Set(factJobs.map((job) => job.row));
  const lines: Line[] = new Array<Line>(logical.length);
  for (let row = 0; row < logical.length; row += 1) {
    if (!factAt.has(row)) {
      lines[row] = parseLine(logical[row] ?? '', dating.taken, dating.age);
    }
  }
  if (factJobs.length > 0) {
    const parsed = await parseOnThreads(logical, factJobs, dating, options);
    for (let job = 0; job < factJobs.length; job += 1) {
      const row = factJobs[job]?.row ?? 0;
      const line = parsed[job];
      if (line === undefined) {
        throw new Error(`the fact row ${row} came back from no CPU thread`);
      }
      lines[row] = line;
    }
  }
  return readingOf(body, logical, lines, dating);
}

/** The fact rows parsed by the workers, in the order of the jobs (one record per job). */
async function parseOnThreads(logical: string[], factJobs: FactJob[], dating: Dating, options: ThreadOptions): Promise<Line[]> {
  const count = threadCount(factJobs.length, options);
  const results: Line[] = new Array<Line>(factJobs.length);
  const workers: Worker[] = [];
  try {
    await new Promise<void>((resolve, reject) => {
      let next = 0;
      let returned = 0;
      let settled = false;
      const handOut = (worker: Worker, thread: number): void => {
        if (next >= factJobs.length) {
          return;
        }
        const job = next;
        next += 1;
        const row = factJobs[job]?.row ?? 0;
        options.hooks?.onHandOut?.(thread, row);
        worker.postMessage({ job, row: logical[row] ?? '' } satisfies Job);
      };
      const workerUrl = new URL('./fact-worker.ts', import.meta.url);
      for (let thread = 0; thread < count; thread += 1) {
        const worker = new Worker(workerUrl, { workerData: { taken: dating.taken, age: dating.age } });
        workers.push(worker);
        worker.on('online', () => handOut(worker, thread));
        worker.on('message', (answer: Answer) => {
          results[answer.job] = answer.line;
          const row = factJobs[answer.job]?.row ?? 0;
          options.hooks?.onReturn?.(thread, row);
          returned += 1;
          if (returned === factJobs.length) {
            settled = true;
            resolve();
            return;
          }
          handOut(worker, thread);
        });
        worker.on('error', (error) => {
          if (!settled) {
            settled = true;
            reject(error);
          }
        });
      }
    });
  } finally {
    // every worker is ended, also when one of them failed (an ended worker cannot keep the process alive)
    await Promise.all(workers.map((worker) => worker.terminate()));
  }
  return results;
}

/** A frame as read, parsed on the CPU threads of the host: the text of the frame (as the gateway sends it) to a Reading. */
export async function parseFrameTextThreaded(text: string, now: TimeStamp, options: ThreadOptions = {}): Promise<Reading> {
  return parseReadingThreaded(parseBody(decodeFrame(text).body), now, options);
}
