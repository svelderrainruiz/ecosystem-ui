// The worker of one CPU thread (UI-REQ-009): it holds one fact row at a time.
// The main thread hands it a row; the worker parses it with the dating of the reading and returns the record; it receives its next row only after that return.

import { parentPort, workerData } from 'node:worker_threads';
import type { Age, Line, TimeStamp } from '../types/index.ts';
import { parseLine } from './parse.ts';

const port = parentPort;
const dating = workerData as { taken: TimeStamp; age: Age };

if (port !== null) {
  port.on('message', (message: { job: number; row: string }) => {
    const line: Line = parseLine(message.row, dating.taken, dating.age);
    port.postMessage({ job: message.job, line });
  });
}
