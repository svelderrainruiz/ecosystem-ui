// The report of the type VIs against the TypeScript types (UI-REQ-007: one type VI per type, named by the type).
// A report lists, for each type VI, the control of its front panel with its label and LabVIEW data type, the fields of a
// cluster in order and the items of an enum in order. The expected listing is derived from the type files themselves
// (the TypeScript compiler reads `types/index.ts`); nothing is written a second time by hand.
// With `--vi <folder>` the script also checks each listing against the saved VI file: every label and enum item of the
// listing must be found in the file's compressed blocks, in listing order, and a row must be the only occurrence of its text between the
// rows before and after it. The VI format is not published by NI, so this is a
// presence check of the names, not a parse of the data types; the data types are LabVIEW's own reading of the file. The rules
// of the file check are `viStreams` and `findName` below; their limits are named in the README.

import { readFileSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inflateSync } from 'node:zlib';
import ts from 'typescript';

export type LabviewType = 'DBL' | 'I32' | 'I64' | 'String' | 'Boolean' | 'Enum' | 'Cluster';

export type Shape =
  | { kind: 'number'; key: string; labview: 'DBL' | 'I32' | 'I64' }
  | { kind: 'string' }
  | { kind: 'boolean' }
  | { kind: 'enum'; items: string[] }
  | { kind: 'record'; fields: { name: string; shape: Shape }[] }
  | { kind: 'array'; element: Shape };

/** The number fields that are integers, keyed by `Type.field` of the field's own type, as the LabVIEW mapping of the README marks them (a cluster nested in another type keeps its integers: the `age` of a `Fact` holds the I32 fields of `Age`); every other number is DBL. */
export const INTEGER_FIELDS: Readonly<Record<string, 'I32' | 'I64'>> = {
  'Age.seconds': 'I32',
  'Age.limitSeconds': 'I32',
  'Change.watched': 'I32',
  'Change.changed': 'I32',
  'Health.groupsRead': 'I32',
  'Health.groupsTotal': 'I32',
  'Health.exitCode': 'I32',
  'Reading.malformedLines': 'I32',
  'EncodedFrame.bytes': 'I32',
  'EncodedFrame.bodyLength': 'I32',
  'FrameFormat.bytes': 'I32',
  'FrameFormat.lengthDigits': 'I32',
  'FrameFormat.factColumns': 'I32',
  'FrameFormat.refreshSeconds': 'I32',
  'FrameFormat.freshSeconds': 'I32',
  'Rect.x': 'I32',
  'Rect.y': 'I32',
  'Rect.width': 'I32',
  'Rect.height': 'I32',
  'Font.points': 'I32',
  'Block.rows': 'I32',
  'Ref.number': 'I32',
  'Record.number': 'I32',
  'Handoff.issue': 'I32',
  'Handoff.comment': 'I64',
  'Handoff.build': 'I32',
  'Links.answered': 'I32',
  'Links.total': 'I32',
};

export type Row = { kind: 'control' | 'field' | 'item'; text: string; dataType: string };
export type TypeBlock = { type: string; rows: Row[] };

export type Options = { viFolder?: string };

const KEYWORDS = new Set(['type', 'control', 'field', 'item', 'end']);

function fail(line: number, why: string): never {
  throw new Error(`report line ${line}: ${why}`);
}

/** Parses a report: one block per type, `type|<name>` to `end`, rows `control|<label>|<data type>`, `field|<label>|<data type>`, `item|<text>`. A `#` line is a comment. */
export function parseReport(text: string): TypeBlock[] {
  const blocks: TypeBlock[] = [];
  const lines = text.split(/\r?\n/);
  let block: TypeBlock | undefined;
  lines.forEach((raw, index) => {
    const line = index + 1;
    const text = raw.trim();
    if (text === '' || text.startsWith('#')) return;
    const parts = text.split('|').map((p) => p.trim());
    const keyword = parts[0] ?? '';
    const a = parts[1] ?? '';
    const b = parts[2] ?? '';
    if (!KEYWORDS.has(keyword)) fail(line, `unknown row "${text}"`);
    if (keyword === 'type') {
      if (block) fail(line, `type ${block.type} is not closed with end`);
      if (!a || parts.length !== 2) fail(line, 'a type row is "type|<name>"');
      if (blocks.some((x) => x.type === a)) fail(line, `type ${a} is listed twice`);
      block = { type: a, rows: [] };
      blocks.push(block);
      return;
    }
    if (keyword === 'end') {
      if (!block) fail(line, 'end without a type');
      if (block.rows.length === 0) fail(line, `type ${block.type} lists no control`);
      block = undefined;
      return;
    }
    if (!block) fail(line, `row "${text}" outside a type block`);
    if (keyword === 'item') {
      if (!a || parts.length !== 2) fail(line, 'an item row is "item|<text>"');
      block.rows.push({ kind: 'item', text: a, dataType: '' });
      return;
    }
    if (!a || !b || parts.length !== 3) fail(line, `a ${keyword} row is "${keyword}|<label>|<data type>"`);
    block.rows.push({ kind: keyword as 'control' | 'field', text: a, dataType: b });
  });
  const last = lines.reduce((n, l, i) => (l.trim() !== '' ? i : n), 0) + 2;
  if (block) fail(last, `type ${block.type} is not closed with end`);
  return blocks;
}

