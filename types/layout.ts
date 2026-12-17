// Layout of a screen: fixed positions, readable from three metres (PAN-REQ-006). Units: pixels at the reference scaling of 150 % (open point 4 of Ecosystem-UI-requirements).

import type { BlockKind, Colour } from './vocabulary.ts';

/** A rectangle on the screen: position of the top-left corner and size, in pixels. LabVIEW: cluster `Rect` (four I32). */
export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** A font: size in points, colour of the text and weight. LabVIEW: cluster `Font` (I32 points, enum colour, boolean bold). */
export interface Font {
  points: number;
  colour: Colour;
  bold: boolean;
}

/** One block of the layout: its kind, the group it shows ('' for a block that is not a group), its rectangle, its font and the number of rows it holds. LabVIEW: cluster `Block` (enum kind, string group, Rect cluster, Font cluster, I32 rows). */
export interface Block {
  kind: BlockKind;
  group: string;
  rect: Rect;
  font: Font;
  rows: number;
}
