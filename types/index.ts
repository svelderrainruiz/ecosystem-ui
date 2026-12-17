// The type set of the official UI, in eight domains (UI-REQ-003). Everything is exported from here.
// LabVIEW port (UI-REQ-007): one type definition (.ctl) per record and enum, named by the TypeScript type.

export type * from './vocabulary.ts';
export type * from './time.ts';
export type * from './value.ts';
export type * from './reading.ts';
export type * from './frame.ts';
export type * from './links.ts';
export type * from './layout.ts';
export type * from './ecosystem.ts';

import type { Change, Fact, Read } from './value.ts';

// The concrete forms of `Read<T>` (UI-REQ-004: no generic beyond these); each is one LabVIEW cluster.
export type ReadFact = Read<Fact>;
export type ReadChange = Read<Change>;
