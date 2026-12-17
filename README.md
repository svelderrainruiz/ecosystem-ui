# ecosystem-ui: the type set and the parser of the official UI

Phase 1 of the official UI of ecosystem (wiki: `Ecosystem-UI-requirements`, UI-REQ-001 to UI-REQ-008): TypeScript only. This repository holds the datatypes, one reference reading, the parser of the frame into a `Reading` (phase 1b) and their checks. The LabVIEW side of phase 2 lives in `labview/`: one type VI per type, named by the type (the route decision of 17 December 2026, UI-REQ-007); a `.ctl` is made from a type VI's control when that route opens.

## What is here

| File | Content |
| --- | --- |
| `types/vocabulary.ts` | 12 enums: the words of every value (state, colour, unit, limit kind, line kind, block kind, request, reference kind, lane state, order state, record state) |
| `types/time.ts` | 4 string types under the time rule: `TimeStamp` (`YYYY-MM-DDTHH:MM:SS+HH:MM`), `TimeOfDay` (`HH:MM:SS+HH:MM`), `Date`, `Offset` |
| `types/value.ts` | 10 records from one number to one row: `Quantity`, `Read<T>`, `Limit`, `Entry`, `Age`, `Fact`, `ChangeEntry`, `Change`, `Health`, `Line` |
| `types/reading.ts` | `Banner`, `Reading`: what every technology shows |
| `types/frame.ts` | `FrameBody`, `EncodedFrame`, `FrameFormat`: the frame on the wire and its constants |
| `types/links.ts` | `Page`, `Links`: the documentation pages of the blocks |
| `types/layout.ts` | `Rect`, `Font`, `Block`: the layout of a screen in pixels |
| `types/ecosystem.ts` | `Repository`, `Ref`, `Record`, `Lane`, `Order`, `Handoff`: the objects of ecosystem beyond the facts (draft, open point 3) |
| `types/index.ts` | every type from one entry, plus the two concrete `Read` forms: `ReadFact`, `ReadChange` |
| `examples/reference-reading.ts` | a reading filled with the values of a frame of the status panel of 17 December 2026, 08:09:33+01:00 (the names of the host are replaced: runner `host-a`, disk `disk-0001`) |
| `src/page.ts` | the page of a `Reading`: the layout of the blocks in pixels at 150 % (`layoutOf`) and the HTML document (`renderPage`), every state written as a word |
| `src/page-cli.ts` | writes the page of a reading: `npm run page -- <frame file>` parses the frame text of the gateway and gives `out/page.html`; without a file, the page of the example reading is written |
| `test/page.test.ts` | the six cases of the page: a row per fact with its state word, blocks on the screen without overlap, a reading larger than the screen keeps its blocks apart and its rows, a stale reading keeps its rows, a change that was not read shows its reason, escaped text |
| `src/format.ts` | `FRAME_FORMAT` (8192 bytes, 4 digits, 210 columns, 15 s refresh, 30 s fresh), `frameText`, `decodeFrame`: the frame on the wire |
| `src/time.ts` | the time rule as functions: `secondsOfDay`, `timeOf`, `dateOf`, `stampOf`, `secondsBetween`, `readingDate`, `normalizeStamp` |
| `src/parse.ts` | the parser: `splitFact`, `parseBody`, `parseLine`, `parseEntry`, `parseFact`, `parseHealth`, `parseChange`, `parseReading`, `parseFrameText` |
| `src/index.ts` | one import for a client |
| `test/parse.test.ts` | the 11 cases of `npm test`; case i builds its frame with `frameText` (the live frame of the panel holds host facts and stays in the private repository) |
| `src/types-report.ts` | the report of the type VIs: `parseReport`, `loadTypes` (the shapes read from `types/index.ts` by the TypeScript compiler), `checkReport` (the listing against the types and, with `--vi`, against the saved files); `npm run types-report -- <report> [--vi <folder>]` |
| `labview/*.vi` | the type VIs, one per type, named by the type (39 files, LabVIEW 2026): `Quantity.vi` (a cluster control `Quantity`), the twelve enums `State.vi` to `RecordState.vi`, the four string types `TimeStamp.vi`, `TimeOfDay.vi`, `Date.vi`, `Offset.vi` (one control each, labelled by the type) and the clusters `Limit.vi` to `Order.vi` (one cluster control each, the fields in the order of the type); `Banner`, `EncodedFrame`, `Reading` and `Handoff` have no type VI: the first three were withdrawn on 17 December 2026 and `Handoff.vi` was not built (the section "The report of the type VIs" says why) |
| `labview/type-report.txt` | the listing of the type VIs, one block per type: 32 blocks as LabVIEW's Nigel agent gave them (read from the saved files, transcribed without change) and the seven blocks of `Font` to `Order`, written by the lead from the type texts on the operator's word of 17 December 2026, each checked against its saved file by the file check |
| `test/types-report.test.ts` | the 15 cases of the report of the type VIs in `npm test`; case a reads the 39 type VIs of `labview/`; `test/fixtures/Reading-extra-field.vi` is the first `Reading.vi` of 17 December 2026 (refused by the file check: a label twice), `test/fixtures/Banner-wrong-item-order.vi` its first `Banner.vi` (its colour ring in the wrong order) and `test/fixtures/Reading-listing.txt` the listing of the corrected `Reading.vi` |

