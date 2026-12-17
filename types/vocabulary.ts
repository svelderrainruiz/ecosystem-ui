// Vocabulary of the official UI: the words every value is stated in.
// LabVIEW port (UI-REQ-007): each type is an enum control with the listed strings as its wire values.

/** State of a value, a row, a block or the banner. LabVIEW: enum of strings (G green, A amber, R red, N not read). */
export type State = 'G' | 'A' | 'R' | 'N';

/** The word shown for a state. LabVIEW: the same enum's strings, or a second enum of strings. */
export type StateWord = 'green' | 'amber' | 'red' | 'not read';

/** Colour of a lamp. LabVIEW: an enum of strings; one adapter VI writes the RGB value of the colour box. */
export type Colour = 'off' | 'green' | 'amber' | 'red';

/** Units of the frame. LabVIEW: an enum of strings with these spellings; `count` is a number of things (threads, runs, pages, files), `none` a value without a unit. */
export type Unit = 'none' | 'count' | 'percent' | 'degC' | 'degF' | 'W' | 'GiB' | 'MiB' | 'GB' | 'MB' | 'Gbps' | 'Mbps' | 'GB/s' | 'MB/s' | 's' | 'min' | 'h' | 'd' | 'px';

/** Which side of a limit a value must stay on; `none` is a rule that does not apply (UI-REQ-005). LabVIEW: enum of strings. */
export type LimitKind = 'none' | 'maximum' | 'minimum';

/** Kind of a line of the facts block. LabVIEW: enum of strings. */
export type LineKind = 'fact' | 'change' | 'health' | 'plain';

/** Kind of a block of the layout. LabVIEW: enum of strings. */
export type BlockKind = 'banner' | 'health' | 'group' | 'links' | 'change';

/** Request a client sends before it reads a frame (`GET` for the frame, `links` for the list of documentation pages). LabVIEW: enum of strings. */
export type Request = 'GET' | 'links';

/** Kind of a reference of a repository. LabVIEW: enum of strings. */
export type RefKind = 'branch' | 'commit' | 'pull request' | 'issue' | 'comment';

/** State of a lane of work (a coordinator session with one order). LabVIEW: enum of strings. */
export type LaneState = 'idle' | 'running' | 'waiting' | 'blocked' | 'done';

/** State of an order. LabVIEW: enum of strings. */
export type OrderState = 'open' | 'done' | 'withdrawn';

/** State of a record (a pull request or an issue) as GitHub states it. LabVIEW: enum of strings. */
export type RecordState = 'open' | 'merged' | 'closed';