/** Reads the type set with the TypeScript compiler: every type exported from `types/index.ts` with its shape. */
export function loadTypes(indexPath: string): Map<string, Shape> {
  const program = ts.createProgram([indexPath], { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, moduleResolution: ts.ModuleResolutionKind.Bundler, allowImportingTsExtensions: true, strict: true, noEmit: true });
  const checker = program.getTypeChecker();
  const source = program.getSourceFile(indexPath);
  if (!source) throw new Error(`cannot read ${indexPath}`);
  const moduleSymbol = checker.getSymbolAtLocation(source) ?? (source as unknown as { symbol?: ts.Symbol }).symbol;
  if (!moduleSymbol) throw new Error(`cannot read the exports of ${indexPath}`);
  const shapes = new Map<string, Shape>();
  for (const symbol of checker.getExportsOfModule(checker.getMergedSymbol(moduleSymbol))) {
    if (!(symbol.flags & ts.SymbolFlags.TypeAlias) && !(symbol.flags & ts.SymbolFlags.Interface)) continue;
    const generic = (symbol.declarations ?? []).some((d) => (ts.isTypeAliasDeclaration(d) || ts.isInterfaceDeclaration(d)) && (d.typeParameters?.length ?? 0) > 0);
    if (generic) continue; // The generic form `Read<T>` has no type VI of its own; its concrete forms (ReadFact, ReadChange) are listed types.
    shapes.set(symbol.getName(), itemsInLiteralOrder(symbol, shapeOf(checker.getDeclaredTypeOfSymbol(symbol), checker, symbol.getName())));
  }
  if (shapes.size === 0) throw new Error(`no type is exported from ${indexPath}`);
  return shapes;
}

/** The items of an enum in the order of its literal's text, whatever the order of the compiler's union (its members are ordered by their internal ids, which follow
 * the order in which each string literal was first created in the program: `Colour`, written after `StateWord`, would read green, amber, red, off).
 * `loadTypes` applies it to every listed type and `shapeOf` to an enum whose type carries an alias, so an enum nested in a cluster follows the same rule (measured
 * 17 December 2026 on the seven type VIs of batch 3e: the union of `Colour` read green, amber, red, off for the `colour` of `Font`, and that of `LaneState` read
 * `done` first for the `state` of `Lane`; their literals read off, green, amber, red and idle, running, waiting, blocked, done). */
export function itemsInLiteralOrder(symbol: ts.Symbol, shape: Shape): Shape {
  if (shape.kind !== 'enum') return shape;
  const name = symbol.getName();
  const node = (symbol.declarations ?? []).filter(ts.isTypeAliasDeclaration).map((d) => d.type)[0];
  const members = node && ts.isUnionTypeNode(node) ? node.types : node ? [node] : [];
  const items = members.map((member) => {
    if (!ts.isLiteralTypeNode(member) || !ts.isStringLiteral(member.literal)) throw new Error(`${name}: an enum member other than a string literal`);
    return member.literal.text;
  });
  if (items.length === 0) throw new Error(`${name}: no string literal in the declaration of the type`);
  return { ...shape, items };
}

/** The table of the integer number fields, by their key. */
export type IntegerTable = Readonly<Record<string, 'I32' | 'I64'>>;

