// The parser of the frame into a Reading: one import for a client (`import { parseFrameText } from './src/index.ts'`).

export { FRAME_FORMAT, decodeFrame, frameText } from './format.ts';
export { dateOf, normalizeStamp, readingDate, secondsBetween, secondsOfDay, stampOf, timeOf } from './time.ts';
export type { SplitFact } from './parse.ts';
export { emptyChange, emptyFact, firstNumber, isStaleBody, joinWrapped, keyOf, parseBody, parseChange, parseEntry, parseFact, parseFrameText, parseHealth, parseLine, parseReading, splitFact, splitSegments, stateOf, tokensOf } from './parse.ts';