44 named types: 12 enums, 4 string types and 28 record forms (26 declared records, one of them the generic `Read<T>`, plus its two concrete aliases `ReadFact` and `ReadChange`).

## Portability rules (UI-REQ-004)

Every type is one of: `string`, `boolean`, `number` (a field is a 64-bit real `DBL` or a 32-bit integer `I32` as its comment says), an enum (a union of string literals), a record of named required fields, or an array of one element type. No optional field, no `null`, `any` or `unknown`, no union other than an enum, no map with variable keys, no function in a data type, no generic beyond `ReadFact` and `ReadChange`.

Two forms of absence (UI-REQ-005): a value that was to be read and was not is a `Read` record (`read` false, the default value, the reason); a rule that does not apply is the enum member `none` (a `Limit` of kind `none`).

## LabVIEW mapping (UI-REQ-007: one `.ctl` per type, named by the TypeScript type)

The names of the column `.ctl` name are the type names. Until the `.ctl` route opens, each type is a type VI of the same name in `labview/` (the route decision of 17 December 2026, wiki `Ecosystem-UI-requirements`); `labview/Quantity.vi` is the first, a LabVIEW 2026 file built by LabVIEW's Nigel agent to the type text of `types/value.ts` (one cluster control `Quantity`); the four string types of `types/time.ts` (`TimeStamp.vi`, `TimeOfDay.vi`, `Date.vi`, `Offset.vi`) followed on 17 December 2026, one string control each, then the twelve enums of `types/vocabulary.ts` (`State.vi`, `StateWord.vi`, `Colour.vi`, `Unit.vi`, `LimitKind.vi`, `LineKind.vi`, `BlockKind.vi`, `Request.vi`, `RefKind.vi`, `LaneState.vi`, `OrderState.vi`, `RecordState.vi`; one enum control each, the items in the literal's order), then the first six clusters of `types/value.ts` (`Limit.vi`, `Age.vi`, `ChangeEntry.vi`, `Change.vi`, `Entry.vi`, `Fact.vi`; one cluster control each, the fields in the order of the type; `Change.vi` and `Fact.vi` hold an array of a cluster), then four more (`ReadFact.vi`, `ReadChange.vi`, `Health.vi`, `Line.vi`; `Health.vi` and `Line.vi` hold the fields of a listed type as a nested cluster), then eight more (`Banner.vi`, `FrameBody.vi`, `EncodedFrame.vi`, `FrameFormat.vi`, `Page.vi`, `Links.vi`, `Rect.vi`, `Reading.vi`; one cluster control each; `Links.vi` and `Reading.vi` hold arrays of clusters, and `Reading.vi` the clusters `Banner`, `Health` and `Age` inside). The first `Reading.vi` of 17 December 2026 had one field too many (a `reason` string inside the cluster of an entry, where `ChangeEntry` has three strings); the listing found it: its block held two `reason` rows between the rows `after` and `lines` of an entry (in the row form of the listing the fields of a nested cluster follow the field that holds it, so the block of a correct file holds one `reason` row after `after`, the reason of the change, and one after the fact of a line), the VI was built again and saved under its name, and its listing is the block `Reading` of the report; the file of the fault is kept as `test/fixtures/Reading-extra-field.vi` and is refused by the file check (`reason` found 2 times between `after` and `lines`). The VIs are binary files; `.gitattributes` marks `*.vi` binary. The listing of each VI's fields against its TypeScript type is the report of the section "The report of the type VIs" below (`labview/type-report.txt`, checked by `npm run types-report`).


