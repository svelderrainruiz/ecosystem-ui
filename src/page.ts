// The page of a reading: the TypeScript view of UI-REQ-001 (phase 1: TypeScript only, UI-REQ-002).
// Every block has a fixed position in pixels at the reference scaling of 150 % (open point 4, decided 2026-12-17).
// Every state is written as a word beside its colour, so the page reads without colour alone (PAN-REQ-004).
// A stale reading keeps every row and says so in its banner (PAN-REQ-008).

import type { Change, ChangeEntry, Fact, Entry, Read } from '../types/value.ts';
import type { Reading } from '../types/reading.ts';
import type { Block, Font, Rect } from '../types/layout.ts';
import type { State, StateWord, BlockKind } from '../types/vocabulary.ts';

/** The reference screen: 2560 x 1440 pixels at the scaling of 150 %. */
export const SCREEN: Rect = { x: 0, y: 0, width: 2560, height: 1440 };
const GAP = 20;
const COLUMNS = 4;
const ROW_PITCH = 32;
const BLOCK_TITLE = 40;
/** The vertical padding and borders of a block in the page (4 px top, 4 px bottom, two 1 px borders). */
const BLOCK_PADDING = 10;
const FACT_FONT: Font = { points: 14, colour: 'off', bold: false };
const BANNER_FONT: Font = { points: 24, colour: 'off', bold: true };

/** The state as a word: the same word in every technology (green, amber, red, not read). */
export function stateWordOf(state: State): StateWord {
  switch (state) {
    case 'G': return 'green';
    case 'A': return 'amber';
    case 'R': return 'red';
    case 'N': return 'not read';
  }
}

function block(kind: BlockKind, group: string, rect: Rect, font: Font, rows: number): Block {
  return { kind, group, rect, font, rows };
}

/** The entries of a change that was read: an empty list when the change was not read; a change that was read carries its entries (Read<Change>), and an object without them is refused. */
export function entriesOf(change: Read<Change>): ChangeEntry[] {
  if (!change.read) return [];
  if (!Array.isArray(change.value.entries)) throw new Error('a change that was read carries its entries');
  return change.value.entries;
}

/** The groups of the facts in the order of their first appearance. */
export function groupsOf(reading: Reading): string[] {
  const groups: string[] = [];
  for (const fact of reading.facts) if (!groups.includes(fact.group)) groups.push(fact.group);
  return groups;
}

/** The layout of a reading: the banner, the health row, one block per group of the facts (stacked in four columns) and the block of the change. */
export function layoutOf(reading: Reading): Block[] {
  const top = 96 + GAP + ROW_PITCH + GAP;
  const columnWidth = Math.floor((SCREEN.width - GAP * (COLUMNS - 1)) / COLUMNS);
  const columnY: number[] = new Array<number>(COLUMNS).fill(top);
  const blocks: Block[] = [
    block('banner', '', { x: 0, y: 0, width: SCREEN.width, height: 96 }, BANNER_FONT, 1),
    block('health', '', { x: 0, y: 96 + GAP, width: SCREEN.width, height: ROW_PITCH }, FACT_FONT, 1),
  ];
  for (const group of groupsOf(reading)) {
    const rows = reading.facts.filter((fact) => fact.group === group).length;
    const column = columnY.indexOf(Math.min(...columnY));
    const height = BLOCK_TITLE + ROW_PITCH * rows + BLOCK_PADDING;
    blocks.push(block('group', group, { x: column * (columnWidth + GAP), y: columnY[column] ?? top, width: columnWidth, height }, FACT_FONT, rows));
    columnY[column] = (columnY[column] ?? top) + height + GAP;
  }
  // The block of the change holds its entries, or its reason on one row when the change was not read (UI-REQ-005): at least one row in both cases.
  // It stands below the columns, so it never meets a block of the facts, whatever the number of rows.
  const change = reading.health.change;
  const changeRows = Math.max(entriesOf(change).length, 1);
  const changeHeight = BLOCK_TITLE + ROW_PITCH * changeRows + BLOCK_PADDING;
  blocks.push(block('change', '', { x: 0, y: Math.max(...columnY), width: SCREEN.width, height: changeHeight }, FACT_FONT, changeRows));
  return blocks;
}