/** The name of the declaration that declares a record: an interface by its name (an interface merged from two declarations has that name in each, so the first declaration gives it), a type literal by the alias that holds it (an alias of an alias resolves to the same record, so a chain ends at the first name; a record behind a generic form keeps the name of its declaration). A record nested in another type keeps its own declaration, so the `age` of a `Fact` is declared by `type Age` and its fields are keyed `Age.seconds`; The name is read from the declaration the compiler attaches to the type (`symbol.declarations[0]`); when the type carries none, or one that is neither an interface nor a type literal held by an alias, the function returns `undefined` and the integer table is not read for the record's fields, so their numbers are `DBL`: a record written inline under a property (`Outer.inline`), a class instance, a type the compiler builds from another form (a mapped type such as `Pick`, the result of a conditional type; measured 17 December 2026: the type of `Pick<Inner, 'seconds'>` carries the mapped type that the library's alias `Pick` declares, and taken as a type literal it would key its field `Pick.seconds`; case l of the tests pins both). Read from the declaration, so it does not depend on the compiler's type objects, which the compiler may create anew for a reference. */
function ownerOf(type: ts.Type): string | undefined {
  const declaration = type.symbol?.declarations?.[0];
  if (!declaration) return undefined;
  if (ts.isInterfaceDeclaration(declaration)) return declaration.name.text;
  const holder = declaration.parent;
  // a mapped type carries no declaration name of the type set: the alias that holds it (the library's Pick, or one of the type set) does not name the record
  if (ts.isMappedTypeNode(declaration)) return undefined;
  if (ts.isTypeLiteralNode(declaration) && ts.isTypeAliasDeclaration(holder)) return holder.name.text;  // a type literal held by an alias; a mapped type held by an alias (Pick, of the library) or a literal the compiler builds for a conditional type is not a declaration of the type set
  return undefined;
}

/** The shape of a TypeScript type under the rules of the type set: string, boolean, number, an enum (a union of string literals), a record or an array. `key` is the key of an integer field, `Type.field` built from the name of the declaration of the field's own type (see `ownerOf`), or absent when the field's record has no declaration (a record written inline; an array element that is such a record). No rule makes such a field an integer: it is `DBL`, and the table is not read for it, so a key of a path never reaches a field; its shape carries its path as its key, so a report can name it. `integers` is the table consulted for it, `INTEGER_FIELDS` unless a test gives its own. */
export function shapeOf(type: ts.Type, checker: ts.TypeChecker, path: string, key?: string, integers: IntegerTable = INTEGER_FIELDS): Shape {
  const flags = type.flags;
  if (flags & ts.TypeFlags.TypeParameter) throw new Error(`${path}: a type parameter (the generic form; its concrete forms are listed types)`);
  if (flags & ts.TypeFlags.Boolean) return { kind: 'boolean' };
  if (flags & ts.TypeFlags.StringLiteral || flags & ts.TypeFlags.Union) {
    const members = (flags & ts.TypeFlags.Union ? (type as ts.UnionType).types : [type]) as ts.StringLiteralType[];
    if (!members.every((m) => m.flags & ts.TypeFlags.StringLiteral)) throw new Error(`${path}: a union other than an enum of string literals`);
    const items = members.map((m) => m.value);
    if (new Set(items).size !== items.length) throw new Error(`${path}: an item is listed twice`);
    const shape: Shape = { kind: 'enum', items };
    // The items in the order of the literal (`itemsInLiteralOrder`), read from the declaration of the alias the type carries: an enum nested in a cluster
    // (`colour` of `Font`, `state` of `Lane`) is read like a listed enum, and an alias whose declaration is not a literal union is refused with its name;
    // a union written inline, which carries no alias, keeps the order of the compiler's union.
    const alias = type.aliasSymbol;
    return alias ? itemsInLiteralOrder(alias, shape) : shape;
  }
  if (flags & ts.TypeFlags.String) return { kind: 'string' };
  if (flags & ts.TypeFlags.Number) return { kind: 'number', key: key ?? path, labview: key === undefined ? 'DBL' : integers[key] ?? 'DBL' };
  if (flags & ts.TypeFlags.Object) {
    if (type.symbol?.getName() === 'Array') {
      const element = checker.getTypeArguments(type as ts.TypeReference)[0];
      if (!element) throw new Error(`${path}: an array without an element type`);
      return { kind: 'array', element: shapeOf(element, checker, `${path}[]`, undefined, integers) };
    }
    const declared = ownerOf(type);
    const owner = declared ?? path; // the name of the declaration of the record, or its path when the record is written inline and has no name
    const fields = checker.getPropertiesOfType(type).map((property) => {
      const name = property.getName();
      const key = declared === undefined ? undefined : `${owner}.${name}`; // the key of a field is the name of the declaration of its record, then the field's name; a record without a declaration gives its fields no key, so the integer table is not read for them
      return { name, shape: shapeOf(checker.getTypeOfSymbol(property), checker, `${path}.${name}`, key, integers) };
    });
    if (fields.length === 0) throw new Error(`${path}: a record without a field`);
    return { kind: 'record', fields };
  }
  throw new Error(`${path}: a type outside the rules of the type set (${ts.TypeFlags[flags]})`);
}

