// The frame on the wire between the gateway and a client, and its constants.

import type { Request, State } from './vocabulary.ts';
import type { TimeOfDay } from './time.ts';

/** The body of a frame decoded in its four parts: the state line, the reason, the time of the reading and the block (one row per line). LabVIEW: cluster `FrameBody` (enum state, string why, string reading taken, string block). */
export interface FrameBody {
  state: State;
  why: string;
  readingTaken: TimeOfDay;
  block: string;
}

/** A frame as sent: the request the client made, the fixed size in bytes, the length of the body (the first four digits of the frame) and the body itself; the rest of the frame is space padding. LabVIEW: cluster `EncodedFrame` (enum request, I32 bytes, I32 body length, string body). */
export interface EncodedFrame {
  request: Request;
  bytes: number;
  bodyLength: number;
  body: string;
}

/** The constants of the format as data: the frame size, the digits of the length line, the longest fact row before the gateway wraps it, and the two intervals of the gateway (seconds between two runs, and the age after which a reading is stale). LabVIEW: cluster `FrameFormat` (five I32). */
export interface FrameFormat {
  bytes: number;
  lengthDigits: number;
  factColumns: number;
  refreshSeconds: number;
  freshSeconds: number;
}
