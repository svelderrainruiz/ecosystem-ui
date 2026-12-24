# The task of NI Nigel: the LabVIEW UI of the package as a packed library

The operator's order of 24 December 2026: a LabVIEW-based UI as a LabVIEW Packed Project Library, instantiated through the
LabVIEW CLI after the user has signed in to the NI account, published with an NI Package whose version is stamped on a
LabVIEW indicator per SemVer 2.0.0. Nigel knows LabVIEW better than the author of the TypeScript package and is asked to
enforce the use of type definitions: the 41 type VIs of `labview/` are the only types of the UI, and Nigel is the one who
can hold the UI to them.

Context: open `labview/Ecosystem UI.lvproj` in LabVIEW 2026 Q3 or later. The folder holds the 41 type VIs (one per field
of a reading: `Age.vi`, `Banner.vi`, `Block.vi`, ... `Unit.vi`), the hand-written library `Ecosystem UI.lvlib` that lists
them, and the build specification `Ecosystem UI PPL` (packed library) whose four version numbers are stamped from the
release tag by the package (`src/stamp.ts`); `labview/builds/` is where the packed library lands.

Nigel, do the following in this order and keep every type of the panel a type definition:

1. Membership of the type VIs. Add the 41 type VIs to the library `Ecosystem UI.lvlib` (drag them onto the library in
   the Project Explorer) and save: LabVIEW writes the name of the library into every VI. Until this is done the packed
   library does not build (measured 24 December 2026: the LabVIEW CLI stops at the first member with error 56002 "An item
   with this path already exists in the project"); after it, `npm run publish-owners -- labview` exits 0.
2. The panel VI `Ecosystem UI.vi`, a member of the same library and its top-level VI: a front panel with one indicator
   per field of a reading, each indicator of the type of its type VI (a strict type definition; no new control type, no
   constant in place of a type), laid out for the reference screen of the TypeScript page (`README.md`, the section of
   the layout: banner, health row, one block per group of facts, the block of the change), and one string indicator
   `Version` that shows the version of the release. The panel reads the reading it is given (the frame text of a reading
   as one string, or a reading file) and shows the state of every field as a word beside its colour, as the TypeScript
   page does.
3. The version on the indicator. `Version` shows the SemVer 2.0.0 string of the release: the VI reads it from the file
   `VERSION` that the publication places next to `Ecosystem UI.lvlibp`, unless a command line argument carries it (the
   LabVIEW CLI passes the arguments of `RunVI` after the path of the VI; read them with the primitive of the
   Application Control palette that returns the command line arguments). The VI must run without a dialog and must
   return when the panel is closed, so that `LabVIEWCLI -OperationName RunVI -VIPath "<folder>\Ecosystem UI.lvlibp\Ecosystem UI.vi" <version>`
   instantiates it after the sign-in.
4. The package. Create in the project the build specification `Ecosystem UI Package` (a Package build specification built
   by Package Builder: the packed library under the destination LVAddons, the package name in lower case
   `ecosystem-ui`, the version of the package equal to the version of the release, the packed library and the file
   `VERSION` as its files). The workflow `publish-ppl.yml` builds it when the specification is in the project.

What is verified at the date of the order: the build specification `Ecosystem UI PPL` builds with the LabVIEW CLI (a
packed library of another library was built from the same project in 9 s); the stamp of the version by the package (58
tests). What Nigel confirms and records in the pull request of his work: the exact form of the path of the panel VI
inside the packed library for `RunVI`, the primitive that reads the command line arguments, the layout of the panel,
and the package build specification as LabVIEW writes it (the project file is saved by LabVIEW, which rewrites the
hand-written library and project in its own form: the stamp of the package reads the four `Bld_version.*` properties and
the name `Ecosystem UI PPL` of the build specification, nothing else of the file).
