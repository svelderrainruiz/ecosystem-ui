// The cases of the report of the type VIs against the TypeScript types (UI-REQ-007).

import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { deflateSync } from 'node:zlib';
import ts from 'typescript';
import { adler32, checkFile, checkReport, countName, expectedRows, findName, INTEGER_FIELDS, type IntegerTable, loadTypes, main, parseReport, type Shape, shapeOf, viStreams } from '../src/types-report.ts';
import { checkRebuild, ringArrays, reorderRing, ringItems } from '../src/rebuild-check.ts';

const here = dirname(fileURLToPath(import.meta.url));
const labview = join(here, '..', 'labview');
const types = loadTypes(join(here, '..', 'types', 'index.ts'));
const report = readFileSync(join(labview, 'type-report.txt'), 'utf8').replace(/\r\n/g, '\n');
/** The block of one type of the listing: from its `type` row to its `end` row. */
function blockOf(name: string): string {
  const start = report.indexOf(`type|${name}\n`);
  assert.ok(start >= 0, `no block for ${name}`);
  const end = report.indexOf('\nend', start);
  return report.slice(start, end + '\nend'.length);
}
const quantity = blockOf('Quantity');
const header = Buffer.from('RSRC\r\n\u0000\u0003LVINLBVW', 'latin1');

/** A VI-like file in the form measured on LabVIEW 2026 files: the LabVIEW header; a first zlib block with the control's label as a
 * tagged string (`04 84 22` + the text), the field labels and the enum items as length-prefixed strings; bytes 0x21 to 0x27 of a
 * deterministic generator (none of them can be the first byte of a zlib header, whose low four bits are 8) holding a false zlib
 * header (`78 01 ff`: the header passes its check sum and does not inflate); a second zlib block with the label of the last field. */
function viFile(lastLabel: string | null): Buffer {
  const tagged = (text: string) => Buffer.concat([Buffer.from([4, 0x84, 0x22]), Buffer.from(text, 'latin1')]);
  const pascal = (text: string) => Buffer.concat([Buffer.from([Buffer.from(text, 'latin1').length]), Buffer.from(text, 'latin1')]);
  let seed = 7;
  const noise = Buffer.allocUnsafe(200);
  for (let i = 0; i < noise.length; i++) { seed = (seed * 1103515245 + 12345) % 2147483648; noise[i] = 0x21 + (seed % 7); }
  const items = ['none', 'count', 'percent', 'degC', 'degF', 'W', 'GiB', 'MiB', 'GB', 'MB', 'Gbps', 'Mbps', 'GB/s', 'MB/s', 's', 'min', 'h', 'd', 'px'];
  const first = Buffer.concat([tagged('Quantity'), tagged('value'), tagged('unit'), ...items.map(pascal)]);
  const last = lastLabel === null ? Buffer.alloc(0) : tagged(lastLabel);
  return Buffer.concat([
    header,
    deflateSync(first, { level: 6 }),
    Buffer.concat([Buffer.from([0x78, 0x01, 0xff, 0xff, 0xff]), noise]),
    deflateSync(Buffer.concat([Buffer.from([0, 0, 0]), last]), { level: 9 }),
  ]);
}

test('a: the listing of the type VIs matches their TypeScript types and the saved VI files: Quantity, the four string types, the twelve enums and the twenty-four clusters', () => {
  const { differences, summary } = checkReport(report, types, { viFolder: labview });
  assert.deepEqual(differences, []);
  for (const name of ['TimeStamp', 'TimeOfDay', 'Date', 'Offset']) {  // the four string types of types/time.ts
    assert.deepEqual(expectedRows(name, types.get(name)!).map((r) => `${r.kind}|${r.text}|${r.dataType}`), [`control|${name}|String`]);
  }
  assert.deepEqual(expectedRows('Change', types.get('Change')!).map((r) => `${r.kind}|${r.text}|${r.dataType}`), [  // the array of a cluster: the fields of the element follow their field
    'control|Change|Cluster', 'field|since|String', 'field|watched|I32', 'field|changed|I32', 'field|entries|Array of Cluster', 'field|name|String', 'field|before|String', 'field|after|String',
  ]);
  assert.ok(report.endsWith('end\n'), 'the listing ends with a newline after its last row');
  assert.equal(summary.length, 41);
  // batch 3e: the seven type VIs of 17 December 2026, each checked against its file: the seven names in their order, then the two names of the VIs rebuilt on 17 December 2026
  // (the second assertion below compares `summary.slice(-2)` with `Banner` and `Reading`);
  assert.deepEqual(summary.slice(-9, -2).map((line) => line.slice(0, line.indexOf(':'))), ['Font', 'Block', 'Repository', 'Ref', 'Record', 'Lane', 'Order']);
  assert.deepEqual(summary.slice(-2).map((line) => line.slice(0, line.indexOf(':'))), ['Banner', 'Reading']);  // the last two blocks of the listing are the two rebuilt VIs
  const files = readdirSync(labview).filter((name) => name.endsWith('.vi')).sort();
  assert.equal(files.length, 41);  // `EncodedFrame.vi` was withdrawn on 17 December 2026 (no file of it is kept: its corrected build needs a builder) and `Handoff.vi` was not built; `Banner.vi` and `Reading.vi` were rebuilt on 17 December 2026 with their rings in the literal's order
  assert.deepEqual(files.filter((name) => /^(EncodedFrame|Handoff)\.vi$/.test(name)), []);
  // The two rebuilt VIs: the rows of the colour ring (`field lamp`), in both blocks of the listing, are the literal's items in their order;
  // the ring `state` before it (`G`, `A`, `R`, `N`) is another enum, the first field of a banner:
  for (const name of ['Banner', 'Reading']) {
    const rows = blockOf(name).split('\n');
    const lamp = rows.indexOf('field|lamp|Enum');
    assert.ok(lamp > 0, `${name}: the block holds the field lamp`);
    assert.deepEqual(rows.slice(lamp + 1, lamp + 5), ['item|off', 'item|green', 'item|amber', 'item|red']);
  }
  // The blocks of batch 3e were written by the lead from the type texts (the agent that listed the other VIs had reached its weekly limit), so they equal
  // the expected listing by construction; the file check is their evidence, and a block written otherwise than the type is still refused:
  const font = blockOf('Font').replace('item|off\nitem|green', 'item|green\nitem|off');
  assert.deepEqual(checkReport(report.replace(blockOf('Font'), font), types).differences, ['Font: row 4: expected item off, the report says item green', 'Font: row 5: expected item green, the report says item off']);
  assert.equal(summary[0], 'Quantity: matches (3 fields, 19 items, file checked)');
  assert.ok(summary.every((line) => /: matches \(\d+ fields, \d+ items, file checked\)$/.test(line)), summary.join('\n'));
});

