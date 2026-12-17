// Time under the time rule: HH:MM:SS+HH:MM in every reading, a date when the day matters, UTC only in machine records.
// LabVIEW port (UI-REQ-007): a string formatted by one VI from a timestamp; the formats below are the contract.

/** A moment with its date: `YYYY-MM-DDTHH:MM:SS+HH:MM` (ISO 8601 with the offset, for example `2026-12-17T08:06:18+01:00`). LabVIEW: a string; the format is `%Y-%m-%dT%H:%M:%S` followed by the offset written as `+HH:MM`. */
export type TimeStamp = string;

/** A time of day with its offset: `HH:MM:SS+HH:MM` (for example `08:06:18+01:00`). LabVIEW: a string with the format `%H:%M:%S` followed by the offset. */
export type TimeOfDay = string;

/** A date: `YYYY-MM-DD`. LabVIEW: a string with the format `%Y-%m-%d`. */
export type Date = string;

/** The offset of a zone from UTC as the time rule writes it: `+HH:MM` or `-HH:MM`. LabVIEW: a string of six characters. */
export type Offset = string;