/** The LabVIEW data type word of a shape: `Array of X` for an array. */
export function labviewOf(shape: Shape): string {
  switch (shape.kind) {
    case 'number': return shape.labview;
    case 'string': return 'String';
    case 'boolean': return 'Boolean';
    case 'enum': return 'Enum';
    case 'record': return 'Cluster';
    case 'array': return `Array of ${labviewOf(shape.element)}`;
  }
}

/** The listing a type VI must give: the control named by the type, then its fields and items in order. */
export function expectedRows(name: string, shape: Shape): Row[] {
  const rows: Row[] = [{ kind: 'control', text: name, dataType: labviewOf(shape) }];
  const walk = (s: Shape): void => {
    switch (s.kind) {
      case 'record':
        for (const field of s.fields) {
          rows.push({ kind: 'field', text: field.name, dataType: labviewOf(field.shape) });
          walk(field.shape);
        }
        return;
      case 'array':
        walk(s.element);
        return;
      case 'enum':
        for (const item of s.items) rows.push({ kind: 'item', text: item, dataType: '' });
        return;
      default:
        return;
    }
  };
  walk(shape);
  return rows;
}

/** The differences between a block of the report and the listing its type requires; empty when they are equal. */
export function compare(block: TypeBlock, shape: Shape): string[] {
  const expected = expectedRows(block.type, shape);
  const differences: string[] = [];
  const word = (row: Row): string => `${row.kind} ${row.text}${row.dataType ? ` ${row.dataType}` : ''}`;
  const shared = Math.min(expected.length, block.rows.length);
  for (let i = 0; i < shared; i++) {
    const e = expected[i]!;
    const r = block.rows[i]!;
    if (e.kind !== r.kind || e.text !== r.text || e.dataType !== r.dataType) differences.push(`row ${i + 1}: expected ${word(e)}, the report says ${word(r)}`);
  }
  for (let i = shared; i < expected.length; i++) differences.push(`row ${i + 1}: ${word(expected[i]!)} is missing`);
  for (let i = shared; i < block.rows.length; i++) differences.push(`row ${i + 1}: ${word(block.rows[i]!)} is not expected, the type has ${expected.length} rows`);
  return differences;
}

/** The header of a LabVIEW resource file (bytes 0 to 3) and the signature of a VI (bytes 8 to 15). */
const VI_HEADER = Buffer.from('RSRC', 'latin1');
const VI_SIGNATURE = Buffer.from('LVINLBVW', 'latin1');

/** The zlib header check of RFC 1950 at byte `i`: method 8 (deflate), a window of at most 32 KiB (CINFO at most 7, the largest
 * window the format defines), no dictionary, and the check sum of the two bytes. */
function zlibHeader(bytes: Buffer, i: number): boolean {
  const cmf = bytes[i]!;
  const flg = bytes[i + 1]!;
  return (cmf & 0x0f) === 8 && (cmf >> 4) <= 7 && (flg & 0x20) === 0 && ((cmf << 8) + flg) % 31 === 0;
}

/** The length of the zlib stream that starts at `start` and inflates to `out`: the shortest prefix of the file from `start` that
 * inflates to the same bytes (the stream with its check sum; a prefix cut inside the stream does not inflate, or inflates to other
 * bytes). The count of bytes the inflater reports as consumed is the first candidate, checked by inflating that prefix and the
 * prefix of one byte less; when the count is not the length, the length is found by halving the range above or below it. */
