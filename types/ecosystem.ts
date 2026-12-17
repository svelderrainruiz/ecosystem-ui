// The objects of ecosystem that the official UI lists beyond the facts: repositories, records, lanes, orders and the handoff.
// Draft (open point 3 of Ecosystem-UI-requirements): the fields are to be confirmed against the live records before phase 2.

import type { LaneState, OrderState, RecordState, RefKind } from './vocabulary.ts';
import type { TimeStamp } from './time.ts';

/** A repository of ecosystem on GitHub. LabVIEW: cluster `Repository` (two strings). */
export interface Repository {
  owner: string;
  name: string;
}

/** A reference to a record: a branch, a commit, a pull request, an issue or a comment, by number (0 when the kind has no number) and name, with the commit's identifier ('' when there is none). LabVIEW: cluster `Ref` (enum kind, I32 number, string name, string commit). */
export interface Ref {
  kind: RefKind;
  number: number;
  name: string;
  commit: string;
}

/** A pull request or an issue as GitHub states it. LabVIEW: cluster `Record` (Repository cluster, I32 number, string title, enum state, string head, string updated). */
export interface Record {
  repository: Repository;
  number: number;
  title: string;
  state: RecordState;
  head: string;
  updated: TimeStamp;
}

/** A lane of work: one coordinator session with one order, its state and the time of its last write. LabVIEW: cluster `Lane` (string identifier, string title, string model, string session, enum state, string written). */
export interface Lane {
  id: string;
  title: string;
  model: string;
  session: string;
  state: LaneState;
  written: TimeStamp;
}

/** An order of the operator or the lead to a lane: who gives it, to whom, about what, on what authority, when, and its state. LabVIEW: cluster `Order` (string identifier, string from, string to, string subject, string authority, string issued, enum state). */
export interface Order {
  id: string;
  from: string;
  to: string;
  subject: string;
  authority: string;
  issued: TimeStamp;
  state: OrderState;
}

/** The handoff of a lane: the comment that carries it, the build number of its last write and the lane's line in it. LabVIEW: cluster `Handoff` (I32 issue, I64 comment identifier, I32 build, string written, Lane cluster). */
export interface Handoff {
  issue: number;
  comment: number;
  build: number;
  written: TimeStamp;
  lane: Lane;
}
