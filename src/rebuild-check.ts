// The proof of a rebuilt type VI: the file differs from the file it was rebuilt from by the order of the items of one ring in
// two blocks, and by nothing else (UI-REQ-007; the two files `Banner.vi` and `Reading.vi` of `labview/`).

import { createHash } from 'node:crypto';
import { viBlocks } from './types-report.ts';

/** The bytes of an item of a ring as the checker compares them. The items of the type set are ASCII (the twelve enums of
 * `types/index.ts`, measured 17 December 2026); an item that is not ASCII is refused, because its bytes in the file would be
 * compared in an encoding the checker has not verified; an item longer than 255 bytes is refused, because the length of an item
 * is written in one byte. */
function itemBytes(text: string): Buffer {
  const bytes = Buffer.from(text, 'utf8');
  if (bytes.some((byte) => byte > 0x7f)) throw new Error(`item "${text}" is not ASCII: the checker compares the items of a ring as ASCII bytes`);
  if (bytes.length > 255) throw new Error(`item "${text.slice(0, 32)}..." is longer than 255 bytes (${bytes.length}): the checker writes the length of an item in one byte`);
  return bytes;
}

/** The positions in the inflated bytes of a block where the `items` of a ring stand as an array of length-prefixed strings (one
 * length byte, then the text), in any order: a position is the first length byte of the array. The strings read at a position
 * are matched one by one against the items (each item used once), so the array holds exactly the items, whatever their order. A position whose
 * first byte is not the length of an item is skipped. Cost, measured 17 December 2026: the whole check of `Reading.vi` (12027 bytes; its
 * largest block inflates to 59279 bytes) takes about 5 ms, that of `Banner.vi` (4298 bytes) about 3 ms. */
export function ringArrays(data: Buffer, items: string[]): number[] {
  const wanted = items.map(itemBytes);
  const lengths = new Set(wanted.map((bytes) => bytes.length));
  const positions: number[] = [];
  for (let position = 0; position < data.length; position++) {
    const length = data[position];
    if (length === undefined || !lengths.has(length)) continue;
    let at = position;
    const found: Buffer[] = [];
    for (let i = 0; i < items.length; i++) {
      const size = data[at];
      if (size === undefined || at + 1 + size > data.length) break;
      found.push(data.subarray(at + 1, at + 1 + size));
      at += 1 + size;
    }
    if (found.length !== items.length) continue;
    const used = wanted.map(() => false);
    let same = true;
    for (const text of found) {
      const index = wanted.findIndex((candidate, i) => !used[i] && candidate.equals(text));
      if (index < 0) { same = false; break; }
      used[index] = true;
    }
    if (same) positions.push(position);
  }
  return positions;
}

/** The items of the array at `position` in `data`, in the order they stand there. */
export function ringItems(data: Buffer, position: number, count: number): string[] {
  const items: string[] = [];
  let at = position;
  for (let i = 0; i < count; i++) {
    const length = data[at]!;
    items.push(data.subarray(at + 1, at + 1 + length).toString('ascii'));
    at += 1 + length;
  }
  return items;
}

/** `data` with the items of the array at `position` written in the order of `items`. The strings keep their bytes and the array
 * its place, so the length of the data does not change; only the lengths and the texts inside the array are written. */
export function reorderRing(data: Buffer, position: number, items: string[]): Buffer {
  const out = Buffer.from(data);
  let at = position;
  for (const text of items) {
    const bytes = itemBytes(text);
    out[at] = bytes.length;
    bytes.copy(out, at + 1);
    at += 1 + bytes.length;
  }
  return out;
}

/** One changed block of a rebuilt file: the block's rank in the file, the position of the ring's array in its inflated bytes,
 * and the items in the order of the original and in the order of the rebuilt file. */
export interface RingChange { block: number; position: number; before: string[]; after: string[]; }

/** One block written again: its rank in the file, the count of its inflated bytes (equal in both files, compared byte for byte
 * before the entry is made) and the SHA-256 of those bytes, so that the proof names the content the two files share. */
export interface RewrittenBlock { block: number; bytes: number; sha256: string; }

/** The proof of a rebuilt file: the blocks in which the order of the ring's items changed (one entry per changed block) and the
 * blocks whose stream was written again without a change (their inflated bytes are equal to the original's). */
export interface RebuildProof { changes: RingChange[]; rewritten: RewrittenBlock[]; }

/** Checks that `rebuilt` differs from `original` by the order of the `items` of one ring in the blocks where the ring's array
 * stands, and by nothing else in the content, and returns the proof (no change for two files that are equal in their streams and
 * in the bytes between them). Refused: files of different lengths; a block that starts elsewhere or has another stream length;
 * a stream equal in both files whose inflated bytes differ; a stream that differs while its inflated bytes differ by more than the
 * order of the ring's items, or without an array of the ring; any byte outside the streams that differ. A stream that differs
 * while its inflated bytes are equal is a block written again without a change: the proof names its block with the count and the SHA-256 of its inflated bytes, which are the same in both files, and counts no change.
 * A block whose compressed bytes are equal is not compared inflated alone: its bytes are part of the bytes outside the streams
 * that differ, compared byte for byte between the two files. */
