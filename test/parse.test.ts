// The regression cases of the frame grammar, ported from the gateway's tests (tools/ecosystem-dx-gui/tests/Program.cs, cases a to f),
// plus the parser's own cases: the value segments, the health row with changes, a wrapped row, a frame of the panel's form built by `frameText` and the state segment (not an entry).
// `npm test` runs every case with one command (node --test "test/*.test.ts"); the exit code is 0 when every case passes.

import assert from 'node:assert/strict';
import test from 'node:test';
import { decodeFrame, frameText } from '../src/format.ts';
import { joinWrapped, parseBody, parseFact, parseEntry, parseFrameText, parseHealth, parseReading, splitFact, stateOf } from '../src/parse.ts';
import { readingDate, secondsBetween } from '../src/time.ts';

const NOW = '2026-12-17T08:05:05+01:00';
const TAKEN = 'reading taken 08:05:00+01:00';

function reading(body: string, now: string = NOW): ReturnType<typeof parseReading> {
  return parseReading(parseBody(body), now);
}

test('a: a name without description keeps its last character', () => {
  const fact = splitFact('workstation | memory: 3.3 / 61 GiB used (5 %; limit 90 %); green');
  assert.ok(fact);
  assert.equal(fact.group, 'workstation');
  assert.equal(fact.name, 'memory');
  assert.equal(fact.description, '');
  assert.ok(fact.value.startsWith('3.3 / 61 GiB'));
  const r = reading('A \nwhy\n' + TAKEN + '\nworkstation | memory: 3.3 / 61 GiB used (5 %; limit 90 %); green\n');
  const memory = r.facts[0];
  assert.ok(memory);
  assert.equal(memory.state, 'G');
  assert.equal(memory.entries.length, 1);
  assert.equal(memory.entries[0]?.limit.value, 90);
});

test('b: a runner fact that is not read gives R without an exception', () => {
  const r = reading('R\nrunner not read is not read\n' + TAKEN + '\nrunner | what a developer can do now: not read\n');
  assert.equal(r.banner.state, 'R');
  assert.equal(r.banner.why, 'runner not read is not read');
  assert.equal(r.facts.length, 1);
  assert.equal(r.facts[0]?.name, 'what a developer can do now');
  assert.equal(r.facts[0]?.state, 'N');
  assert.equal(r.facts[0]?.entries[0]?.quantity.text, 'not read');
  assert.equal(r.banner.lamp, 'red');
});

test('c: a line without fact form is kept and counted', () => {
  const r = reading('A \nwhy\n' + TAKEN + '\nrecords | : no name in this line\na plain line without separator\nfacts read 1 of 1 groups | 1 seconds\n');
  assert.equal(r.malformedLines, 1);
  assert.equal(r.lines.length, 3);
  assert.equal(r.lines[0]?.kind, 'plain');
  assert.equal(r.lines[0]?.text, 'records | : no name in this line');
  assert.equal(r.lines[0]?.fact.read, false);
  assert.equal(r.lines[1]?.kind, 'plain');
  assert.equal(r.lines[1]?.text, 'a plain line without separator');
  assert.equal(r.lines[2]?.kind, 'health');
  assert.equal(r.facts.length, 0);
});

test('d: the frame has the length line, the body and the padding', () => {
  const body = 'A \nwhy\n' + TAKEN + '\nfacts read 1 of 1 groups | 1 seconds\n';
  const frame = frameText(body);
  assert.equal(frame.length, 8192);
  assert.equal(frame[4], '\n');
  assert.equal(frame.slice(0, 4), String(body.length).padStart(4, '0'));
  const decoded = decodeFrame(frame);
  assert.equal(decoded.bodyLength, body.length);
  assert.equal(decoded.body, body);
  assert.equal(frame.slice(5 + body.length).trim(), '');
  assert.equal(reading(decoded.body).banner.state, 'A');
});

test('e: a stale reading keeps its rows', () => {
  const r = reading('R\nthe reading is stale: 90 s old, older than 30 s; the rows below belong to that reading\nreading taken 08:03:30+01:00\nfacts read 36 of 36 groups | 4 seconds | facts script exit 0\nworkstation | host: up\n');
  assert.equal(r.stale, true);
  assert.equal(r.banner.state, 'R');
  assert.ok(r.banner.why.startsWith('the reading is stale: 90 s old, older than 30 s'));
  assert.equal(r.banner.taken, '2026-12-17T08:03:30+01:00');
  assert.equal(r.lines.length, 2);
  assert.equal(r.lines[0]?.kind, 'health');
  assert.equal(r.health.groupsRead, 36);
  assert.equal(r.lines[1]?.kind, 'fact');
  assert.equal(r.lines[1]?.fact.value.name, 'host');
  assert.equal(r.lines[1]?.fact.value.entries[0]?.quantity.text, 'up');
  assert.deepEqual(r.age, { seconds: 90, limitSeconds: 30, state: 'A' });
  assert.equal(r.facts[0]?.age.seconds, 90);
});

