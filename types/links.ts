// Documentation links: one public page per block (PAN-REQ-007).

import type { TimeStamp } from './time.ts';

/** One page of the documentation of a block. LabVIEW: cluster `Page` (string name, string address, string group, boolean published, string checked). */
export interface Page {
  name: string;
  url: string;
  group: string;
  published: boolean;
  checked: TimeStamp;
}

/** The list of pages and its count: pages answered (published) of the total proposed. LabVIEW: cluster `Links` (array of Page cluster, I32 answered, I32 total). */
export interface Links {
  pages: Page[];
  answered: number;
  total: number;
}