function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/** The plain text of an entry; every character of it is escaped once, in factRow. */
function entryPlain(entry: Entry): string {
  const limit = entry.limit.kind === 'none' ? '' : ` (limit ${entry.limit.kind} ${entry.limit.value} ${entry.limit.unit})`;
  return `${entry.key} ${entry.quantity.value} ${entry.quantity.unit}${limit}`;
}

function factRow(fact: Fact): string {
  const entries = escapeHtml(fact.entries.map(entryPlain).join('; '));
  const name = fact.description === '' ? fact.name : `${fact.name} (${fact.description})`;
  return `<div class="fact ${fact.state}" data-fact="${escapeHtml(`${fact.group}|${fact.name}`)}"><span class="state">${stateWordOf(fact.state)}</span> <span class="name">${escapeHtml(name)}</span> <span class="entries">${entries}</span> <span class="taken">${escapeHtml(fact.taken)}</span></div>`;
}

function sectionOf(b: Block, reading: Reading): string {
  const style = `left:${b.rect.x}px;top:${b.rect.y}px;width:${b.rect.width}px;height:${b.rect.height}px;font-size:${Math.round(b.font.points * 2)}px;font-weight:${b.font.bold ? 'bold' : 'normal'}`;
  const open = `<section class="block ${b.kind}" style="${style}">`;
  switch (b.kind) {
    case 'banner': {
      const banner = reading.banner;
      return `${open}<span class="state ${banner.state}">${stateWordOf(banner.state)}</span> <span class="why">${escapeHtml(banner.why)}</span> <span class="taken">reading taken ${escapeHtml(banner.taken)}</span>${reading.stale ? ' <span class="stale">the reading is stale</span>' : ''}</section>`;
    }
    case 'health': {
      const health = reading.health;
      return `${open}<span class="health">facts read ${health.groupsRead} of ${health.groupsTotal} groups | ${health.seconds} s | facts script exit ${health.exitCode}</span></section>`;
    }
    case 'group': {
      const rows = reading.facts.filter((fact) => fact.group === b.group).map(factRow).join('');
      return `${open}<h2>${escapeHtml(b.group)}</h2>${rows}</section>`;
    }
    case 'change': {
      const change = reading.health.change;
      const rows = change.read ? entriesOf(change).map((entry) => `${entry.name}: ${entry.before} to ${entry.after}`) : [change.reason];
      const text = rows.length === 0 ? ['no change detected'] : rows;
      return `${open}<h2>change</h2>${text.map((row) => `<div class="entry">${escapeHtml(row)}</div>`).join('')}</section>`;
    }
    default:
      throw new Error(`unknown block kind: ${String(b.kind)}`);
  }
}

/** The page as one HTML document: the blocks of the layout at fixed positions, one row per fact with its state as a word. */
export function renderPage(reading: Reading): string {
  const sections = layoutOf(reading).map((b) => sectionOf(b, reading)).join('\n');
  const groups = groupsOf(reading).length;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>ecosystem status: ${stateWordOf(reading.banner.state)}</title>
<style>
body { margin: 0; background: #101010; color: #f0f0f0; font-family: Consolas, "Courier New", monospace; }
.block { position: absolute; overflow: hidden; box-sizing: border-box; padding: 4px 8px; border: 1px solid #606060; }
h2 { margin: 0 0 4px 0; font-size: inherit; font-weight: bold; text-decoration: underline; }
.fact { height: ${ROW_PITCH}px; line-height: ${ROW_PITCH}px; white-space: nowrap; }
.state { display: inline-block; min-width: 5em; padding: 0 6px; border-radius: 4px; color: #101010; font-weight: bold; }
.G, .green { background: #4caf50; }
.A, .amber { background: #ffc107; }
.R, .red { background: #f44336; }
.N, .not-read { background: #9e9e9e; }
.name { font-weight: bold; }
.entries { color: #c8c8c8; }
.taken { color: #909090; }
.stale { margin-left: 1em; padding: 0 6px; background: #ffc107; color: #101010; font-weight: bold; }
</style>
</head>
<body>
<!-- ${reading.facts.length} facts in ${groups} groups; blocks of ${SCREEN.width} x ${SCREEN.height} pixels at 150 % -->
${sections}
</body>
</html>
`;
}
