// The cases of the page (UI-REQ-001, phase 1): every fact has its row with its state as a word, the blocks stay on the screen and do not overlap,
// a stale reading keeps its rows, a change that was not read shows its reason, and the text of the facts is escaped. `npm test` runs them with one command.

import assert from 'node:assert/strict';
import test from 'node:test';
import { reading, staleReading } from '../examples/reference-reading.ts';
import { emptyChange } from '../src/parse.ts';
import type { Block } from '../types/layout.ts';
import { SCREEN, layoutOf, renderPage, stateWordOf } from '../src/page.ts';

function rowCount(html: string): number {
  return (html.match(/ class="fact /g) ?? []).length;
}

function assertApart(blocks: Block[]): void {
  for (let i = 0; i < blocks.length; i += 1) {
    for (let j = i + 1; j < blocks.length; j += 1) {
      const a = blocks[i]!;
      const b = blocks[j]!;
      const apart = a.rect.x + a.rect.width <= b.rect.x || b.rect.x + b.rect.width <= a.rect.x || a.rect.y + a.rect.height <= b.rect.y || b.rect.y + b.rect.height <= a.rect.y;
      assert.ok(apart, `${a.kind} ${a.group} overlaps ${b.kind} ${b.group}`);
    }
  }
}

test('every fact of the reading has its row, with its state as a word', () => {
  const html = renderPage(reading);
  assert.equal(rowCount(html), reading.facts.length);
  for (const fact of reading.facts) {
    const row = html.split(`data-fact="${fact.group}|${fact.name}"`)[1]?.split('</div>')[0] ?? '';
    assert.ok(row.includes(`<span class="state">${stateWordOf(fact.state)}</span>`), fact.name);
  }
});

test('every block is on the screen and no two blocks overlap', () => {
  const blocks = layoutOf(reading);
  assert.ok(blocks.length >= 3);
  for (const a of blocks) {
    assert.ok(a.rect.x >= SCREEN.x && a.rect.y >= SCREEN.y && a.rect.x + a.rect.width <= SCREEN.width && a.rect.y + a.rect.height <= SCREEN.height, a.kind);
  }
  assertApart(blocks);
});

test('a reading larger than the screen keeps its blocks apart and its rows', () => {
  const facts = Array.from({ length: 320 }, (_, i) => ({ ...reading.facts[i % reading.facts.length]!, group: `group ${Math.floor(i / 40)}`, name: `fact ${i}` }));
  const large = { ...reading, facts };
  const html = renderPage(large);
  assert.equal(rowCount(html), 320);
  assertApart(layoutOf(large));
});

test('a stale reading keeps its rows and says so', () => {
  const html = renderPage(staleReading);
  assert.ok(staleReading.stale);
  assert.ok(html.includes('the reading is stale'));
  assert.equal(rowCount(html), staleReading.facts.length);
});

test('a change that was not read shows its reason on one row of its block', () => {
  const change = { read: false, value: emptyChange(), reason: 'not measured: on battery' };
  const unread = { ...reading, health: { ...reading.health, change } };
  const html = renderPage(unread);
  const section = html.split('<section class="block change"')[1]?.split('</section>')[0] ?? '';
  assert.ok(section.includes('<div class="entry">not measured: on battery</div>'));
  const block = layoutOf(unread).find((b) => b.kind === 'change')!;
  assert.ok(block.rect.height >= 72, `height ${block.rect.height}`);
});

test('the text of the facts is escaped', () => {
  const first = reading.facts[0]!;
  const html = renderPage({ ...reading, facts: [{ ...first, name: '<b>', description: 'a & b' }] });
  assert.ok(!html.includes('<b>'));
  assert.ok(html.includes('&lt;b&gt; (a &amp; b)'));
});