test('f: the health row carries the exit code and the change line once', () => {
  const health = parseHealth('facts read 36 of 36 groups | 4 seconds | facts script exit 0 | change: since the last run (2026-12-17 08:14:30+01:00): no change in 5 watched facts');
  assert.deepEqual(health, {
    groupsRead: 36,
    groupsTotal: 36,
    seconds: 4,
    exitCode: 0,
    change: { read: true, value: { since: '2026-12-17T08:14:30+01:00', watched: 5, changed: 0, entries: [] }, reason: '' },
  });
  const oldForm = parseHealth('facts read 36 of 36 groups | 4 seconds | facts script exit 0 | change: since the last run: no change in 5 watched facts');
  assert.equal(oldForm.change.read, true);
  assert.equal(oldForm.change.value.since, '');
  assert.equal(oldForm.change.value.watched, 5);
  const changed = parseHealth('facts read 36 of 36 groups | 4.5 seconds | facts script exit 1 | change: since the last run (2026-12-17 08:14:30+01:00): 2 changed: workstation | memory: 3.2 / 61 GiB -> 3.3 / 61 GiB ; workstation | cpu: 52 -> 53');
  assert.equal(changed.seconds, 4.5);
  assert.equal(changed.exitCode, 1);
  assert.equal(changed.change.read, true);
  assert.equal(changed.change.value.changed, 2);
  assert.deepEqual(changed.change.value.entries, [
    { name: 'workstation | memory', before: '3.2 / 61 GiB', after: '3.3 / 61 GiB' },
    { name: 'workstation | cpu', before: '52', after: '53' },
  ]);
  const firstRun = parseHealth('facts read 36 of 36 groups | 4 seconds | facts script exit 0 | change: since the last run: first run (no history at C:\\Users\\x\\history.jsonl)');
  assert.equal(firstRun.change.read, false);
  assert.equal(firstRun.change.reason, 'since the last run: first run (no history at C:\\Users\\x\\history.jsonl)');
  const notWritten = parseHealth('facts read 36 of 36 groups | 4 seconds | facts script exit 0 | change: history not written: file locked');
  assert.equal(notWritten.change.read, false);
  assert.equal(notWritten.change.reason, 'history not written: file locked');
  const noChange = parseHealth('facts read 36 of 36 groups | 4 seconds | facts script exit 0');
  assert.equal(noChange.exitCode, 0);
  assert.equal(noChange.change.read, false);
  assert.equal(noChange.change.reason, 'no change line in the health row');
  const none = parseHealth('workstation | host: up');
  assert.deepEqual(none, { groupsRead: 0, groupsTotal: 0, seconds: 0, exitCode: 0, change: { read: false, value: { since: '', watched: 0, changed: 0, entries: [] }, reason: 'no health row' } });
});

