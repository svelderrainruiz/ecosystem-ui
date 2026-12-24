import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

type Field = { name: string; kind: string; labview: string; typedef?: string; items?: string[]; fields?: Field[]; element?: Omit<Field, 'name'> };
type TypeDef = { schema: string; typedef: string; file: string; strict: boolean } & Omit<Field, 'name'>;

const documents = JSON.parse(readFileSync('types/types.json', 'utf8')) as TypeDef[];
const lines = readFileSync('types/types.jsonl', 'utf8').trimEnd().split('\n').map((line) => JSON.parse(line) as TypeDef);

test('types/types.json holds one document a type and types/types.jsonl one string a type', () => {
  assert.equal(documents.length, 43);
  assert.deepEqual(lines, documents);
  const names = documents.map((document) => document.typedef);
  assert.equal(new Set(names).size, names.length);
});

test('every document follows the schema ecosystem-ui/typedef@1 and every reference resolves', () => {
  const byName = new Map(documents.map((document) => [document.typedef, document] as const));
  const walk = (field: Omit<Field, 'name'>, path: string, root = false): void => {
    assert.ok(['number', 'string', 'boolean', 'enum', 'cluster', 'array'].includes(field.kind), `${path}: kind ${field.kind}`);
    if (!root && field.typedef !== undefined) {
      assert.ok(byName.has(field.typedef), `${path}: reference ${field.typedef}`);
      assert.ok(field.fields === undefined && field.items === undefined, `${path}: a reference carries no shape`);
    }
    if (field.kind === 'enum') assert.ok(field.typedef !== undefined || (field.items !== undefined && field.items.length > 0), `${path}: items`);
    if (field.kind === 'cluster') for (const child of field.fields ?? []) walk(child, `${path}.${child.name}`);
    if (field.kind === 'array' && field.element) walk(field.element, `${path}[]`);
  };
  for (const document of documents) {
    assert.equal(document.schema, 'ecosystem-ui/typedef@1');
    assert.equal(document.file, `${document.typedef}.ctl`);
    assert.equal(document.strict, true);
    walk(document, document.typedef, true);
  }
  assert.deepEqual(documents.filter((document) => document.kind === 'enum').length, 12);
  assert.equal(documents.filter((document) => document.kind === 'string').length, 4);
});

test('the generator writes the file that is committed', async () => {
  const { execFileSync } = await import('node:child_process');
  const before = readFileSync('types/types.json', 'utf8');
  execFileSync(process.execPath, ['src/types-json.ts'], { stdio: 'ignore' });
  assert.equal(readFileSync('types/types.json', 'utf8'), before);
});
