// The frame on the wire, encoded and decoded the way the gateway does it (Program.Frame): four digits of the body length,
// a new line, the body, then space padding up to the fixed size.

import type { EncodedFrame, FrameFormat, Request } from '../types/index.ts';

/** The constants of today's frame: the gateway's `--frame` size, the digits of the length line, the wrap width of a fact row (FactColumns), and the gateway's two intervals. */
export const FRAME_FORMAT: FrameFormat = { bytes: 8192, lengthDigits: 4, factColumns: 210, refreshSeconds: 15, freshSeconds: 30 };

/** The text of a frame for a body: the length line, the body and the padding (the body is cut to the frame size less the length line when it is too long). */
export function frameText(body: string, bytes: number = FRAME_FORMAT.bytes): string {
  const room = bytes - FRAME_FORMAT.lengthDigits - 1;
  const b = body.length > room ? body.slice(0, room) : body;
  return String(b.length).padStart(FRAME_FORMAT.lengthDigits, '0') + '\n' + b + ' '.repeat(bytes - FRAME_FORMAT.lengthDigits - 1 - b.length);
}

/** A frame as read: the request, the size, the length line and the body (the padding is dropped). */
export function decodeFrame(text: string, request: Request = 'GET'): EncodedFrame {
  const bodyLength = Number(text.slice(0, FRAME_FORMAT.lengthDigits));
  return { request, bytes: text.length, bodyLength, body: text.slice(FRAME_FORMAT.lengthDigits + 1, FRAME_FORMAT.lengthDigits + 1 + bodyLength) };
}