function streamLength(bytes: Buffer, start: number, out: Buffer, consumed: number): number {
  const inflatesTo = (length: number): boolean => {
    try { return inflateSync(bytes.subarray(start, start + length)).equals(out); } catch { return false; }
  };
  const top = bytes.length - start;
  let low = Math.max(1, Math.min(consumed, top));
  let high = top;
  if (inflatesTo(low)) {
    if (!inflatesTo(low - 1)) return low;
    high = low - 1;
    low = 1;
  } else {
    low += 1;
  }
  while (low < high) {
    const middle = (low + high) >> 1;
    if (inflatesTo(middle)) high = middle; else low = middle + 1;
  }
  return Math.min(low, top);
}

/** The check sum of a zlib stream (RFC 1950, the four bytes before its end, big-endian) against the Adler-32 of its inflated bytes. */
function hasCheckSum(bytes: Buffer, start: number, length: number, out: Buffer): boolean {
  if (length < 6 || start + length > bytes.length) return false;
  return bytes.readUInt32BE(start + length - 4) === adler32(out);
}

/** The Adler-32 of a buffer (RFC 1950: sums modulo 65521, a base of one). */
export function adler32(out: Buffer): number {
  let a = 1;
  let b = 0;
  for (const byte of out) {
    a = (a + byte) % 65521;
    b = (b + a) % 65521;
  }
  return ((b << 16) | a) >>> 0;
}

/** One compressed block of a VI file: where its zlib stream starts in the file, its length in bytes and its inflated bytes. */
export interface ViBlock { start: number; length: number; data: Buffer; }

/** The compressed blocks of the bytes of a VI file, in file order, with the place and the length of each stream (`name` names the
 * file in the messages). A file without the header `RSRC` and the signature `LVINLBVW` is refused before any block is read. A block
 * starts where the zlib header check passes, inflates without error and ends with the Adler-32 of its inflated bytes (RFC 1950), so
 * the block is one whole stream; the scan continues after the block's last byte, so the compressed bytes of a block are never read as a
 * header (the bytes between blocks are scanned byte by byte; a candidate that does not inflate costs one failed inflation). A file
 * without a block is refused, not read as empty. */
export function viBlocks(bytes: Buffer, name: string): ViBlock[] {
  if (bytes.length < 16 || !bytes.subarray(0, 4).equals(VI_HEADER) || !bytes.subarray(8, 16).equals(VI_SIGNATURE)) {
    throw new Error(`${name}: not a LabVIEW VI file (the header RSRC and the signature LVINLBVW are missing)`);
  }
  const blocks: ViBlock[] = [];
  let i = 16;
  while (i < bytes.length - 1) {
    if (!zlibHeader(bytes, i)) { i++; continue; }
    let read: { buffer: Buffer; engine: { bytesWritten: number } };
    try { read = inflateSync(bytes.subarray(i), { info: true }) as unknown as typeof read; } catch { i++; continue; }
    const length = streamLength(bytes, i, read.buffer, read.engine.bytesWritten);
    if (!hasCheckSum(bytes, i, length, read.buffer)) { i++; continue; }
    blocks.push({ start: i, length, data: read.buffer });
    i += length;
  }
  if (blocks.length === 0) throw new Error(`${name}: no compressed block; not a LabVIEW VI file of the expected form`);
  return blocks;
}

/** The decompressed blocks of a VI file (`viBlocks` on the file's bytes). */
export function viStreams(file: string): Buffer[] {
  return viBlocks(readFileSync(file), file).map((block) => block.data);
}

const wordChar = /[A-Za-z0-9_]/;

/** The first position at or after `from`, and before `until` (the end of the bytes by default), where `needle` stands as a whole
 * word: the byte after it, and when `bothSides` is set the byte before it too, is not a letter, a digit or an underscore; -1 when there
 * is none. A name that would run past `until` is outside the span. A name that ends at `until` is decided by the byte there, when the
 * bytes hold one (the first byte of what follows the span): a letter, a digit or an underscore makes it the start of a longer name.
 * At the end of the bytes themselves there is no byte after the name, and the name stands. */
function firstStanding(bytes: Buffer, needle: Buffer, from: number, bothSides: boolean, until = bytes.length): number {
  const span = bytes.subarray(0, until);
  for (let at = span.indexOf(needle, from); at >= 0; at = span.indexOf(needle, at + 1)) {
    if (at + needle.length > until) break;
    const after = bytes[at + needle.length];
    if (after !== undefined && wordChar.test(String.fromCharCode(after))) continue;
    if (bothSides) {
      const before = bytes[at - 1];
      if (before !== undefined && wordChar.test(String.fromCharCode(before))) continue;
    }
    return at;
  }
  return -1;
}