Then seven more (`Font.vi`, `Block.vi`, `Repository.vi`, `Ref.vi`, `Record.vi`, `Lane.vi`, `Order.vi`; one cluster control each, the fields in the order of the type), built by the agent and saved by the lead as the ones before (17 December 2026, 14:50:59 to 14:53:49+01:00). Their listing, and `Handoff.vi`, could not be asked of the agent: it reached its weekly limit of code generation on 17 December 2026 (the limit resets on Monday 21 December 2026). On the operator's word of 17 December 2026, 14:59:21+01:00, the lead wrote the listing of the seven saved VIs from the type texts (the row form of the section below, one block per type, `Font` to `Order`); the file check finds every label and item of these seven blocks in the saved files, in the listing's order. This is a weaker evidence than the agent's listing: the rows are the type's own, and the check proves their presence and their order in the file, not LabVIEW's reading of the file.

The VIs `Banner.vi`, `EncodedFrame.vi` and `Reading.vi` of the batch before were withdrawn from the type VIs on 17 December 2026: their nested rings hold their items in the order of the compiler's union (`green, amber, red, off` for the colour of a banner, `links, GET` for a request), not in the order of the literal (`off, green, amber, red`; `GET, links`), and the file check of the day, which did not read the order of an enum's items in the file, had accepted them (the corrected check names 9 rows of the three files). A file known to differ from its type is not published as a type VI: the first `Banner.vi` is kept as `test/fixtures/Banner-wrong-item-order.vi` and the listing of the corrected `Reading.vi` as `test/fixtures/Reading-listing.txt`; the three files are removed from `labview/` and their blocks from the report. The route to give the four types their VI again: the agent builds the three VIs with the items in the literal's order after its reset, or the items are reordered by hand in LabVIEW's ring editor, and `Handoff.vi` is built then too.
| TypeScript type | LabVIEW form | `.ctl` name | Requirement | System requirement |
| --- | --- | --- | --- | --- |
| `State`, `StateWord`, `Colour`, `Unit`, `LimitKind`, `LineKind`, `BlockKind`, `Request`, `RefKind`, `LaneState`, `OrderState`, `RecordState` | enum of strings (the literal is the wire value) | `State.ctl` ... `RecordState.ctl` | UI-REQ-003 | none on main |
| `TimeStamp`, `TimeOfDay`, `Date`, `Offset` | string in the fixed format (one format VI per type) | `TimeStamp.ctl` ... `Offset.ctl` | UI-REQ-003 | none on main |
| `Quantity` | cluster: DBL value, `Unit` enum, string text | `Quantity.ctl` | UI-REQ-003, UI-REQ-005 | none on main |
| `Limit` | cluster: `LimitKind` enum, DBL value, `Unit` enum, `State` enum (broken state) | `Limit.ctl` | UI-REQ-003 | none on main |
| `Entry` | cluster: string key, `Quantity`, `Limit` | `Entry.ctl` | UI-REQ-003 | none on main |
| `Age` | cluster: I32 seconds, I32 limit seconds, `State` enum | `Age.ctl` | PAN-REQ-008 | SYS-REQ-053 |
| `Fact` | cluster: string group, string name, string description, array of `Entry`, `State` enum, `TimeStamp` string, `Age` | `Fact.ctl` | UI-REQ-003 | none on main |
| `ChangeEntry` | cluster: three strings | `ChangeEntry.ctl` | PAN-REQ-008 | SYS-REQ-053 |
| `Change` | cluster: `TimeStamp` string, I32 watched, I32 changed, array of `ChangeEntry` | `Change.ctl` | PAN-REQ-008 | SYS-REQ-053 |
| `ReadFact` | cluster: boolean read, `Fact`, string reason | `ReadFact.ctl` | UI-REQ-005 | none on main |
| `ReadChange` | cluster: boolean read, `Change`, string reason | `ReadChange.ctl` | UI-REQ-005 | none on main |
| `Health` | cluster: I32 groups read, I32 groups total, DBL seconds, I32 exit code, `ReadChange` | `Health.ctl` | UI-REQ-006 | none on main |
| `Line` | cluster: `LineKind` enum, string text, `ReadFact` | `Line.ctl` | UI-REQ-006 | none on main |
| `Banner` | cluster: `State` enum, string why, `TimeStamp` string, `Colour` enum | `Banner.ctl` | PAN-REQ-001 | SYS-REQ-053, SYS-REQ-054 |
| `Reading` | cluster: `Banner`, `Health`, array of `Line`, array of `Fact`, I32 malformed lines, `Age`, boolean stale | `Reading.ctl` | UI-REQ-001, UI-REQ-003 (no parent on main) | SYS-REQ-054, SYS-REQ-055 |
| `FrameBody` | cluster: `State` enum, string why, `TimeOfDay` string, string block | `FrameBody.ctl` | UI-REQ-006 | none on main |
| `EncodedFrame` | cluster: `Request` enum, I32 bytes, I32 body length, string body | `EncodedFrame.ctl` | UI-REQ-006 | none on main |
| `FrameFormat` | cluster: five I32 (bytes, length digits, fact columns, refresh seconds, fresh seconds) | `FrameFormat.ctl` | UI-REQ-006 | none on main |
| `Page` | cluster: string name, string address, string group, boolean published, `TimeStamp` string | `Page.ctl` | PAN-REQ-007 | SYS-REQ-022, SYS-REQ-023 |
| `Links` | cluster: array of `Page`, I32 answered, I32 total | `Links.ctl` | PAN-REQ-007 | SYS-REQ-022, SYS-REQ-023 |
| `Rect` | cluster: four I32 (x, y, width, height) | `Rect.ctl` | PAN-REQ-006 | none on main |
| `Font` | cluster: I32 points, `Colour` enum, boolean bold | `Font.ctl` | PAN-REQ-006 | none on main |
| `Block` | cluster: `BlockKind` enum, string group, `Rect`, `Font`, I32 rows | `Block.ctl` | PAN-REQ-006 | none on main |
| `Repository` | cluster: string owner, string name | `Repository.ctl` | UI-REQ-003 (open point 3) | none on main |
| `Ref` | cluster: `RefKind` enum, I32 number, string name, string commit | `Ref.ctl` | UI-REQ-003 (open point 3) | none on main |
| `Record` | cluster: `Repository`, I32 number, string title, `RecordState` enum, string head, `TimeStamp` string | `Record.ctl` | UI-REQ-003 (open point 3) | none on main |
| `Lane` | cluster: string id, string title, string model, string session, `LaneState` enum, `TimeStamp` string | `Lane.ctl` | UI-REQ-003 (open point 3) | none on main |
| `Order` | cluster: string id, string from, string to, string subject, string authority, `TimeStamp` string, `OrderState` enum | `Order.ctl` | UI-REQ-003 (open point 3) | none on main |
| `Handoff` | cluster: I32 issue, I64 comment identifier, I32 build, `TimeStamp` string, `Lane` | `Handoff.ctl` | UI-REQ-003 (open point 3) | none on main |
The two last columns link each type to the software requirement it serves and to that requirement's parent in the system requirements (the trace on the wiki pages `Ecosystem-UI-requirements` and `Status-panel-requirements`, 17 December 2026). "None on main" marks a requirement without a parent among the 78 rows on main; for each of them a new system requirement is proposed on the wiki page `Ecosystem-UI-requirements` (rows P1, P2, P4), for the operator's decision, and is not named here until it exists. The types do not change with these columns.