test('b: the expected listing of Quantity derives from the type: the control, three fields and the 19 items of the Unit in order', () => {
  const rows = expectedRows('Quantity', types.get('Quantity')!);
  assert.deepEqual(rows.map((r) => `${r.kind}|${r.text}|${r.dataType}`).slice(0, 6), [
    'control|Quantity|Cluster', 'field|value|DBL', 'field|unit|Enum', 'item|none|', 'item|count|', 'item|percent|',
  ]);
  assert.equal(rows.length, 23);
  assert.deepEqual(rows.slice(-2).map((r) => `${r.kind}|${r.text}|${r.dataType}`), ['item|px|', 'field|text|String']);
});

test('j: the items of an enum are in the order of its literal, even when an earlier type created one of its strings first (the compiler sorts a union by its ids)', () => {
  const items = (name: string) => expectedRows(name, types.get(name)!).filter((r) => r.kind === 'item').map((r) => r.text);
  assert.deepEqual(items('Colour'), ['off', 'green', 'amber', 'red']);
  assert.deepEqual(items('BlockKind'), ['banner', 'health', 'group', 'links', 'change']);
  assert.deepEqual(items('OrderState'), ['open', 'done', 'withdrawn']);
  assert.deepEqual(items('Request'), ['GET', 'links']);
  assert.deepEqual(items('Unit'), ['none', 'count', 'percent', 'degC', 'degF', 'W', 'GiB', 'MiB', 'GB', 'MB', 'Gbps', 'Mbps', 'GB/s', 'MB/s', 's', 'min', 'h', 'd', 'px']);
  // a ring nested in a cluster keeps the order of its literal too: the compiler offers the union of its members sorted by internal ids, and the listing of a nested
  // ring took that order (measured on 17 December 2026: the colour ring of `Font` was listed `green, amber, red, off`; the literal says `off, green, amber, red`)
  assert.deepEqual(items('Font'), ['off', 'green', 'amber', 'red']);
  assert.deepEqual(items('Block'), ['banner', 'health', 'group', 'links', 'change', 'off', 'green', 'amber', 'red']);
  assert.deepEqual(items('Order'), ['open', 'done', 'withdrawn']);
  assert.deepEqual(items('Lane'), ['idle', 'running', 'waiting', 'blocked', 'done']);
  assert.deepEqual(items('Record'), ['open', 'merged', 'closed']);
  assert.deepEqual(checkReport(report, types, { viFolder: labview }).differences, []);
});

