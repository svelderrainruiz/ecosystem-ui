// A reference reading: every type of the set filled with the values of a frame of the status panel of 17 December 2026, 08:09:33+01:00 (the names of the host are replaced: runner `host-a`, disk `disk-0001`).
// This file is data only: it proves the types compose (the type-check runs on it) and shows the LabVIEW port one filled cluster per type.

import type { Age, Change, Fact, Health, Line, Quantity, Reading, Limit } from '../types/index.ts';
import type { EncodedFrame, FrameFormat } from '../types/index.ts';
import type { Links, Page } from '../types/index.ts';
import type { Block, Rect } from '../types/index.ts';

const memory: Quantity = { value: 3.8, unit: 'GiB', text: '3.8 / 61 GiB used (6 %; limit 90 %)' };
const memoryLimit: Limit = { kind: 'maximum', value: 90, unit: 'percent', brokenState: 'A' };
const noLimit: Limit = { kind: 'none', value: 0, unit: 'none', brokenState: 'G' };

const fresh: Age = { seconds: 4, limitSeconds: 30, state: 'G' };

const memoryFact: Fact = {
  group: 'workstation',
  name: 'memory',
  description: '',
  entries: [
    { key: 'used', quantity: memory, limit: memoryLimit },
    { key: 'free', quantity: { value: 57.2, unit: 'GiB', text: '57.2 GiB free' }, limit: noLimit },
  ],
  state: 'G',
  taken: '2026-12-17T08:09:33+01:00',
  age: fresh,
};

const powerFact: Fact = {
  group: 'workstation',
  name: 'power',
  description: '',
  entries: [
    { key: 'source', quantity: { value: 0, unit: 'none', text: 'AC' }, limit: noLimit },
    { key: 'battery', quantity: { value: 100, unit: 'percent', text: '100 %' }, limit: { kind: 'minimum', value: 20, unit: 'percent', brokenState: 'A' } },
  ],
  state: 'G',
  taken: '2026-12-17T08:09:33+01:00',
  age: fresh,
};

const machineMemory: Fact = {
  group: 'machine',
  name: 'memory free / total',
  description: '',
  entries: [{ key: 'value', quantity: { value: 8.8, unit: 'GB', text: '8.8 / 31.5 GB' }, limit: noLimit }],
  state: 'G',
  taken: '2026-12-17T08:09:33+01:00',
  age: fresh,
};

const loginFact: Fact = {
  group: 'machine',
  name: 'login of the machine',
  description: '',
  entries: [{ key: 'value', quantity: { value: 0, unit: 'none', text: 'present' }, limit: noLimit }],
  state: 'G',
  taken: '2026-12-17T08:09:33+01:00',
  age: fresh,
};

const noChange: Change = {
  since: '2026-12-17T08:05:48+01:00',
  watched: 5,
  changed: 0,
  entries: [],
};

const health: Health = {
  groupsRead: 36,
  groupsTotal: 36,
  seconds: 4,
  exitCode: 0,
  change: { read: true, value: noChange, reason: '' },
};

// The default of a Fact (the value of a `Read` whose `read` is false, UI-REQ-005): empty strings, no entry, state N.
const emptyFact: Fact = { group: '', name: '', description: '', entries: [], state: 'N', taken: '', age: { seconds: 0, limitSeconds: 0, state: 'N' } };
const unreadFact = { read: false, value: emptyFact, reason: 'line without the fact form (caption line)' };

const captionLine: Line = {
  kind: 'plain',
  text: 'Developer experience status of the ecosystem (DX-REQ-001, second form; order measurement of DX-REQ-008) -- 2026-12-17 08:09:30+01:00',
  fact: unreadFact,
};

const reading: Reading = {
  banner: { state: 'A', why: 'runner host-a online, container running, queue 0, last contact 23 minutes ago; amber: disk disk-0001', taken: '2026-12-17T08:09:33+01:00', lamp: 'amber' },
  health,
  lines: [
    { kind: 'fact', text: 'workstation | memory: 3.8 / 61 GiB used (6 %; limit 90 %); 57.2 GiB free; green', fact: { read: true, value: memoryFact, reason: '' } },
    { kind: 'health', text: 'facts read 36 of 36 groups | 4 seconds | facts script exit 0 | change: since the last run (2026-12-17 08:05:48+01:00): no change in 5 watched facts', fact: { read: false, value: emptyFact, reason: 'health row (not a fact)' } },
    captionLine,
  ],
  facts: [memoryFact, powerFact, machineMemory, loginFact],
  malformedLines: 1,
  age: fresh,
  stale: false,
};

const staleReading: Reading = {
  ...reading,
  age: { seconds: 90, limitSeconds: 30, state: 'A' },
  stale: true,
};

const frameFormat: FrameFormat = { bytes: 8192, lengthDigits: 4, factColumns: 210, refreshSeconds: 15, freshSeconds: 30 };

const frame: EncodedFrame = {
  request: 'GET',
  bytes: 8192,
  bodyLength: 4425,
  body: 'A\nrunner host-a online, container running, queue 0, last contact 23 minutes ago; amber: disk disk-0001\nreading taken 08:09:33+01:00\nfacts read 36 of 36 groups | 4 seconds | facts script exit 0 | change: ...',
};

const page: Page = { name: 'Ecosystem-UI-requirements', url: 'https://github.com/svelderrainruiz/ecosystem-ui/wiki/Ecosystem-UI-requirements', group: 'docs', published: false, checked: '2026-12-17T08:04:46+01:00' };
const links: Links = { pages: [page], answered: 0, total: 8 };

// Measured on the capture of 07:57:00+01:00 (physical pixels at the 150 % scaling of the laptop screen): the 38 rows from pixel row 462 to 1313; the facts caption font is 16 points.
const factsArea: Rect = { x: 60, y: 462, width: 2390, height: 852 };
const factsBlock: Block = { kind: 'group', group: 'workstation', rect: factsArea, font: { points: 16, colour: 'off', bold: false }, rows: 38 };

export { reading, staleReading, frameFormat, frame, links, factsBlock };