## The frame and the set (UI-REQ-006)

The frame is unchanged (8192 bytes, four digits of length, the body, space padding). The body's four header lines map to `FrameBody`; the block's rows map line by line:

| Row of the block | Type |
| --- | --- |
| `group \| name (description): key value unit; key value unit; state` | `Fact` (one `Entry` per "key value unit" pair) |
| `facts read N of M groups \| S seconds \| facts script exit N \| change: ...` | `Health` |
| a line without the fact form | `Line` of kind `plain`; counted in `Reading.malformedLines` when it holds a ` \| ` (an empty name), kept and not counted otherwise (the caption line of the developer block) |
| the stale banner of a reading older than 30 seconds | `Reading` with `stale` true and every row kept (PAN-REQ-008) |

Groups seen in the frames of the status panel: `workstation`, `developer`, `ecosystem`, `records`, `orders`, `machine`, `models`, `docs` (the group is a `string`; an enum is open point 1).

## Type-check (UI-REQ-008)

```
git clone https://github.com/svelderrainruiz/ecosystem-ui.git
cd ecosystem-ui
npm install --ignore-scripts      # once: installs the two development dependencies, typescript and @types/node (the test file's imports of node:test)
npm run typecheck                  # tsc --noEmit -p tsconfig.json, strict; exit 0 = the types, the example, the parser and the tests agree
npm test                          # node --test "test/*.test.ts"; exit 0 = the 32 cases pass (11 of the parser, 6 of the page, 15 of the report of the type VIs)
```