test('g: a value is split on semicolons outside parentheses, with its key, number, unit, limit and state', () => {
  assert.deepEqual(parseEntry('3.8 / 61 GiB used (6 %; limit 90 %)'), { key: 'used', quantity: { value: 3.8, unit: 'none', text: '3.8 / 61 GiB used (6 %; limit 90 %)' }, limit: { kind: 'maximum', value: 90, unit: 'percent', brokenState: 'A' } });
  assert.deepEqual(parseEntry('57.2 GiB free'), { key: 'free', quantity: { value: 57.2, unit: 'GiB', text: '57.2 GiB free' }, limit: { kind: 'none', value: 0, unit: 'none', brokenState: 'G' } });
  assert.deepEqual(parseEntry('53 degC (limit 85)'), { key: '', quantity: { value: 53, unit: 'degC', text: '53 degC (limit 85)' }, limit: { kind: 'maximum', value: 85, unit: 'none', brokenState: 'A' } });
  assert.deepEqual(parseEntry('0 % use'), { key: 'use', quantity: { value: 0, unit: 'percent', text: '0 % use' }, limit: { kind: 'none', value: 0, unit: 'none', brokenState: 'G' } });
  assert.deepEqual(parseEntry('24 threads').quantity, { value: 24, unit: 'none', text: '24 threads' });
  assert.deepEqual(parseEntry('load 0.14 0.34 0.41'), { key: 'load', quantity: { value: 0.14, unit: 'none', text: 'load 0.14 0.34 0.41' }, limit: { kind: 'none', value: 0, unit: 'none', brokenState: 'G' } });
  assert.equal(parseEntry('Intel Core Ultra 9 275HX').key, 'Ultra');
  assert.equal(parseEntry('SMART PASSED').quantity.value, 0);
  assert.equal(parseEntry('read 698 MB/s').quantity.unit, 'MB/s');
  assert.deepEqual(parseEntry('Data1 81 % used, 89 GiB free').quantity, { value: 81, unit: 'percent', text: 'Data1 81 % used, 89 GiB free' });
  assert.deepEqual(parseEntry('up since 2026-12-17 06:59:26+01:00 (1 h)').quantity, { value: 1, unit: 'h', text: 'up since 2026-12-17 06:59:26+01:00 (1 h)' });
  assert.deepEqual(parseEntry('External 476.9G').quantity, { value: 476.9, unit: 'none', text: 'External 476.9G' });
  assert.equal(parseEntry('Samsung MZVLC512HFJD 476.9G').quantity.value, 476.9);
  assert.equal(parseEntry('device nvme1n1').quantity.value, 0);
  assert.equal(stateOf('3.8 / 61 GiB used (6 %; limit 90 %); 57.2 GiB free; green'), 'G');
  assert.equal(stateOf('Samsung MZVLC512HFJD 476.9G; amber (above 80 % used)'), 'A');
  assert.equal(stateOf('x; red (result failed)'), 'R');
  assert.equal(stateOf('not read'), 'N');
  assert.equal(stateOf('up'), 'N');
});

test('h: a wrapped row is one fact (the continuation joins its row)', () => {
  const row = 'workstation | note: ' + Array.from({ length: 30 }, (_, i) => 'word' + i).join(' ') + '; green';
  const cut = row.lastIndexOf(' ', 209);
  assert.ok(cut > 100);
  const rows = [row.slice(0, cut).trimEnd(), '    ' + row.slice(cut).trimStart()];
  assert.equal(joinWrapped(rows).length, 1);
  assert.equal(joinWrapped(rows)[0], rows[0] + ' ' + row.slice(cut).trimStart());
  const r = reading('A \nwhy\n' + TAKEN + '\n' + rows.join('\n') + '\n');
  assert.equal(r.lines.length, 1);
  assert.equal(r.facts[0]?.entries.length, 1);
  assert.equal(r.facts[0]?.entries[0]?.quantity.text, row.slice('workstation | note: '.length, row.length - '; green'.length));
  assert.equal(r.facts[0]?.state, 'G');
});