/** Finds a name of the listing in `bytes` at or after `from`; -1 when absent. A name of one byte must stand as a length-prefixed
 * string (one length byte, then the byte of the name): `s` is never searched as its plain byte, so it is not read inside `units` or
 * inside binary data. A name of two or three bytes stands in that form or as a whole word on both sides, and of the two forms
 * the earliest is taken. Why both forms, measured on 17 December 2026 in the first block of `Age.vi` (4263 bytes): LabVIEW
 * stores a label of three or four characters without a length byte (`64 22` then `Age`, `84 22` then `Date`) and a label of
 * five or more characters with one (`c4 22 05` then `Limit`), so a rule of the prefixed form alone missed the label `Age` in
 * the first block and found its only length-prefixed copy after the names of the fields in the last block, where the listing
 * order is lost (7 differences, exit 1, on a correct VI). Why the earliest, measured on `Limit.vi` the same day: a later copy can be
 * another text. The item `GB` stands as a length-prefixed string at one place and, seventeen bytes later, as a whole word
 * inside `GB/s`; a rule that took the whole-word form first put the position of `GB` on the later copy, after which the items
 * `G`, `A`, `R` and `N` of the next enum were reported not found (4 differences, exit 1) on a correct VI. A longer name is
 * found as itself. In every form the byte before the name and the byte after it are not a letter, a digit or an underscore: a name is a
 * whole word, never the start nor the end of a longer one (`name` is not read inside `username`; measured on the 35 type VIs of
 * 17 December 2026, the rule on both sides leaves the report at `35 types, 0 differences`). `until` bounds the search: a name at or
 * after it is not found, and neither is one that would run past it; a name ending at `until` is a whole name only when the byte there is
 * not a letter, a digit or an underscore, so a count over a span of the bytes reads the one byte that follows the span and no byte more. */
export function findName(bytes: Buffer, text: string, from: number, until = bytes.length): number {
  const chars = Buffer.from(text, 'utf8');
  if (chars.length === 0 || chars.length > 255) return -1;
  const start = Math.max(0, from);
  if (chars.length > 3) return firstStanding(bytes, chars, start, true, until);
  const prefixed = firstStanding(bytes, Buffer.concat([Buffer.from([chars.length]), chars]), start, false, until);
  if (chars.length === 1) return prefixed;
  const plain = firstStanding(bytes, chars, start, true, until);
  const found = [prefixed, plain].filter((at) => at >= 0);
  return found.length === 0 ? -1 : Math.min(...found);
}

/** Where a row of a block was found in the saved VI file: the decompressed block and the position in it. */
interface RowPosition {
  stream: number;
  position: number;
}

/** The number of times `text` stands in `bytes` at or after `from` and before `to`: the bytes outside that span are not read beyond the
 * one byte at `to` that ends a name, so a count costs the length of the span, whatever the size of the block. The next search starts one
 * byte after a find: a whole name cannot hold the start of another, since its own bytes are letters. A name that runs past `to`, or that the byte at `to` makes the start of a longer
 * one, is not found, so it is not counted; the function is exported for the assertions of its case. */
export function countName(bytes: Buffer, text: string, from: number, to: number): number {
  let count = 0;
  for (let at = findName(bytes, text, from, to); at >= 0; at = findName(bytes, text, at + 1, to)) count++;
  return count;
}