test('k: a type the compiler gives the shape of an enum (a union of string literals) whose declaration is not a literal union is refused with its name', () => {
  // The portability rules let an enum be a union of string literals only; `Odd` is one for the compiler (two string literals) but not as text.
  const folder = mkdtempSync(join(tmpdir(), 'ecosystem-ui-types-'));
  try {
    writeFileSync(join(folder, 'literal.ts'), "export type Plain = 'x' | 'y';\n");
    assert.deepEqual(loadTypes(join(folder, 'literal.ts')).get('Plain'), { kind: 'enum', items: ['x', 'y'] });
    writeFileSync(join(folder, 'index.ts'), "const letters = ['a', 'b'] as const;\nexport type Odd = typeof letters[number];\n");
    const file = join(folder, 'index.ts');
    assert.ok(existsSync(file), 'the declaration file is written');
    assert.throws(() => loadTypes(file), { name: 'Error', message: 'Odd: an enum member other than a string literal' });
    writeFileSync(join(folder, 'index.ts'), "const letters = ['a', 'b'] as const;\nexport type Odd = typeof letters[number];\nexport type Holder = { colour: Odd; text: string };\n");
    assert.throws(() => loadTypes(file), { name: 'Error', message: 'Odd: an enum member other than a string literal' });  // a ring nested in a cluster is refused by the same rule, with the name of its type
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});

test('c: a listing that differs is named row by row: a swapped item, a wrong data type, a missing field, an unknown type', () => {
  const swapped = quantity.replace('item|count\nitem|percent', 'item|percent\nitem|count');
  assert.deepEqual(checkReport(swapped, types).differences[0], 'Quantity: row 5: expected item count, the report says item percent');
  const wrongType = quantity.replace('field|value|DBL', 'field|value|I32');
  assert.deepEqual(checkReport(wrongType, types).differences[0], 'Quantity: row 2: expected field value DBL, the report says field value I32');
  const missing = quantity.replace('field|text|String\n', '');
  assert.deepEqual(checkReport(missing, types).differences[0], 'Quantity: row 23: field text String is missing');
  assert.deepEqual(checkReport(`${report}\ntype|Nope\ncontrol|Nope|String\nend\n`, types).differences, ['Nope: not a type of the type set']);
  const folder = mkdtempSync(join(tmpdir(), 'ecosystem-ui-report-'));
  try {
    const wrong = join(folder, 'wrong.txt');
    const lines: string[] = [];
    writeFileSync(wrong, wrongType);
    assert.equal(main(['node', 'types-report', join(labview, 'type-report.txt')], (line) => lines.push(line)), 0);
    assert.equal(lines.at(-1), '41 types, 0 differences');
    lines.length = 0;
    assert.equal(main(['node', 'types-report', wrong], (line) => lines.push(line)), 1);
    assert.deepEqual(lines, ['Quantity: differs (3 fields, 19 items)', 'Quantity: row 2: expected field value DBL, the report says field value I32', '1 types, 1 differences']);
    assert.equal(main(['node', 'types-report']), 2);
    assert.equal(main(['node', 'types-report', '--vi']), 2);
    assert.equal(main(['node', 'types-report', wrong, '--vi', '--help']), 2);
    assert.equal(main(['node', 'types-report', wrong, join(labview, 'type-report.txt')]), 2);
    assert.equal(main(['node', 'types-report', wrong, '--vi', labview, '--vi', labview]), 2);
    assert.equal(main(['node', 'types-report', join(labview, 'no-such-report.txt')]), 2);
    assert.equal(main(['node', 'types-report', join(labview, 'type-report.txt'), '--vi', join(labview, 'no-such-folder')]), 2);
    assert.equal(main(['node', 'types-report', join(labview, 'type-report.txt'), '--vi', join(labview, 'type-report.txt')]), 2);
    const cwd = process.cwd();
    process.chdir(tmpdir());
    try { assert.equal(main(['node', 'types-report', join(labview, 'type-report.txt'), '--vi', labview], () => {}), 0); }
    finally { process.chdir(cwd); }
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});

test('d: the report is read by its grammar: a row outside a block, a block without end and an unknown row are refused', () => {
  assert.throws(() => parseReport('control|Quantity|Cluster\n'), /line 1: row "control\|Quantity\|Cluster" outside a type block/);
  assert.throws(() => parseReport('type|Quantity\ncontrol|Quantity|Cluster\n'), /line 3: type Quantity is not closed with end/);
  assert.throws(() => parseReport('type|Quantity\nlabel|Quantity|Cluster\nend\n'), /line 2: unknown row "label\|Quantity\|Cluster"/);
});

test('e: the integer rule of the README mapping: Age holds two I32 fields, a DBL listing of one is a difference', () => {
  assert.equal(INTEGER_FIELDS['Handoff.comment'], 'I64');
  assert.equal(INTEGER_FIELDS['Health.seconds'], undefined);
  const rows = expectedRows('Age', types.get('Age')!);
  assert.deepEqual(rows.map((r) => `${r.text} ${r.dataType}`), ['Age Cluster', 'seconds I32', 'limitSeconds I32', 'state Enum', 'G ', 'A ', 'R ', 'N ']);
  const listing = 'type|Age\ncontrol|Age|Cluster\nfield|seconds|I32\nfield|limitSeconds|I32\nfield|state|Enum\nitem|G\nitem|A\nitem|R\nitem|N\nend\n';
  assert.deepEqual(checkReport(listing, types).differences, []);
  assert.deepEqual(checkReport(listing.replace('seconds|I32', 'seconds|DBL'), types).differences, ['Age: row 2: expected field seconds I32, the report says field seconds DBL']);
  const fact = expectedRows('Fact', types.get('Fact')!).map((r) => `${r.text} ${r.dataType}`);
  const age = fact.indexOf('age Cluster');
  assert.deepEqual(fact.slice(age, age + 3), ['age Cluster', 'seconds I32', 'limitSeconds I32']);  // a cluster nested in another type keeps the integers of its own type
  const factBlock = blockOf('Fact');
  const row = factBlock.slice(0, factBlock.indexOf('field|seconds|I32')).split('\n').length - 1;  // the row of the nested seconds, counted from the line type|Fact as row 0
  assert.deepEqual(checkReport(factBlock.replace('field|seconds|I32', 'field|seconds|DBL'), types).differences, [`Fact: row ${row}: expected field seconds I32, the report says field seconds DBL`]);
  const seconds = expectedRows('Reading', types.get('Reading')!).filter((r) => r.text === 'seconds').map((r) => r.dataType);  // the same field name under types of one record: the seconds of Health are DBL; those of the age of a line's fact, of a fact and of the reading are I32
  const own = (name: string) => expectedRows(name, types.get(name)!).find((r) => r.text === 'seconds')!.dataType;  // the seconds of a type on its own: DBL for Health, I32 for Age
  assert.deepEqual(seconds, [own('Health'), own('Age'), own('Age'), own('Age')]);  // Health's own; then the age of a line's fact, of a fact and of the reading, each the seconds of Age
});

test('l: an integer field is keyed by the name of its own type and a record without a name by its path: a table given to the shape reaches a named record through an alias chain, as an interface and at any depth, and a key built from the path of a record without a declaration reaches no field', () => {
  const path = join(tmpdir(), `ecosystem-ui-shape-${process.pid}.ts`);  // never written to disk; a name no other process of the suite holds
  const text = [
    'export type Inner = { seconds: number; label: string };',
    'export interface Merged { seconds: number }',
    'export interface Merged { label: string }',
    'export type ViaAlias = Inner;',
    'export interface Face { seconds: number }',
    'export type Outer = { inner: Inner; inline: { seconds: number } };',
    'export type Deep = { via: ViaAlias; face: Face; deep: { l1: { l2: { inner: Inner; inline: { seconds: number } } } } };',
    'export type Wrap<T> = { inner: T; seconds: number };',
    'export type Wrapped = Wrap<Inner>;',
    'namespace N { export type Boxed = { seconds: number }; }',
    'export type UsesN = { boxed: N.Boxed };',
    'export type UsesWrap = { wrapped: Wrap<Inner> };',
    'export type Picked = Pick<Inner, "seconds">;',
    'export type Cond<T> = T extends { seconds: number } ? { seconds: number } : never;',
    'export type CondInst = Cond<Inner>;',
    'export class Klass { seconds = 1 }',
    'export type Synth = { picked: Picked; cond: CondInst; k: Klass; via: ViaAlias };',
    '',
  ].join('\n');
  const options: ts.CompilerOptions = { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, strict: true, noEmit: true };
  const base = ts.createCompilerHost(options);
  const isVirtual = (name: string) => resolve(name).toLowerCase() === resolve(path).toLowerCase();
  const host = ts.createCompilerHost(options);
  host.getSourceFile = (name, languageVersion) => (isVirtual(name) ? ts.createSourceFile(name, text, languageVersion) : base.getSourceFile(name, languageVersion));
  host.fileExists = (name) => isVirtual(name) || base.fileExists(name);
  host.readFile = (name) => (isVirtual(name) ? text : base.readFile(name));
  // the case reads the compiler's public API only (createProgram, getExportsOfModule, getDeclaredTypeOfSymbol, getTypeOfSymbol), at the version package.json pins (5.9.3); a version that changes one of them fails here and in the report alike
  const program = ts.createProgram([path], options, host);
  const checker = program.getTypeChecker();
  const source = program.getSourceFile(path)!;
  const exportsOf = checker.getExportsOfModule(checker.getSymbolAtLocation(source)!);
  const seconds = (name: string, integers: IntegerTable) => {
    const symbol = exportsOf.find((s) => s.getName() === name)!;
    return expectedRows(name, shapeOf(checker.getDeclaredTypeOfSymbol(symbol), checker, name, name, integers)).filter((r) => r.text === 'seconds').map((r) => r.dataType);
  };
  assert.deepEqual(seconds('Outer', INTEGER_FIELDS), ['DBL', 'DBL']);  // neither record of the program is named in the table of the type set
  assert.deepEqual(seconds('Outer', { 'Inner.seconds': 'I32' }), ['I32', 'DBL']);  // the key of one type does not reach a record of another shape
  assert.deepEqual(seconds('Outer', { 'Inner.seconds': 'I32', 'Outer.inline.seconds': 'I32' }), ['I32', 'DBL']);  // a record without a declaration gives its fields no key: a table key built from its path is not read, so the field stays DBL
  const named: IntegerTable = { 'Inner.seconds': 'I32', 'Face.seconds': 'I32' };
  assert.deepEqual(seconds('Deep', named), ['I32', 'I32', 'I32', 'DBL']);  // via an alias chain, as an interface and three records deep the name still reaches the record; the unnamed record deep in the path has no declaration, so no key of the table reaches its field
  assert.deepEqual(seconds('Deep', { ...named, 'Deep.deep.l1.l2.inline.seconds': 'I32' }), ['I32', 'I32', 'I32', 'DBL']);  // a key built from the path of that record is not read: the field stays DBL, as with the named table alone
  assert.deepEqual(seconds('Wrapped', { 'Inner.seconds': 'I32' }), ['I32', 'DBL']);  // a record behind a generic form keeps the name of its declaration: its own seconds are `Wrap.seconds`, not the path
  assert.deepEqual(seconds('Wrapped', { 'Inner.seconds': 'I32', 'Wrap.seconds': 'I32' }), ['I32', 'I32']);
  assert.deepEqual(seconds('UsesN', { 'Boxed.seconds': 'I32' }), ['I32']);  // an alias declared inside a namespace is still the declaration of its record: the key is its name, not its qualified path
  assert.deepEqual(seconds('UsesN', { 'N.Boxed.seconds': 'I32' }), ['DBL']);
  assert.deepEqual(seconds('Merged', { 'Merged.seconds': 'I32' }), ['I32']);  // an interface merged from two declarations: each gives it the same name, so the first declaration names the record
  const synth: IntegerTable = { 'Inner.seconds': 'I32', 'Picked.seconds': 'I32', 'Pick.seconds': 'I32', 'CondInst.seconds': 'I32', 'Klass.seconds': 'I32' };  // the names a reader might expect, and the library's
  assert.deepEqual(seconds('Synth', synth), ['DBL', 'DBL', 'DBL', 'I32']);  // a type the compiler builds from another form (Pick, a conditional type) and a class instance carry no declaration that names them, so no key of the table is built for their fields and they stay DBL; the alias chain beside them still reaches Inner
  const keysOf = (shape: Shape, prefix: string): string[] => shape.kind === 'record'  // the key of every number field of a shape, in order
    ? shape.fields.flatMap((f) => keysOf(f.shape, `${prefix}.${f.name}`)) : shape.kind === 'number' ? [shape.key] : [];
  const synthShape = shapeOf(checker.getDeclaredTypeOfSymbol(exportsOf.find((s) => s.getName() === 'Synth')!), checker, 'Synth');
  assert.deepEqual(keysOf(synthShape, 'Synth'), ['Synth.picked.seconds', 'Synth.cond.seconds', 'Synth.k.seconds', 'Inner.seconds']);  // a record without a declaration of the type set gives its field the path as its key in the shape, never a name (not even the library's `Pick`); the declared record behind the alias chain gives Inner.seconds
  assert.deepEqual(seconds('UsesWrap', { 'Inner.seconds': 'I32' }), ['I32', 'DBL']);  // a record behind a generic form used directly, as the type of a property: the nested record is keyed by its own name, the field of the generic form by the name of its declaration
  assert.deepEqual(seconds('UsesWrap', { 'Inner.seconds': 'I32', 'Wrap.seconds': 'I32' }), ['I32', 'I32']);
});

test('m: the table of the integer fields and the type set agree: every key names a number field of a type, and every number field takes its data type from its own key', () => {
  const numbers: { path: string; key: string; labview: string }[] = [];
  const walk = (shape: Shape, path: string) => {
    if (shape.kind === 'number') numbers.push({ path, key: shape.key, labview: shape.labview });
    if (shape.kind === 'record') for (const field of shape.fields) walk(field.shape, `${path}.${field.name}`);
    if (shape.kind === 'array') walk(shape.element, `${path}[]`);
  };
  for (const [name, shape] of types) walk(shape, name);  // every type exported from types/index.ts, listed or not
  const keys = new Set(numbers.map((n) => n.key));
  for (const key of Object.keys(INTEGER_FIELDS)) assert.ok(keys.has(key), `${key} names no number field of the type set`);  // no key is dead
  for (const n of numbers) assert.equal(n.labview, INTEGER_FIELDS[n.key] ?? 'DBL', n.path);  // a field keyed by the name of its own type, by the path of a record written inline, never by the path of a named one
  assert.deepEqual([...new Set(numbers.map((n) => n.key).filter((k) => !(k in INTEGER_FIELDS)))].sort(), ['Health.seconds', 'Limit.value', 'Quantity.value']);  // the three DBL fields are of named types: no record written inline holds a number field (one would be keyed by its path)
  assert.equal(numbers.length, 70);
});

test('f: the file check reads the compressed blocks of a VI file and names a text the file does not hold', () => {
  const folder = mkdtempSync(join(tmpdir(), 'ecosystem-ui-vi-'));
  try {
    writeFileSync(join(folder, 'Quantity.vi'), viFile('text'));
    assert.deepEqual(checkReport(quantity, types, { viFolder: folder }).differences, []);
    writeFileSync(join(folder, 'Quantity.vi'), viFile(null));
    assert.deepEqual(checkReport(quantity, types, { viFolder: folder }).differences, [`field text: not found in ${join(folder, 'Quantity.vi')} after the previous row`]);
    assert.match(checkReport(quantity, types, { viFolder: join(folder, 'none') }).differences[0] ?? '', /ENOENT/);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});

test('n: the file check refuses a label that stands twice between its neighbouring rows (the fault of the first Reading.vi of 17 December 2026)', () => {
  const tagged = (text: string) => Buffer.concat([Buffer.from([4, 0x84, 0x22]), Buffer.from(text, 'latin1')]);
  const fileOf = (labels: string[]) => Buffer.concat([header, deflateSync(Buffer.concat(labels.map(tagged)), { level: 6 })]);
  const probe = parseReport('type|Probe\ncontrol|Probe|Cluster\nfield|after|String\nfield|reason|String\nfield|lines|String\nend\n')[0]!;
  const file = join(tmpdir(), 'Probe.vi');
  writeFileSync(file, fileOf(['Probe', 'after', 'reason', 'reason', 'lines']));
  assert.deepEqual(checkFile(probe, file), [`field reason: found 2 times between field after and field lines in ${file}`]);  // the order of the rows is kept: the count names the extra label
  writeFileSync(file, fileOf(['Probe', 'after', 'reason', 'lines']));
  assert.deepEqual(checkFile(probe, file), []);
  writeFileSync(file, fileOf(['Probe', 'reason', 'after', 'reason', 'lines']));
  assert.deepEqual(checkFile(probe, file), []);  // the window is the span between the neighbouring rows: a label before it is not read
  rmSync(file);
  const reading = parseReport(readFileSync(join(here, 'fixtures', 'Reading-listing.txt'), 'utf8'))[0]!;  // the listing of the corrected Reading.vi of 17 December 2026 as the agent gave it; that VI is no longer a type VI (case o says why)
  const fixture = join(here, 'fixtures', 'Reading-extra-field.vi');  // the first Reading.vi built on 17 December 2026: its entry cluster carried a `reason` string
  assert.deepEqual(checkFile(reading, fixture), [`field reason: found 2 times between field after and field lines in ${fixture}`]);
  const twice = Buffer.from('a reason b reason!', 'latin1');  // the second `reason` starts at 11 and ends at 17; the byte at 17 is `!`
  const glued = Buffer.from('a reason b reasonX', 'latin1');  // the same positions, but a letter follows the second `reason`
  assert.equal(findName(twice, 'reason', 9, 18), 11);  // the search is bounded by its last argument: a name inside the span is found
  assert.equal(findName(twice, 'reason', 9, 17), 11);  // a name ending at the bound stands when the byte there is not a letter (`!`)
  assert.equal(findName(glued, 'reason', 9, 17), -1);  // and is the start of a longer name when it is one (`reasonX`), so it is not found
  assert.equal(findName(glued, 'reason', 9, 16), -1);  // a name that runs past the bound is outside the span
  assert.equal(findName(twice, 'reason', 9), 11);
  assert.equal(countName(twice, 'reason', 0, 18), 2);  // a count reads the span it is given: both names of the buffer
  assert.equal(countName(twice, 'reason', 9, 17), 1);  // the name ending at the bound is counted when the byte there ends it
  assert.equal(countName(glued, 'reason', 9, 17), 0);  // and not when it is the start of a longer name
  assert.equal(countName(glued, 'reason', 9, 16), 0);  // a name that runs past the bound is outside the span and is never counted
  assert.equal(findName(Buffer.from('username', 'latin1'), 'name', 0), -1);  // a name is a whole word on both sides: never the end of a longer one
  assert.equal(findName(Buffer.from('value name!', 'latin1'), 'name', 0), 6);
});

test('o: the file check reads every block from its own position and a ring in the block of its first item (the measurements on Block.vi and on the first Banner.vi of 17 December 2026)', () => {
  // Why a position per block, measured on `Block.vi` (three blocks): its first block holds every label in the order of the listing, its last block a copy of the names
  // in the order of the cluster's elements. The label `x` of one character is read in the last block only (`01 78`; the first block holds it as `24 22 78 84 24 01`,
  // a form the rule does not read), so one position for the whole file stayed in the last block after `x` and reported seven rows of the first block not found.
  const block = { type: 'Block', rows: expectedRows('Block', types.get('Block')!) };
  assert.deepEqual(checkFile(block, join(labview, 'Block.vi')), []);
  const tagged = (text: string) => Buffer.concat([Buffer.from([4, 0x84, 0x22]), Buffer.from(text, 'latin1')]);
  const pascal = (text: string) => Buffer.concat([Buffer.from([Buffer.from(text, 'latin1').length]), Buffer.from(text, 'latin1')]);
  const xy = Buffer.from([0x24, 0x22, 0x78, 0x84, 0x24, 1, 0x24, 0x22, 0x79, 0x84, 0x24, 1]);  // `x` and `y` as the first block of Block.vi holds them
  const firstOf = (colours: string[]) => Buffer.concat([  // the labels of the listing in its order; the items as length-prefixed strings
    tagged('Block'), tagged('kind'), ...['banner', 'health', 'group', 'links', 'change'].map(pascal), tagged('group'), tagged('rect'), xy,
    tagged('width'), tagged('height'), tagged('font'), tagged('points'), tagged('colour'), ...colours.map(pascal), tagged('bold'), tagged('rows'),
  ]);
  const last = Buffer.concat(['x', 'y', 'width', 'height', 'rect', 'points', 'off', 'green', 'amber', 'red', 'colour', 'bold', 'font', 'rows', 'Block'].map(pascal));
  const folder = mkdtempSync(join(tmpdir(), 'ecosystem-ui-blocks-'));
  try {
    const two = join(folder, 'Block.vi');
    writeFileSync(two, Buffer.concat([header, deflateSync(firstOf(['off', 'green', 'amber', 'red']), { level: 6 }), deflateSync(last, { level: 9 })]));
    assert.deepEqual(checkFile(block, two), []);
    const notFound = (file: string, names: string[]) => names.map((name) => `item ${name}: not found in ${file} after the previous row`);
    const ringIn = (file: string, first: string[], second: string[]) => writeFileSync(file, Buffer.concat([  // the first block holds the labels and the first items; a second block holds the given names as length-prefixed strings
      header, deflateSync(firstOf(first), { level: 6 }), deflateSync(Buffer.concat(second.map(pascal)), { level: 9 })]));
    const later = join(folder, 'later-ring.vi');
    ringIn(later, [], ['x', 'y', 'off', 'green', 'amber', 'red']);
    assert.deepEqual(checkFile(block, later), []);  // a ring stored in a later block than its label is read there, in its order
    const laterBefore = join(folder, 'later-ring-before.vi');
    ringIn(laterBefore, [], ['off', 'green', 'amber', 'red', 'x', 'y']);
    assert.deepEqual(checkFile(block, laterBefore), notFound(laterBefore, ['off', 'green', 'amber', 'red']));  // the ring stands in that block before rows found there before it: that block is searched from the position of those rows, so the ring is not read there
    const laterWrong = join(folder, 'later-wrong-order.vi');
    ringIn(laterWrong, [], ['x', 'y', 'green', 'amber', 'red', 'off']);
    assert.deepEqual(checkFile(block, laterWrong), notFound(laterWrong, ['green', 'amber', 'red']));  // ... and in another order than its literal it is refused there
    const earlierAfterLater = join(folder, 'earlier-ring-after-later-ring.vi');
    const withoutKind = (colours: string[]) => Buffer.concat([  // the labels of the listing in its order and the colour ring after its label; the items of `kind` and the names `x`, `y` in no block
      tagged('Block'), tagged('kind'), tagged('group'), tagged('rect'), xy, tagged('width'), tagged('height'), tagged('font'), tagged('points'), tagged('colour'),
      ...colours.map(pascal), tagged('bold'), tagged('rows')]);
    writeFileSync(earlierAfterLater, Buffer.concat([header, deflateSync(withoutKind(['off', 'green', 'amber', 'red']), { level: 6 }),
      deflateSync(Buffer.concat(['banner', 'health', 'group', 'links', 'change', 'x', 'y'].map(pascal)), { level: 9 })]));
    assert.deepEqual(checkFile(block, earlierAfterLater), []);  // the ring of `kind` is read in the later block, then the label `colour` and its ring in the first block: every block is searched from its own position, so the ring of `colour` is found in the first block after its label although the ring of `kind` was read in the later block
    const beforeLabel = join(folder, 'ring-before-its-label.vi');
    const ringWithoutLabel = (colours: string[]) => Buffer.concat([  // the labels and the items of the listing in its order with the colour ring where its label would stand; the names `x`, `y` and the label `colour` in the later block only
      tagged('Block'), tagged('kind'), ...['banner', 'health', 'group', 'links', 'change'].map(pascal), tagged('group'), tagged('rect'), tagged('width'), tagged('height'),
      tagged('font'), tagged('points'), ...colours.map(pascal), tagged('bold'), tagged('rows')]);
    writeFileSync(beforeLabel, Buffer.concat([header, deflateSync(ringWithoutLabel(['off', 'green', 'amber', 'red']), { level: 6 }), deflateSync(Buffer.concat([pascal('x'), pascal('y'), tagged('colour')]), { level: 9 })]));
    assert.deepEqual(checkFile(block, beforeLabel), []);  // the label `colour` is read in the later block and its ring in the first block after the rows read there
    const partly = join(folder, 'ring-partly-in-both-blocks.vi');
    ringIn(partly, ['green', 'amber', 'red'], ['x', 'y', 'off', 'green', 'amber', 'red']);  // the block of the label holds three items of the ring after the label, the later block the ring in order
    assert.deepEqual(checkFile(block, partly), []);  // the block of the label holds the first item of the ring nowhere after the label: the ring is read in the later block, in order
    const split = join(folder, 'split-ring.vi');
    ringIn(split, ['off'], ['x', 'y', 'green', 'amber', 'red']);
    assert.deepEqual(checkFile(block, split), notFound(split, ['green', 'amber', 'red']));  // the ring is read in the block of its first item: an item in another block is not read in its place
    const one = join(folder, 'one-block.vi');
    writeFileSync(one, Buffer.concat([header, deflateSync(firstOf(['off', 'green', 'amber', 'red']), { level: 6 })]));
    assert.deepEqual(checkFile(block, one).map((line) => line.slice(0, line.indexOf(':'))), ['field x', 'field y']);  // without the last block the two labels of one character are not found
    const wrongItems = join(folder, 'wrong-items.vi');
    writeFileSync(wrongItems, Buffer.concat([header, deflateSync(firstOf(['green', 'amber', 'red', 'off']), { level: 6 }), deflateSync(last, { level: 9 })]));
    assert.deepEqual(checkFile(block, wrongItems).map((line) => line.slice(0, line.indexOf(':'))), ['item green', 'item amber', 'item red']);  // a ring in another order than its literal is named, although its items all stand in the file after `colour`
    // The same fault in a real file: the first `Banner.vi` holds its colour ring as `green, amber, red, off` (byte positions 3152, 3158, 3164, 3168 of its big block) while
    // the literal of `Colour` says `off, green, amber, red`. The listing of the type names the three rows out of order; the listing of the file passes.
    const banner = { type: 'Banner', rows: expectedRows('Banner', types.get('Banner')!) };
    const bannerFile = join(here, 'fixtures', 'Banner-wrong-item-order.vi');
    assert.deepEqual(checkFile(banner, bannerFile), ['green', 'amber', 'red'].map((name) => `item ${name}: not found in ${bannerFile} after the previous row`));
    const built: Record<string, string> = { off: 'green', green: 'amber', amber: 'red', red: 'off' };  // each item of the ring as the file holds it in its place
    const asBuilt = { ...banner, rows: banner.rows.map((row) => row.kind === 'item' ? { ...row, text: built[row.text] ?? row.text } : row) };
    assert.deepEqual(checkFile(asBuilt, bannerFile), []);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});

test('g: a nested type lists the fields of its clusters and the items of its enums in order', () => {
  const rows = expectedRows('Reading', types.get('Reading')!);
  const names = rows.map((r) => r.text);
  assert.deepEqual(names.slice(0, 9), ['Reading', 'banner', 'state', 'G', 'A', 'R', 'N', 'why', 'taken']);
  assert.deepEqual(names.slice(-6), ['state', 'G', 'A', 'R', 'N', 'stale']);
  assert.equal(rows.find((r) => r.text === 'seconds' && r.dataType === 'DBL')?.kind, 'field');
  assert.equal(expectedRows('Handoff', types.get('Handoff')!).find((r) => r.text === 'comment')?.dataType, 'I64');
  assert.equal(expectedRows('Links', types.get('Links')!).find((r) => r.text === 'pages')?.dataType, 'Array of Cluster');
});

test('h: a name of one byte is found only as a length-prefixed string, one of two or three bytes in that form or as a whole word on both sides, whichever stands first, a long one as itself, and a name is never the start or the end of a longer word', () => {
  const bytes = Buffer.concat([Buffer.from([5]), Buffer.from('units', 'latin1'), Buffer.from([1]), Buffer.from('s', 'latin1'), Buffer.from([3]), Buffer.from('min', 'latin1')]);
  assert.equal(findName(bytes, 's', 6), 6);
  assert.equal(findName(bytes, 's', 7), -1);
  assert.equal(findName(bytes, 'units', 0), 1);
  assert.equal(findName(bytes, 'unit', 0), -1);
  assert.equal(findName(bytes, 'min', 0), 8);
  assert.equal(findName(bytes, 'none', 0), -1);
  assert.equal(findName(Buffer.from('units', 'latin1'), 's', 0), -1);
  assert.equal(findName(Buffer.from('units', 'latin1'), 'unit', 0), -1);
  assert.equal(findName(Buffer.concat([Buffer.from([4, 0x84, 0x22]), Buffer.from('unit', 'latin1'), Buffer.from([0])]), 'unit', 0), 3);
  assert.equal(findName(Buffer.from([1, 0x73, 0x68]), 's', 0), -1);
  // the label `Age` as the first block of Age.vi holds it: without a length byte, between bytes that are not word characters
  const ageLabel = Buffer.concat([Buffer.from([0x64, 0x22]), Buffer.from('Age'), Buffer.from([0x84, 0x24, 1, 0, 0, 0])]);
  assert.equal(findName(ageLabel, 'Age', 0), 2);
  assert.equal(findName(Buffer.from('Page'), 'Age', 0), -1);
  assert.equal(findName(Buffer.from('AgeV2'), 'Age', 0), -1);
  assert.equal(findName(Buffer.from([0x22, 0x73, 0x84]), 's', 0), -1);
  assert.equal(findName(Buffer.concat([Buffer.from([9]), Buffer.from('xxAge'), Buffer.from([0])]), 'Age', 0), -1);
  // a length-prefixed copy alone is found at the position of its length byte
  assert.equal(findName(Buffer.concat([Buffer.from([3]), Buffer.from('Age'), Buffer.from([0])]), 'Age', 0), 0);
  // of the two forms the earliest is taken: a whole-word copy that stands later is not preferred over a length-prefixed item,
  // because the later copy can be another text (measured on Limit.vi: `GB` stands as a length-prefixed item and, seventeen
  // bytes later, as a whole word inside `GB/s`; taken first, it left the four items after the Unit not found)
  const gb = Buffer.concat([Buffer.from([0]), Buffer.alloc(9), Buffer.from([2]), Buffer.from('GB'), Buffer.alloc(17), Buffer.from('GB/s'), Buffer.from([0])]);
  assert.equal(findName(gb, 'GB', 0), 10);
  // a length-prefixed copy before the label does not hide the label from a search that starts after the copy
  const copyAndLabel = Buffer.concat([Buffer.from([3]), Buffer.from('Age'), Buffer.from([0]), ageLabel]);
  assert.equal(findName(copyAndLabel, 'Age', 0), 0);
  assert.equal(findName(copyAndLabel, 'Age', 4), 7);
});

test('i: the blocks of a VI file are read apart: a file without the VI header or without a block is refused, a false zlib header is not a block, a block of a small window is read, a stream with a wrong check sum is not a block', () => {
  const folder = mkdtempSync(join(tmpdir(), 'ecosystem-ui-vi-'));
  try {
    const file = (name: string, bytes: Buffer) => { writeFileSync(join(folder, name), bytes); return join(folder, name); };
    const streams = viStreams(file('Quantity.vi', viFile('text')));
    assert.equal(streams.length, 2);
    assert.equal(findName(streams[0]!, 'Quantity', 0) >= 0, true);
    assert.equal(findName(streams[0]!, 'text', 0), -1);
    assert.equal(findName(streams[1]!, 'text', 0) >= 0, true);
    assert.equal(findName(streams[1]!, 'Quantity', 0), -1);
    assert.throws(() => viStreams(file('Other.vi', Buffer.concat([Buffer.from('RSRC\r\n\u0000\u0003LVINXXXX', 'latin1'), deflateSync(Buffer.from('Quantity'))]))), /not a LabVIEW VI file/);
    assert.throws(() => viStreams(file('Empty.vi', Buffer.concat([header, Buffer.alloc(64, 0x41)]))), /no compressed block/);
    assert.throws(() => viStreams(file('Short.vi', Buffer.from('RSRC', 'latin1'))), /not a LabVIEW VI file/);
    const smallWindow = deflateSync(Buffer.from('Quantity'), { windowBits: 9 });
    assert.equal(smallWindow[0], 0x18);
    assert.equal(findName(viStreams(file('Small.vi', Buffer.concat([header, smallWindow])))[0]!, 'Quantity', 0), 0);
    const packed = deflateSync(Buffer.from('Quantity'));
    assert.equal(adler32(Buffer.from('Quantity')), packed.readUInt32BE(packed.length - 4));
    const broken = Buffer.from(packed);
    broken[broken.length - 1]! ^= 0xff;
    assert.throws(() => viStreams(file('Broken.vi', Buffer.concat([header, broken]))), /no compressed block/);
    assert.equal(viStreams(file('Half.vi', Buffer.concat([header, packed, Buffer.alloc(8, 0x41), broken]))).length, 1);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});

test('p: each rebuilt type VI (Banner, Reading) differs from the file it was rebuilt from by the order of the items of the ring `lamp` in two blocks, and by nothing else', () => {
  const lamp = ['off', 'green', 'amber', 'red'];
  const fixtures: [string, string, number[]][] = [['Banner', 'Banner-wrong-item-order.vi', [0, 2]], ['Reading', 'Reading-wrong-item-order.vi', [2, 4]]];
  for (const [name, fixture, blocks] of fixtures) {
    const original = readFileSync(join(here, 'fixtures', fixture));
    const rebuilt = readFileSync(join(labview, `${name}.vi`));
    assert.equal(rebuilt.length, original.length, `${name}: the files are of the same length`);
    // the checker's only caller is this case (no other file of the package imports it): its result is the proof of two lists, changes and rewritten
    const given = [Buffer.from(original), Buffer.from(rebuilt)];
    const proof = checkRebuild(original, rebuilt, lamp);
    assert.deepEqual(proof.rewritten, [], `${name}: no block was written again without a change`);
    const changes = proof.changes;
    assert.equal(changes.length, 2, `${name}: two blocks changed`);
    assert.deepEqual(changes.map((change) => change.block), blocks, `${name}: the front panel block and the last block changed (ranks ${blocks.join(' and ')} of the file's blocks), the blocks between them did not`);
    for (const change of changes) {
      assert.deepEqual(change.before, ['green', 'amber', 'red', 'off'], `${name}: the items in the order of the fixture`);
      assert.deepEqual(change.after, lamp, `${name}: the items in the order of the literal`);
    }
    // the file is refused when a byte outside the streams differs (the seventh byte of the header, after `RSRC\r\n`): the message names every byte that differs and their count
    const other = Buffer.from(rebuilt);
    other[6] = other[6]! ^ 0xff;
    assert.throws(() => checkRebuild(original, other, lamp), /^Error: bytes outside the changed streams differ \(1\): byte 6 is 0x[0-9a-f]{2} in the original and 0x[0-9a-f]{2} in the rebuilt file$/);
    const others = Buffer.from(rebuilt);
    others[6] = others[6]! ^ 0xff;
    others[19] = others[19]! ^ 0xff;
    assert.throws(() => checkRebuild(original, others, lamp), /^Error: bytes outside the changed streams differ \(2\): byte 6 is 0x[0-9a-f]{2} in the original and 0x[0-9a-f]{2} in the rebuilt file; byte 19 is 0x[0-9a-f]{2} in the original and 0x[0-9a-f]{2} in the rebuilt file$/);
    // the count in the message equals the number of bytes it names: the message is split at the separator and each part names one byte
    assert.throws(() => checkRebuild(original, others, lamp), (error: Error) => {
      const message = String(error.message);
      const parts = message.slice(message.indexOf(': ') + 2).split('; ');
      assert.equal(message.startsWith('bytes outside the changed streams differ (2)'), true);
      const byte = /^byte (\d+) is 0x[0-9a-f]{2} in the original and 0x[0-9a-f]{2} in the rebuilt file$/;
      const positions = parts.map((part) => byte.exec(part)?.[1]).map(Number);
      // every part names one byte; the bytes are named in the order of their position (the range is read from its start)
      assert.deepEqual(positions.every((position) => Number.isInteger(position)), true);
      assert.deepEqual(positions, positions.slice().sort((x, y) => x - y));
      assert.deepEqual(positions, [6, 19]);
      return true;
    });
    // the message is bounded: it names the first 16 bytes and gives the count (20 bytes changed, bytes 30 to 49, before the first block: the count 20, 16 names, "and 4 more")
    const many = Buffer.from(rebuilt);
    for (let i = 30; i < 50; i++) many[i] = many[i]! ^ 0xff;
    assert.throws(() => checkRebuild(original, many, lamp), /^Error: bytes outside the changed streams differ \(20\): (byte \d+ is 0x[0-9a-f]{2} in the original and 0x[0-9a-f]{2} in the rebuilt file; ){15}byte \d+ is 0x[0-9a-f]{2} in the original and 0x[0-9a-f]{2} in the rebuilt file; and 4 more$/);
    // the bytes are named in the order of their position, whatever the order in which they were changed: bytes 49, 30 and 7 changed in that order are named as 7, 30 and 49
    const backwards = Buffer.from(rebuilt);
    for (const i of [49, 30, 7]) backwards[i] = backwards[i]! ^ 0xff;
    assert.throws(() => checkRebuild(original, backwards, lamp), /^Error: bytes outside the changed streams differ \(3\): byte 7 is 0x[0-9a-f]{2} in the original and 0x[0-9a-f]{2} in the rebuilt file; byte 30 is 0x[0-9a-f]{2} in the original and 0x[0-9a-f]{2} in the rebuilt file; byte 49 is 0x[0-9a-f]{2} in the original and 0x[0-9a-f]{2} in the rebuilt file$/);
    // refused: a file of another length; items that are not those of the ring (no array of them in the changed block)
    assert.throws(() => checkRebuild(original, Buffer.concat([rebuilt, Buffer.from([0])]), lamp), /^Error: the files differ in length: \d+ and \d+ bytes$/);
    assert.throws(() => checkRebuild(original, rebuilt, ['off', 'green', 'amber', 'blue']), /^Error: block \d+: 0 arrays of the ring in the original block, one expected$/);
    // two equal files give a proof without a change (the fixture against itself)
    assert.deepEqual(checkRebuild(original, original, lamp), { changes: [], rewritten: [] });
    // the checker changed no byte of the two files it read (their copies, taken before the first call, are equal to them after the last)
    assert.deepEqual([original, rebuilt], given, 'the checker changed no byte of the two files it read');
  }
  // a block written again without a change: the second block of the Banner fixture deflated again to the same length by other parameters
  // (zlib level 1, strategy Huffman only, one partial flush after the first byte: 229 of its 236 bytes differ, its 256 inflated bytes are equal)
  const bannerFixture = readFileSync(join(here, 'fixtures', 'Banner-wrong-item-order.vi'));
  const rewrittenBlock = readFileSync(join(here, 'fixtures', 'Banner-rewritten-block.vi'));
  // the entry names the block, the count of its inflated bytes (256, equal in both files) and their SHA-256, read from the fixture itself
  const secondBlock = viStreams(join(here, 'fixtures', 'Banner-wrong-item-order.vi'))[1]!;
  assert.equal(secondBlock.length, 256);
  assert.deepEqual(checkRebuild(bannerFixture, rewrittenBlock, ['off', 'green', 'amber', 'red']), { changes: [], rewritten: [{ block: 1, bytes: 256, sha256: createHash('sha256').update(secondBlock).digest('hex') }] });
  // a byte outside the streams that differs is still refused when a block was written again: only that block's stream is skipped
  const stray = Buffer.from(rewrittenBlock);
  stray[7] = stray[7]! ^ 0xff;
  assert.throws(() => checkRebuild(bannerFixture, stray, ['off', 'green', 'amber', 'red']), /^Error: bytes outside the changed streams differ \(1\): byte 7 is 0x[0-9a-f]{2} in the original and 0x[0-9a-f]{2} in the rebuilt file$/);
  // the arrays of the ring in the front panel block of the Banner fixture: one, at the first length byte of the four items
  const banner = viStreams(join(here, 'fixtures', 'Banner-wrong-item-order.vi'));
  const positions = ringArrays(banner[0]!, lamp);
  assert.equal(positions.length, 1);
  assert.deepEqual(ringItems(banner[0]!, positions[0]!, 4), ['green', 'amber', 'red', 'off']);
  const reordered = reorderRing(banner[0]!, positions[0]!, lamp);
  assert.equal(reordered.length, banner[0]!.length);
  assert.deepEqual(ringItems(reordered, positions[0]!, 4), lamp);
  // an item that is not ASCII is refused (the items are compared as ASCII bytes)
  assert.throws(() => ringArrays(banner[0]!, ['off', 'green', 'amber', 'r\u00f6d']), /^Error: item "r\u00f6d" is not ASCII/);
  // an item longer than 255 bytes is refused: the length of an item is written in one byte
  assert.throws(() => ringArrays(banner[0]!, ['off', 'green', 'amber', 'x'.repeat(256)]), /^Error: item "x{32}\.\.\." is longer than 255 bytes \(256\)/);
});