Needs Node.js and npm only (TypeScript 5.9.3 and the Node type declarations, installed inside this directory; `node_modules` is ignored by git). Node.js 24 runs the `.ts` files directly, so every import carries the `.ts` extension (`allowImportingTsExtensions`). Measured 17 December 2026: type-check exit 0 with 9 type files, the example, 4 source files and the test file; `npm test` exit 0 with 11 of 11 cases before the page and the report of the type VIs and 30 of 30 with the 35 type VIs of the batch before and 32 of 32 with the 39 type VIs; a wrong state literal (`'X'`) is rejected (`TS2322`).

## The parser (phase 1b, UI-REQ-006)

`parseFrameText(frame, now)` turns the frame as the gateway sends it (8192 bytes) into a `Reading`; `parseReading(parseBody(body), now)` starts from the body. `now` is a `TimeStamp` (`YYYY-MM-DDTHH:MM:SS+HH:MM`): the frame carries the time of day of the reading only, so `now` gives its date (a reading whose time of day is later than the time of `now` belongs to the day before) and its age in seconds.

### Rules shared with the gateway (`EcosystemDxGateway`, `tools/ecosystem-dx-gui/gateway/Program.cs` in the private repository ecosystem-ops)

| Rule | Function | Twin in the gateway |
| --- | --- | --- |
| `group \| name (description): value` or `group \| name: value`; null when the line has no fact form | `splitFact` | `Reading.SplitFact` |
| a row is a fact when the split gives a name and a value; the health row is kind `health`; any other row is kind `plain` with its reason | `parseLine` | `Reading.FromScriptOutput` |
| a line with a ` \| ` that is neither the health row nor a fact is kept and counted (`malformedLines`); a line without any ` \| ` is kept and not counted | `parseReading` | `Reading.FromScriptOutput` |
| a row longer than 210 characters continues on a line indented by four spaces; the parser joins the parts with one space | `joinWrapped` | `Reading.AppendWrapped` |
| the body is four lines (state, why, `reading taken HH:MM:SS+HH:MM`) then the block, one row per line | `parseBody` | `Program.Frame` |
| a stale reading: the why starts with `the reading is stale: N s old, older than M s`; every row is kept; the age is N seconds against M, state `A` | `parseReading` | `ReadingCache.Frame` |
| the length line (four digits), the body and the space padding | `frameText`, `decodeFrame` | `Program.Frame` |

### Rules of the parser itself (open point 6)

- A value is split on `;` outside parentheses (a parenthesis may hold its own: `(5 %; limit 90 %)`). The last segment that starts with `green`, `amber` or `red` is the fact's state; a value without a state word has the state `N` (not read, or not stated).
- An entry per value segment other than the state segment: the last segment of a value that states a state (`; green`, `; amber (older than 26 h)`) is the fact's state, not an entry (open point 7, fixed 17 December 2026). A segment's key is the last purely alphabetic word that is not a unit (`57.2 GiB free` gives `free`), else the first lower-case word of a segment of several words (`load 0.41` gives `load`), else '' (the segment is one quantity: `53 degC`). Its value is the first number written as a word (never a digit inside a word such as `Data1`, `word0` or `2026-12-17`), 0 when there is none; its unit is the unit word after the number (`%` is `percent`); a number with a letter attached (`476.9G`) has the unit `none`. The text of the segment is always kept.
- A limit stated in the text (`limit 85`, `limit 90 %`) is a ceiling (`kind` `maximum`, the broken state `A`); the frame never states a floor. A segment without a limit has the limit of kind `none`.
- The health row is `facts read N of M groups \| S seconds \| facts script exit N \| change: ...` (the gateway always writes the exit code). The change line has the forms of the facts script `dx-status.ps1` (ecosystem-ops): no change (with the time of the previous run), `N changed:` followed by `group \| name: before -> after` entries joined by ` ; `, a first run, or a history not written; the last two are `read` false with the text as the reason.
- Not ported: the banner's decision (the gateway's `Decide`); the parser reads the state and the why that the gateway states.

### The cases (`test/parse.test.ts`)