/** Checks that every label and enum item of a block is in the saved VI file, in listing order: every block is searched in file order,
 * each from the position after the last row found in that block, so a row found in a later block does not move the search of the rows after
 * it out of the blocks before it. The label of a control or of a field found in one block between its two neighbouring rows
 * is also the only occurrence of its text between them: a listing names every label of the file once, so a second occurrence there is a label
 * the listing does not name.
 * Why this rule, measured on 17 December 2026 on the first `Reading.vi` built that day: its cluster of an entry carried a `reason` string
 * that `ChangeEntry` does not have (three strings), and the rows `after`, `reason` and `lines` of its block were all found in order, so the
 * check of the order alone passed, while `reason` stood twice between `after` and `lines` in the file; the corrected file holds it once.
 * The count reads the span between the two neighbouring rows and, beyond it, the one byte at the end of the span that decides whether
 * a name ending there is whole, so its cost is the length of that span (the widest on the 39 files: 2808 bytes, `entries` of `Change`);
 * the whole check of the 39 files took 42 milliseconds on the workstation that built them.
 * Why every block keeps its own position, measured on 17 December 2026 on `Block.vi` (three blocks): its first block holds every label of
 * the listing in the listing's order (`Block` 554, `kind` 1288, `rect` 2503, `font` 6588, `points` 7293, `colour` 8129, `bold` 8836,
 * `rows` 9482) and its last block a copy of the names in the order of the cluster's elements, the elements of a nested cluster before the
 * label of their cluster (`x` 74, `y` 81, `width` 89, `height` 100, `rect` 122, `points` 133, `colour` 168, `bold` 180, `font` 198,
 * `rows` 209, `Block` 231). The label `x` of one character stands in the first block in a form the rule does not read (`24 22 78 84 24 01`;
 * the length-prefixed form `01 78` stands in the last block only), so with one position for the whole file the search of `x` went to the
 * last block and stayed there: `font` was found at 198, after the elements it owns, and the rows `points`, `colour`, `off`, `green`, `amber`,
 * `red` and `bold` were reported not found after it (7 differences, exit 1, on a correct VI). With a position per block, the rows after
 * `x` and `y` are found in the first block again, each after the one before it.
 * A ring is read in one block, the block where its first item is found, and every other item of the ring after the one before it, in that
 * block: so the order of the items is read in the file. The first item of a ring is looked for like a label: in every block of the file in file
 * order, each from the position after the last row found in that block (measured on the 39 type VIs of 17 December 2026: every ring stands in the
 * block that holds the label of the ring, after it, so no ring of a measured file is read in another block).
 * The block where the first item is found is the block of the ring, the position of that block moves after the item, and every other item of the ring is
 * looked for after the one before it in that block alone: an item found in another block is not read in its place. So a ring stored in a later
 * block than its label, after the rows found there before it, is read in order there (case o of the tests builds such a file, with the ring after the rows
 * that the block holds besides), and a ring in another order than its literal is refused in whichever block it stands (the same case builds a file whose
 * first block holds the ring in the wrong order beside a last block that holds it in the order of the literal: refused, since the block of
 * the label holds the first item of the ring after the label and is the block of the ring). A ring that stands in a later block before rows found
 * there before it is not read: that block is searched from the position of those rows (the same case builds such a file: refused with the four items
 * of the ring named), and a ring in an earlier block than its label is read in order there, after the rows found in that block (the same case builds
 * such a file: no difference).
 * Measured on `Banner.vi`: the nested
 * ring of its colour holds `green`, `amber`, `red`, `off` in both blocks that name them, while the type `Colour` says `off`, `green`,
 * `amber`, `red`; with the listing of the type, `item green` is not found after `item off`, and with the order of the file the listing
 * differs from the type row by row. `EncodedFrame.vi` (`links`, `GET` for `Request`) and `Reading.vi` (the colour of its banner) carry
 * the same fault.
 * The rule reads the label of a control or of a field whose two neighbouring rows are found in the same block, after the position of the
 * previous row and before the position of the next one; the first and the last row of a block have no such window. It does not read the
 * text of an enum item: measured on the 39 type VIs of 17 December 2026, the text of an item stands twice between its neighbours in
 * 72 of the 334 item rows and once in the other 262, while each of the 167 label rows with a window stands once (0 rows more). */
