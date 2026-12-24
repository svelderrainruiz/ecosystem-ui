// Writes the JSON string of every type definition of the UI (schema `ecosystem-ui/typedef@1`) to `types/types.json`:
// one document per type exported from `types/index.ts`, read with the TypeScript compiler by `loadTypes` of
// `types-report.ts`. A field whose enum or cluster has the shape of a named type carries `typedef` with that name
// instead of its own items or fields, so a type definition is created once and used by every field of that shape.
//
//   npm run types-json -- --lines writes one JSON string a line (types/types.jsonl), the form of issue 3
//   npm run types-json            writes the array (types/types.json)
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadTypes, type Shape } from './types-report.ts';

// The paths are anchored to this file, so the command writes the same files from any current folder.
const root = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const shapes = loadTypes(path.join(root, 'types', 'index.ts'));
const canon = (shape: Shape): string => JSON.stringify(shape);
const named = new Map([...shapes].map(([name, shape]) => [canon(shape), name] as const));
const nameOf = (shape: Shape, self: string): string | null => {
  const name = named.get(canon(shape));
  return name !== undefined && name !== self ? name : null;
};

type Field = {
  name: string;
  kind: 'number' | 'string' | 'boolean' | 'enum' | 'cluster' | 'array';
  labview: string;
  typedef?: string;
  items?: string[];
  fields?: Field[];
  element?: Omit<Field, 'name'>;
};

type TypeDef = { schema: 'ecosystem-ui/typedef@1'; typedef: string; file: string; strict: true } & Omit<Field, 'name'>;

function convert(shape: Shape, self: string): Omit<Field, 'name'> {
  switch (shape.kind) {
    case 'number': return { kind: 'number', labview: shape.labview };
    case 'string': return { kind: 'string', labview: 'String' };
    case 'boolean': return { kind: 'boolean', labview: 'Boolean' };
    case 'enum': {
      const name = nameOf(shape, self);
      return name === null ? { kind: 'enum', labview: 'Enum', items: shape.items } : { kind: 'enum', labview: 'Enum', typedef: name };
    }
    case 'record': {
      const name = nameOf(shape, self);
      if (name !== null) return { kind: 'cluster', labview: 'Cluster', typedef: name };
      return { kind: 'cluster', labview: 'Cluster', fields: shape.fields.map((field) => ({ name: field.name, ...convert(field.shape, self) })) };
    }
    case 'array': {
      const element = convert(shape.element, self);
      return { kind: 'array', labview: `Array of ${element.typedef ?? element.labview}`, element };
    }
  }
}

const documents: TypeDef[] = [...shapes].map(([name, shape]) => ({
  schema: 'ecosystem-ui/typedef@1', typedef: name, file: `${name}.ctl`, strict: true, ...convert(shape, name),
}));

const lines = process.argv.includes('--lines');
const target = lines ? 'types/types.jsonl' : 'types/types.json';
const text = lines ? `${documents.map((document) => JSON.stringify(document)).join('\n')}\n` : `${JSON.stringify(documents, null, 2)}\n`;
writeFileSync(path.join(root, target), text, 'utf8');
console.error(`${documents.length} type definitions written to ${target}`);