test('i: a frame of the panel\'s form, built by frameText, parses into its facts', () => {
  const body = [
    'A ',
    'runner host-a online, container running, queue 0, last contact 23 minutes ago; amber: disk disk-0001',
    'reading taken 08:05:00+01:00',
    'facts read 6 of 6 groups | 5 seconds | facts script exit 0 | change: since the last run (2026-12-17 08:04:30+01:00): no change in 5 watched facts',
    'workstation | host: host-a',
    'workstation | memory: 3.8 / 61 GiB used (6 %; limit 90 %); 57.2 GiB free; green',
    'workstation | disk disk-0001: used 476.9G; free 81 % (limit 85 %); amber',
    'workstation | cpu temperature: 72 degC (limit 85 degC); green',
    'machine | memory free / total: 8.8 / 31.5 GB; green',
    'models | local models: 2; green',
    'workstation | limit (what no record tells): none; green',
    'Developer experience status of the ecosystem -- 2026-12-17 08:04:55+01:00',
  ].join('\n') + '\n';
  const frame = frameText(body);
  assert.equal(frame.length, 8192);
  assert.equal(decodeFrame(frame).body, body);
  const r = parseFrameText(frame, '2026-12-17T08:05:05+01:00');
  assert.equal(r.banner.state, 'A');
  assert.equal(r.banner.lamp, 'amber');
  assert.equal(r.banner.taken, '2026-12-17T08:05:00+01:00');
  assert.ok(r.banner.why.startsWith('runner host-a online'));
  assert.equal(r.lines.length, 9);
  assert.equal(r.facts.length, 7);
  assert.equal(r.malformedLines, 0);
  assert.equal(r.lines[0]?.kind, 'health');
  assert.equal(r.lines[1]?.kind, 'fact');
  assert.equal(r.lines[1]?.fact.value.name, 'host');
  const caption = r.lines.filter((l) => l.kind === 'plain');
  assert.equal(caption.length, 1);
  assert.ok(caption[0]?.text.startsWith('Developer experience status of the ecosystem'));
  assert.deepEqual(r.health, {
    groupsRead: 6,
    groupsTotal: 6,
    seconds: 5,
    exitCode: 0,
    change: { read: true, value: { since: '2026-12-17T08:04:30+01:00', watched: 5, changed: 0, entries: [] }, reason: '' },
  });
  assert.deepEqual(r.age, { seconds: 5, limitSeconds: 30, state: 'G' });
  assert.equal(r.stale, false);
  const disk = r.facts.find((f) => f.name === 'disk disk-0001');
  assert.ok(disk);
  assert.equal(disk.state, 'A');
  assert.equal(disk.entries[0]?.key, 'used');
  assert.equal(disk.entries[0]?.quantity.value, 476.9);
  assert.equal(disk.entries[0]?.quantity.unit, 'none');
  assert.equal(disk.entries[1]?.key, 'free');
  assert.equal(disk.entries[1]?.quantity.value, 81);
  assert.equal(disk.entries[1]?.quantity.unit, 'percent');
  assert.equal(disk.entries[1]?.limit.kind, 'maximum');
  assert.equal(disk.entries[1]?.limit.value, 85);
  const memory = r.facts.find((f) => f.name === 'memory');
  assert.equal(memory?.state, 'G');
  assert.equal(memory?.entries[0]?.limit.value, 90);
  assert.equal(memory?.entries[1]?.key, 'free');
  assert.equal(memory?.entries[1]?.quantity.value, 57.2);
  const cpu = r.facts.find((f) => f.name === 'cpu temperature');
  assert.equal(cpu?.entries[0]?.quantity.unit, 'degC');
  assert.equal(cpu?.entries[0]?.limit.value, 85);
  const models = r.facts.find((f) => f.name === 'local models');
  assert.equal(models?.group, 'models');
  assert.equal(models?.entries[0]?.quantity.value, 2);
  const limit = r.facts.find((f) => f.name === 'limit');
  assert.equal(limit?.description, 'what no record tells');
  const later = parseFrameText(frame, '2026-12-17T08:05:40+01:00');
  assert.deepEqual(later.age, { seconds: 40, limitSeconds: 30, state: 'A' });
  assert.equal(later.stale, false);
  assert.equal(parseFrameText(frame, '2026-12-18T00:00:10+01:00').banner.taken, '2026-12-17T08:05:00+01:00');
});

test('k: the state segment of a value is not an entry (open point 7)', () => {
  const age = { seconds: 0, limitSeconds: 0, state: 'N' } as const;
  const memory = splitFact('workstation | memory: 3.3 / 61 GiB used (5 %; limit 90 %); 57.2 GiB free; amber (older than 26 h)');
  assert.ok(memory);
  const fact = parseFact(memory, '2026-12-17T08:05:00+01:00', { ...age });
  assert.equal(fact.state, 'A');
  assert.deepEqual(fact.entries.map((e) => e.key), ['used', 'free']);
  const cpu = splitFact('workstation | cpu: 54 degC (limit 85); green');
  assert.ok(cpu);
  const cpuFact = parseFact(cpu, '2026-12-17T08:05:00+01:00', { ...age });
  assert.equal(cpuFact.state, 'G');
  assert.equal(cpuFact.entries.length, 1);
  assert.equal(cpuFact.entries[0]?.limit.value, 85);
  const onlyState = splitFact('workstation | note: green');
  assert.ok(onlyState);
  const note = parseFact(onlyState, '2026-12-17T08:05:00+01:00', { ...age });
  assert.equal(note.state, 'G');
  assert.equal(note.entries.length, 0);
  const load = splitFact('workstation | load: 0.41; 2 running');
  assert.ok(load);
  const loadFact = parseFact(load, '2026-12-17T08:05:00+01:00', { ...age });
  assert.equal(loadFact.state, 'N');
  assert.equal(loadFact.entries.length, 2);
});

test('j: the time helpers follow the time rule', () => {
  assert.equal(secondsBetween('08:03:30+01:00', '08:05:00+01:00'), 90);
  assert.equal(secondsBetween('23:59:50+01:00', '00:00:10+01:00'), 20);
  assert.equal(secondsBetween('not a time', '08:05:00+01:00'), 0);
  assert.equal(readingDate('2026-12-18T00:00:10+01:00', '23:59:50+01:00'), '2026-12-17');
  assert.equal(readingDate('2026-12-18T00:00:10+01:00', '00:00:05+01:00'), '2026-12-18');
  assert.equal(readingDate('2026-12-18T00:00:10+01:00', ''), '2026-12-18');
});