| Case | What it proves |
| --- | --- |
| a to f | the gateway's six regression cases (`tools/ecosystem-dx-gui/tests/Program.cs`): the name without a description keeps its last character; a runner fact not read gives `R`; a line without fact form is kept and counted; the frame has its length line, body and padding; a stale reading keeps its rows; the health row carries the exit code and the change line once |
| g | the value segments: key, number, unit, limit, state |
| h | a wrapped row is one fact |
| i | a frame of the panel's form built by `frameText` (8192 bytes, 9 rows, 7 facts, 0 malformed lines, 6 of 6 groups, 5 seconds, exit 0, banner `A`): the length line and the padding, the entries, the age against `now`, and the date across midnight |
| k | the state segment of a value is not an entry (open point 7): `; green` gives the state, a value of one state word has no entry, a value without a state word keeps every segment |
| j | the time helpers, including the 20 seconds around midnight |

Measured 17 December 2026: 11 of 11 cases pass (exit 0); with the name cut of `splitFact` reverted (the fault fixed in the gateway by 6aac416), 5 cases fail (exit 1).

## Source and differences

This public repository is the home of the type set and the parser. The rest of the status panel (the gateway `EcosystemDxGateway`, the facts script `dx-status.ps1`, the LabVIEW panel and the frame of the live panel) stays in the private repository ecosystem-ops, where the same package lives as `tools/ecosystem-ui` and where every change is made first. Three differences between the two copies: the example names a runner `host-a` and a disk `disk-0001` in place of the names of the host; case i of the tests builds its frame with `frameText` in place of the frame of the live panel (it holds host facts); the pages named `PAN-REQ-...` are on the private wiki.

## The report of the type VIs (UI-REQ-007)

A type VI is accepted when a listing of its front panel, given by LabVIEW, equals its TypeScript type field by field. `labview/type-report.txt` holds that listing: one block per type (`type|<name>` to `end`), the control of the front panel (`control|<label>|<data type>`), the fields of its clusters in order (`field|<label>|<data type>`; the fields of a nested cluster follow the row of their parent) and the items of its enums in order (`item|<text>`, after the row of their field). The data types are LabVIEW's own words: `DBL`, `I32`, `I64`, `String`, `Boolean`, `Enum`, `Cluster`, `Array of <type>`.

The listing of a VI is LabVIEW's reading of the saved file (LabVIEW's Nigel agent reads the file from disk and lists the controls; the rows are transcribed without change); the VI is committed beside the listing, so the listing can be checked against the file itself. For the seven VIs of `Font` to `Order` the listing was written by the lead from the type texts, on the operator's word of 17 December 2026, 14:59:21+01:00, because the agent had reached its weekly limit: the file check finds every row of these seven blocks in the saved files, in order, which proves the presence and the order of the type's names in each file and not LabVIEW's reading of the data types. The script derives the expected listing from `types/index.ts` with the TypeScript compiler, so no field, item or data type is written a second time by hand; the number fields that are integers follow the LabVIEW column of the mapping table above (`I32`, except `Handoff.comment` in `I64`), keyed by the name of the declaration that declares the field's own type, read from the declaration and not from the compiler's type objects (an interface by its name; a type literal by the alias that holds it, so an alias of an alias ends at the first name and a record behind a generic form keeps the name of its declaration, `Wrap.seconds` for a field of `Wrap<T>`), so that a cluster nested in another type keeps its integers (the `age` of a `Fact` holds the two I32 fields of `Age`); a field of another type with the same name is not that key (`seconds` of `Health` stays `DBL`); a record written inline has no declaration name: its fields carry their path as their key in the shape (so a report or a test can name them), but the integer table is not read for a field whose record has no declaration (a record written inline, a class instance, a type the compiler builds from another form such as `Pick` or a conditional type), so such a field is `DBL`, whatever a table says (a record that holds an integer takes a declaration); the name reaches a record through an alias chain, as an interface and at any depth (measured 17 December 2026 on a program written for the test: the same `I32` behind two aliases and three records deep); every other number is `DBL`, and a listing that gives another data type for it is named as a difference of the report, never passed silently. The items of an enum are read from the text of its literal, in its order: the compiler's union type orders its members by their internal ids (the order in which each string was first created in the program), which differs from the literal's order when two enums share a string (`Colour` after `StateWord`: the union reads green, amber, red, off; the listing reads off, green, amber, red). The order of the union is not used: the listing is compared with the literal's items row by row, so a member the reader of the literal lost or doubled is a difference of the report.

The key of a field `seconds`, by the declaration of its record:

| The record is declared by | The key of its field `seconds` |
| --- | --- |
| `type Age = { seconds: number }` | `Age.seconds` |
| `interface Face { seconds: number }` | `Face.seconds` |
| `type Wrap<T> = { seconds: number }`, used as `Wrap<Age>` | `Wrap.seconds` |
| `type Outer = { inline: { seconds: number } }` | `Outer.inline.seconds`: the record is written inline, so it has no declaration name; the integer table is not read for its fields, so the field is `DBL` |
| `type Picked = Pick<Inner, 'seconds'>`, used as the type of a property | no name: a mapped type carries no declaration name of the type set (the declaration the compiler attaches to this one is the mapped type of the library's alias `Pick`, and the alias that holds it does not name the record), so the integer table is not read and the field is `DBL`; a class instance and the result of a conditional type behave the same (case l of the tests) |

```
npm run types-report -- labview/type-report.txt --vi labview   # exit 0 = every listed type equals its TypeScript type and its saved VI file
```

Without `--vi <folder>` the check stops at the types. With it, every label and item of a listing must also be found in the saved VI file of its type, in listing order. The VI format is not published by NI, so this is a presence check of the names, not a parse of the data types; the data types are LabVIEW's own reading. Its rules and limits, measured on the LabVIEW 2026 file of `Quantity.vi` (4448 bytes, three zlib blocks):

- The file is read only when its header is `RSRC` (bytes 0 to 3) and its signature is `LVINLBVW` (bytes 8 to 15); otherwise the file is refused (`not a LabVIEW VI file`) and the type counts as different. A file with the signature and no zlib block is refused too (`no compressed block`), never read as empty.
- A block starts where the zlib header check of RFC 1950 passes (method 8, window at most 32 KiB, no dictionary, the check sum of the two header bytes) and the block inflates without error; the scan continues after the block's last byte (the count of bytes the inflater reports as consumed, checked by inflating the prefix of that length and the prefix of one byte less; otherwise the shortest prefix of the file that inflates to the block's bytes, found by halving the length), and ends with the Adler-32 check sum of its inflated bytes (RFC 1950), so the block is one whole stream and the compressed bytes of a block are never read as a header; a stream with a wrong check sum is not a block. The blocks stay apart: a row is searched in every block of the file in file order, each from the position after the last row found in that block.
- A name of one character must stand as a length-prefixed string (one length byte, then the character), so `s` is not read inside `units` or inside binary data. A name of two or three characters stands in that form or as a whole word on both sides (the byte before it and the byte after it are not a letter, a digit or an underscore), and of the two forms the earliest is taken: measured on `Age.vi` on 17 December 2026, LabVIEW stores a label of three or four characters without a length byte (`Age`, `Date`) and one of five or more characters with one (`Limit`), and the only length-prefixed copy of a label follows the names of its fields in the last block, where it would break the listing order. The earliest is taken because a later copy can be another text: on `Limit.vi` the item `GB` stands as a length-prefixed string and, seventeen bytes later, as a whole word inside `GB/s`; taken first, it left the four items after the Unit not found (4 differences). A longer name is found as itself. In every form the byte before the name and the byte after it are not a letter, a digit or an underscore: a name is a whole word, never the start nor the end of a longer one (`unit` is not found inside `units`, `name` not inside `username`; measured on 17 December 2026, the rule on both sides leaves the report of the 39 type VIs at 0 differences). A ring is read in one block, the block where its first item is found, and each item of it after the one before it, in that block, so the order of the items is read in the file. The first item of a ring is looked for like a label: in every block of the file in file order, each from the position after the last row found in that block (measured on the 39 type VIs of 17 December 2026: every ring stands in the block that holds its label, after it); the block where it is found is the block of the ring, its position moves after that item, and an item found in another block is not read in its place. So a ring stored in a later block than its label is read in order there, and a ring in another order than its literal is refused in whichever block it stands. This rule found the three files withdrawn above.
- The label of a control or of a field must also be the only occurrence of its text between the rows before and after it, in the block where the three rows are found; a second occurrence is a label the listing does not name (`field reason: found 2 times between field after and field lines in ...Reading.vi`). Measured on 17 December 2026: the first `Reading.vi` of the day passed the check of the order alone with a `reason` string inside the cluster of an entry (the file held `reason` twice between `after` and `lines`, its rows were found in order), and the 39 type VIs hold every label once between its neighbours (0 differences); the text of an enum item may stand twice in a correct file (on the 39 files: 334 item rows, the text of 72 of them stands twice between its neighbours), so the rule reads labels, not items. The window is the span between the neighbouring rows, and the count reads, beyond it, only the byte at its end that decides whether a name ending there is whole (a name that runs past it, or that the byte there makes the start of a longer one, is not counted): its cost is the length of that span (the widest on the 39 files: 2808 bytes), and the whole check of the 39 files took 42 milliseconds on the workstation that built them. The first and the last row of a listing have no window, so their text is not counted.
- The rules were measured on LabVIEW 2026 files only (`Quantity.vi`, `Age.vi`, `Block.vi`): a file of another form is named as a difference, never passed. The check reads the presence and the order of the names in the file; it does not read a data type from the file (the data types of a listing are LabVIEW's reading, or the type's text for the seven blocks written by the lead).