export function checkRebuild(original: Buffer, rebuilt: Buffer, items: string[]): RebuildProof {
  if (original.length !== rebuilt.length) throw new Error(`the files differ in length: ${original.length} and ${rebuilt.length} bytes`);
  const before = viBlocks(original, 'the original file');
  const after = viBlocks(rebuilt, 'the rebuilt file');
  if (before.length !== after.length) throw new Error(`the files differ in their count of blocks: ${before.length} and ${after.length}`);
  const changes: RingChange[] = [];
  const rewritten: RewrittenBlock[] = [];
  for (let rank = 0; rank < before.length; rank++) {
    const first = before[rank]!;
    const second = after[rank]!;
    if (first.start !== second.start || first.length !== second.length) {
      throw new Error(`block ${rank}: the stream starts at ${first.start} in the original and at ${second.start} in the rebuilt file, or their lengths differ (${first.length}, ${second.length} bytes)`);
    }
    // the compressed stream of the block in each file (the bytes of the file) and its inflated bytes (block.data) are compared apart
    const streamBefore = original.subarray(first.start, first.start + first.length);
    const streamAfter = rebuilt.subarray(second.start, second.start + second.length);
    const streamEqual = streamBefore.equals(streamAfter);
    const inflatedEqual = first.data.equals(second.data);
    if (streamEqual && !inflatedEqual) throw new Error(`block ${rank}: the streams are equal and the inflated bytes are not`);
    if (!streamEqual && inflatedEqual) {
      // the block was written again without a change: its serialization differs, not its content; the content is named
      rewritten.push({ block: rank, bytes: first.data.length, sha256: createHash('sha256').update(first.data).digest('hex') });
      continue;
    }
    if (streamEqual && inflatedEqual) continue;
    // the stream and the inflated bytes differ: the inflated bytes may differ by the order of the ring's items alone
    const positions = ringArrays(first.data, items);
    if (positions.length !== 1) throw new Error(`block ${rank}: ${positions.length} arrays of the ring in the original block, one expected`);
    if (!reorderRing(first.data, positions[0]!, items).equals(second.data)) {
      throw new Error(`block ${rank}: the inflated bytes differ by more than the order of the ring's items`);
    }
    changes.push({ block: rank, position: positions[0]!, before: ringItems(first.data, positions[0]!, items.length), after: ringItems(second.data, positions[0]!, items.length) });
  }
  // the bytes outside the streams that differ are compared directly, byte for byte, in the two files given; the blocks are
  // visited in the order of their rank, and the blocks of a file follow one another, so each range runs from the end of the
  // previous stream to the start of the next one and every byte outside the streams that differ is in one range
  let at = 0;
  for (const rank of [...changes.map((change) => change.block), ...rewritten.map((entry) => entry.block)].sort((x, y) => x - y)) {
    const block = before[rank]!;
    compareOutside(original, rebuilt, at, block.start);
    at = block.start + block.length;
  }
  compareOutside(original, rebuilt, at, original.length);
  return { changes, rewritten };
}

/** Compares `original` and `rebuilt` from byte `from` up to byte `to` (exclusive) and throws if any byte differs: the rebuild may
 * change nothing outside the streams of the changed blocks, so a byte changed elsewhere (a time stamp or a header field included) is a
 * change the proof does not cover. The message gives the count of the differing bytes and names the first 16, so its size is bounded.
 * `from` is never greater than `to`: `from` is the end of the stream visited before (0 before the first) and `to` the start of the next
 * stream visited or the end of the file; `viBlocks` scans a file forward and resumes after each stream, so the streams of a file do not
 * overlap and a later rank starts at or after the end of the former one. */
function compareOutside(original: Buffer, rebuilt: Buffer, from: number, to: number): void {
  // the range is compared as a whole first (one native comparison); only a range that differs is read byte by byte
  if (original.subarray(from, to).equals(rebuilt.subarray(from, to))) return;
  let count = 0;
  const named: string[] = [];
  for (let i = from; i < to; i++) {
    if (original[i] === rebuilt[i]) continue;
    count++;
    if (named.length < 16) named.push(`byte ${i} is 0x${original[i]!.toString(16).padStart(2, '0')} in the original and 0x${rebuilt[i]!.toString(16).padStart(2, '0')} in the rebuilt file`);
  }
  const names = count > 16 ? `${named.join('; ')}; and ${count - 16} more` : named.join('; ');
  throw new Error(`bytes outside the changed streams differ (${count}): ${names}`);
}
