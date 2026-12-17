// The reading: what every technology shows (UI-REQ-001).

import type { Colour, State } from './vocabulary.ts';
import type { Age, Fact, Health, Line } from './value.ts';
import type { TimeStamp } from './time.ts';

/** The banner of the reading: the state, the reason in words, the time of the reading and the colour of the lamp. LabVIEW: cluster `Banner` (enum state, string why, string taken, enum lamp). */
export interface Banner {
  state: State;
  why: string;
  taken: TimeStamp;
  lamp: Colour;
}

/** One reading of the facts: the banner, the health row, every line of the block as sent, the parsed facts, the count of lines without the fact form, the age of the reading and whether it is stale (a stale reading keeps its rows, PAN-REQ-008). LabVIEW: cluster `Reading` (Banner cluster, Health cluster, array of Line cluster, array of Fact cluster, I32 malformed lines, Age cluster, boolean stale). */
export interface Reading {
  banner: Banner;
  health: Health;
  lines: Line[];
  facts: Fact[];
  malformedLines: number;
  age: Age;
  stale: boolean;
}