Each difference is printed with its row (`Quantity: row 2: expected field value DBL, the report says field value I32`). `test/types-report.test.ts` holds the fifteen cases: the listing of the 39 type VIs (the seven type VIs of `Font` to `Order` named in its summary), a label that stands twice between its neighbouring rows refused (a file built for the case; the first `Reading.vi` of 17 December 2026, kept as `test/fixtures/Reading-extra-field.vi`, refused with `reason` found 2 times) against their types and their saved files, the items of an enum in the order of its literal, a type of the shape of an enum whose declaration is not a literal union refused with its name, the listing derived from a type, the differences named row by row with the exit codes of the command (0 without a difference, 1 with one, 2 on wrong arguments: a second positional argument, `--vi` without a folder, twice, or followed by another option; a report file that cannot be read, a `--vi` folder that is not a folder), the command run from another working directory, the grammar of the report, the integer rule (with the keys of a nested integer field, of a record reached through an alias chain and three records deep, an interface merged from two declarations, a record behind a generic form used directly as the type of a property, and a key built from the path of a record without a declaration, which reaches no field), the agreement of the table of the integer fields with the type set (every key names a number field; the three DBL fields are of named types, so no record written inline holds a number field), the file check on a file of the measured form (two blocks, a false zlib header, bytes without a zlib header), a nested type, the rule for whole words and the blocks read apart (a file without the header or without a block is refused), and the position per block with the rule of a ring (files built for the case: one with two blocks; the ring in a later block than its label, read in order, after the other names of that block, and refused with the four items of the ring named when it stands before them; the same ring in another order than its literal (`green, amber, red, off`) and the first item of a ring in the first block with the rest in a second one, both refused with the rows out of order named; the first item of the ring in a later block only, read there in order; a ring read in a later block followed by a ring read in the block of its label, and a ring in an earlier block than its label, read there in order after the rows found there; the first `Banner.vi` of 17 December 2026, kept as `test/fixtures/Banner-wrong-item-order.vi`, refused with the listing of the type and passed with the order of its file).

## Open points (wiki: `Ecosystem-UI-requirements`)

1. Group names as a `string` (the draft) or an enum.
2. The LabVIEW form of a time stamp: a string in the fixed format (the draft) or a LabVIEW timestamp.
3. The fields of `Repository`, `Ref`, `Record`, `Lane`, `Order` and `Handoff` against the live records.
4. The units of the layout: physical pixels at the 150 % scaling (the draft) or logical units.
5. Phase 1b: the parser of the frame into a `Reading` is done (17 December 2026); the page and the banner decision (the gateway's `Decide`) are open.
6. The parser's own rules (above): the key of an entry, a stated limit as a ceiling, the state `N` of a value without a state word.
7. The state segment of a value as an entry (a defect found and fixed 17 December 2026): an entry is a value segment other than the state segment; the state segment gives the state of the fact only (case k).

## The page (phase 1, item 5 of the lead's plan, 17 December 2026)

`npm run page -- <frame file>` parses the frame text of the gateway into a reading (`src/parse.ts`) and writes `out/page.html`; without a file, the page of the example reading is written. The layout (`layoutOf`) places the banner, the health row, one block per group of the facts (stacked in four columns) and the block of the change at fixed positions in pixels on the reference screen of 2560 x 1440 pixels at the scaling of 150 % (open point 4, decided 2026-12-17). Every state is written as a word beside its colour (green, amber, red, not read), so the page reads without colour alone; a stale reading keeps every row and says so in its banner. The block of the change holds its entries, or its reason when the change was not read (UI-REQ-005). The six cases of `test/page.test.ts` run with `npm test`.
