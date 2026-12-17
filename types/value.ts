// Values of the facts: from one number to one row of the facts block.
// LabVIEW port (UI-REQ-007): every interface is a cluster; `number` fields are DBL (64-bit real) unless the comment says I32 (32-bit integer).

import type { LimitKind, LineKind, State, Unit } from './vocabulary.ts';
import type { TimeStamp } from './time.ts';

/** A measured or stated value: the number, its unit and the text as shown ("3.3 / 61 GiB used"). `value` is the first number of the text when the text holds one number, else 0 (the text is then the value). LabVIEW: cluster `Quantity` (DBL value, enum unit, string text). */
export interface Quantity {
  value: number;
  unit: Unit;
  text: string;
}

/** A value that was to be read and may not have been (UI-REQ-005): `read` is false with the value's default and the reason ("not measured: on battery"). LabVIEW: one cluster per concrete type T (`ReadFact.ctl`, `ReadChange.ctl`), listed in `index.ts`; never an optional field. */
export interface Read<T> {
  read: boolean;
  value: T;
  reason: string;
}

/** A limit a value must respect and the state of its row when the limit is broken; kind `none` is a rule that does not apply. LabVIEW: cluster `Limit` (enum kind, DBL value, enum unit, enum broken state). */
export interface Limit {
  kind: LimitKind;
  value: number;
  unit: Unit;
  brokenState: State;
}

/** One "key value unit" pair of a fact line: "memory: 3.3 / 61 GiB used (5 %; limit 90 %)" gives the key `used` and a limit of 90 percent. LabVIEW: cluster `Entry` (string key, Quantity cluster, Limit cluster). */
export interface Entry {
  key: string;
  quantity: Quantity;
  limit: Limit;
}

/** The age rule of a value (PAN-REQ-008): a value older than its limit is amber whatever its value. LabVIEW: cluster `Age` (I32 seconds, I32 limit seconds, enum state). */
export interface Age {
  seconds: number;
  limitSeconds: number;
  state: State;
}

/** A row of the facts block, from the line `group | name (description): key value unit; key value unit; state`. The name is the identity of the component; the description is the text in parentheses, '' when there is none. LabVIEW: cluster `Fact` (string group, string name, string description, array of Entry cluster, enum state, string taken, Age cluster). */
export interface Fact {
  group: string;
  name: string;
  description: string;
  entries: Entry[];
  state: State;
  taken: TimeStamp;
  age: Age;
}

/** One change of a watched fact between two readings. LabVIEW: cluster `ChangeEntry` (three strings). */
export interface ChangeEntry {
  name: string;
  before: string;
  after: string;
}

/** The change since the previous reading: the time of that reading, the counts of watched and changed facts and the changed facts. LabVIEW: cluster `Change` (string since, I32 watched, I32 changed, array of ChangeEntry cluster). */
export interface Change {
  since: TimeStamp;
  watched: number;
  changed: number;
  entries: ChangeEntry[];
}

/** The health row of the facts block: the script's trailer (groups read of total, seconds), the exit code and the change, in one row. LabVIEW: cluster `Health` (I32 groups read, I32 groups total, DBL seconds, I32 exit code, ReadChange cluster). */
export interface Health {
  groupsRead: number;
  groupsTotal: number;
  seconds: number;
  exitCode: number;
  change: Read<Change>;
}

/** One line of the facts block as sent, with its kind; `fact` is read when the line has the fact form, else `read` is false with the reason. A line without the fact form is kept and counted (kind `plain`). LabVIEW: cluster `Line` (enum kind, string text, ReadFact cluster). */
export interface Line {
  kind: LineKind;
  text: string;
  fact: Read<Fact>;
}