export function checkFile(block: TypeBlock, file: string): string[] {
  const streams = viStreams(file);
  const differences: string[] = [];
  const found: (RowPosition | null)[] = [];
  const positions = streams.map(() => 0);  // in every block: the position after the last row found in that block, 0 until a row is found there
  let ringStream = -1;  // the block of the ring being read, set by the first item of a ring that is found; -1 between two rings and when the first item of a ring is not found
  for (const row of block.rows) {
    let at = -1;
    let stream = -1;
    if (row.kind === 'item' && ringStream >= 0) {
      // An item after the first of its ring: after the item before it, in the block of the ring alone.
      at = findName(streams[ringStream]!, row.text, positions[ringStream]!);
      if (at >= 0) stream = ringStream;
    } else {
      // A label, or the first item of a ring: in every block of the file in file order, each from the position after the last row found in
      // that block. The block where the first item of a ring is found is the block of the ring; its position is then set after the item,
      // and the other items of the ring are read after the ones before them there.
      if (row.kind !== 'item') ringStream = -1;
      for (let s = 0; s < streams.length && at < 0; s++) {
        at = findName(streams[s]!, row.text, positions[s]!);
        if (at >= 0) stream = s;
      }
    }
    if (at < 0) {
      differences.push(`${row.kind} ${row.text}: not found in ${file} after the previous row`);
      found.push(null);
      continue;
    }
    positions[stream] = at + 1;
    if (row.kind === 'item' && ringStream < 0) ringStream = stream;
    found.push({ stream, position: at });
  }
  for (let i = 1; i < block.rows.length - 1; i++) {
    const before = found[i - 1];
    const own = found[i];
    const after = found[i + 1];
    if (!before || !own || !after || before.stream !== own.stream || after.stream !== own.stream) continue;
    // The text of an enum item may stand twice in a correct file (see above): the rule reads labels only.
    if (block.rows[i]!.kind === 'item') continue;
    const row = block.rows[i]!;
    const times = countName(streams[own.stream]!, row.text, before.position + 1, after.position);
    if (times !== 1) {
      differences.push(`${row.kind} ${row.text}: found ${times} times between ${block.rows[i - 1]!.kind} ${block.rows[i - 1]!.text} and ${block.rows[i + 1]!.kind} ${block.rows[i + 1]!.text} in ${file}`);
    }
  }
  return differences;
}

/** Checks a report against the types; returns one line per difference and one summary line per type. */
export function checkReport(text: string, types: Map<string, Shape>, options: Options = {}): { differences: string[]; summary: string[] } {
  const differences: string[] = [];
  const summary: string[] = [];
  for (const block of parseReport(text)) {
    const shape = types.get(block.type);
    if (!shape) { differences.push(`${block.type}: not a type of the type set`); continue; }
    const own = compare(block, shape);
    differences.push(...own.map((d) => `${block.type}: ${d}`));
    let fileDifferences: string[] = [];
    if (options.viFolder) {
      const file = join(options.viFolder, `${block.type}.vi`);
      try { fileDifferences = checkFile(block, file); } catch (error) { fileDifferences = [(error as Error).message]; }
      differences.push(...fileDifferences);
    }
    const items = block.rows.filter((r) => r.kind === 'item').length;
    const fields = block.rows.filter((r) => r.kind === 'field').length;
    const state = own.length + fileDifferences.length === 0 ? 'matches' : 'differs';
    summary.push(`${block.type}: ${state} (${fields} fields, ${items} items${options.viFolder ? ', file checked' : ''})`);
  }
  return { differences, summary };
}

const USAGE = 'usage: npm run types-report -- <report file> [--vi <folder of the type VIs>]';

/** The arguments of the command: one report file and `--vi <folder>` at most once; the folder is the next argument and never an option. */
export function parseArguments(args: string[]): { report: string; viFolder?: string } | string {
  let viFolder: string | undefined;
  let report = '';
  for (let i = 0; i < args.length; i++) {
    const arg = args[i]!;
    if (arg === '--vi') {
      const folder = i + 1 < args.length ? args[i + 1] : undefined;
      if (viFolder !== undefined || !folder || folder.startsWith('--')) return USAGE;
      viFolder = folder;
      i++;
    } else if (arg.startsWith('--') || report) return USAGE;
    else report = arg;
  }
  return report ? { report, ...(viFolder === undefined ? {} : { viFolder }) } : USAGE;
}

/** The command: 0 when every listed type matches, 1 when a difference is printed, 2 when the arguments are wrong or a file cannot be read. */
export function main(argv: string[], write: (line: string) => void = console.log): number {
  const args = argv.slice(2);
  const parsed = parseArguments(args);
  if (typeof parsed === 'string') { console.error(parsed); return 2; }
  const here = dirname(fileURLToPath(import.meta.url)); // absolute, so the command runs from any working directory
  try {
    const types = loadTypes(join(here, '..', 'types', 'index.ts'));
    const viFolder = parsed.viFolder ? resolve(parsed.viFolder) : undefined;
    if (viFolder && !statSync(viFolder).isDirectory()) throw new Error(`--vi: ${viFolder} is not a folder`);
    const { differences, summary } = checkReport(readFileSync(parsed.report, 'utf8'), types, viFolder ? { viFolder } : {});
    for (const line of summary) write(line);
    for (const line of differences) write(line);
    write(`${summary.length} types, ${differences.length} differences`);
    return differences.length === 0 ? 0 : 1;
  } catch (error) {
    console.error((error as Error).message);
    return 2;
  }
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = main(process.argv);
