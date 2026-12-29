# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

Until 1.0.0 the public API may change in minor releases. The one thing 1.0.0
was waiting on is done: IANA registered tag 44252 on 2026-08-19 — see
[WORKPLAN.md](https://github.com/Vanaheimr/MetrologicalCBOR.TS/blob/master/WORKPLAN.md), WP8.

## [Unreleased]

## [0.16.0] — 2026-12-29

### Changed

- `cbor.int()` and `cbor.tag()` require safe integers for JavaScript `number`
  arguments. Fractions, non-finite numbers and unsafe integers raise
  `CborError` with code `ERR_CBOR_UNENCODABLE`. Pass a bigint literal such
  as `9007199254740993n` or use `BigInt("9007199254740993")` to retain every digit.
- `cbor.isTagged()` returns `false` for unsafe or nonintegral numbers.

### Tests

- Check all 256 simple value codes, distinct map key types, duplicate byte
  keys in both encoding orders and integer and tag precision boundaries.

### Tooling

- Update `tsx` to 4.23.18.
- Type checking and declaration generation use TypeScript 7.1 through
  `@typescript/native`. TypeDoc and typescript-eslint 8.79 still require
  the TypeScript 6 compiler API.

## [0.15.0] — 2026-12-22

A minor, because the CommonJS build is gone. `import` is unaffected, and
`require()` keeps working on every supported Node.js version. Only code that
names `dist/index.cjs` or loads the package with a tool that cannot `require()`
an ES module has to change. The library itself is the one in 0.14.0: the same
input is accepted and the same output written.

### Changed

- **The package is ESM only.** `dist/index.cjs` is gone. Every supported
  Node.js version loads the ESM build with `require()`, and a project that used
  both builds had every class twice: a `CborError` thrown through
  `@vanaheimr/cose` was no `instanceof` the `CborError` it had required.
  TypeScript projects that compile to CommonJS need `module: node20` or
  `nodenext`. With `node16` and `node18` they failed with TS1479 before, too.

## [0.14.0] — 2026-12-22

A minor, because it needs Node.js 24.11.0 or newer and refuses input that
0.13.0 accepted: unsafe integers in the JavaScript tree APIs, ambiguous
private unit symbols, malformed unit factors and powers in text, and JSON
output beyond a limit. That limit closes a denial of service in
`mcborToJsonText`, so anyone converting CBOR they did not write should
update. The encoding of a reading and its canonical text are unchanged, and
signed records verify as before.

### Security

- **The output of a JSON conversion is bounded.** A decimal fraction of six
  bytes may denote a number with 65,536 digits, and the decoder limits do not
  see that: up to 0.13.0, 54 kB of CBOR ended `mcborToJsonText` in an untyped
  `RangeError` at the longest string V8 can hold, and 2.4 kB of positive
  exponents kept it busy for seconds. `maxOutputLength` now limits
  `mcborToJsonText` and `mcborToJson`, to 64 Mi characters by default, and
  exceeding it is `ERR_JSON_LIMIT_EXCEEDED`. Integers stated with a positive
  exponent are written without computing the power.

### Added

- Pinned the four specification documents and four vector suites in
  `spec.lock.json`. Added offline verification, staged downloads with rollback
  and explicit revision updates.
- Added `check:consistency` and `report:conformance` to trace matrix entries
  to source files, tests and normative vectors. Tag builds retain the JSON
  report and verify both a bare checkout and the pinned snapshot.
- Applied a shared replay seed to all fast-check suites, including corpus
  sampling. Nightly dependency discovery ignores the npm lockfile.

- `McborError` exposes the applicable specification and clause, CBOR path,
  JSON Pointer and source byte offset where available. `toJSON()` makes
  diagnostics serializable even for bigint tags and non-string map keys.
- `mcborToJson` and `mcborToJsonText` accept `strict` for both deterministic
  CBOR and canonical tag 44252 readings. Use `cbor.strict` to override the
  wire check independently. Both checks default to permissive.

### Fixed

- Private unit comparisons respect the registration that defines the unit,
  including in products. Reuse a registry or an extension for shared units.
- Private symbols and aliases must be unique after NFC normalization and
  cannot shadow prefixed units or contain text grammar separators.
- `jsonToCbor` and `jsonToMcbor` reject unsafe JavaScript integers with
  `ERR_JSON_PRECISION`. Pass original number tokens to `jsonTextToMcbor`.
- JSON conversion applies `cbor.strict` to readings when `strict` is absent.
  Supplying only decoder limits keeps both checks permissive. Indefinite
  arrays and maps respect depth and size limits. Individual string chunks
  count towards the item budget, including empty chunks.

- CBOR text keeps a leading U+FEFF, including in map keys, unit symbols and
  individual chunks of indefinite-length strings.
- Unit exponents require safe integer components before reduction. This
  prevents rounding an integer or rational power to a different exponent.
- Text parsing rejects empty factors and misplaced superscript signs.
  Automatic JSON reading detection leaves these strings as text.
- Model factories snapshot caller-owned data and freeze nested components.
  Reusing a factors array can no longer change an existing measurement.
- Decoded byte strings own their contents even when the input is a Node.js
  `Buffer`. Callers can reuse the input after `decode` or `decodeFirst`.

### Changed

- Reading CBOR and text takes about half as long again as in 0.13.0, a few
  microseconds per measurement: decoded items remember their byte offset for
  error reports, and model values are frozen.
- The specification is pinned to Whitepapers 0b39961. It now requires a CBOR
  round trip to keep the presence and the scale of an explicit coverage factor
  of one. The library already did, and a test and a matrix row now say so.
- Raised the minimum Node.js version to 24.11.0, dropping support for Node.js
  20 and 22. CI tests Node.js 24 and 26.
- Migrated property and fuzz tests to fast-check 5.0.1. Updated ESLint,
  typescript-eslint, @types/node, globals, tsx and the examples' @noble/curves.
- Updated the C# reference to the standalone [MetrologicalCBOR.NET](https://github.com/Vanaheimr/MetrologicalCBOR.NET)
  repository and added [MetrologicalCBOR.RS](https://github.com/Vanaheimr/MetrologicalCBOR.RS) to the list of implementations.

## [0.13.0] — 2026-12-13

A minor, for two reasons. It refuses input the version before it accepted:
JavaScript numbers that cannot be exact integers, and numbers of more than
1,000 mantissa digits in JSON. And its canonical text changes: a coverage
factor of one is no longer written. Callers passing large numbers should
build a `bigint` from the original decimal string, which keeps every digit;
`bigint` inputs are unaffected. The CBOR codec still keeps an explicit
`k=1.00` byte for byte, so signed records verify as before.

### Added

- **Benchmarks for the codec, the text grammar and JSON documents**
  (`npm run benchmark`), plus an optional differential test against the
  independent Python adapter (`npm run test:interop`).
- **A standalone conformance runner** (`npm run conformance`) that records
  the mCBOR and JSON annex profiles in conformance protocol v1, with the
  package, Node.js and protocol versions and the SHA-256 digests of its
  input files in order.

### Changed

- **A coverage factor of one is left out of the text and of JSON**, as
  metrological-text.md §2.5 asks ("`k` is written only when it is not 1").
  `(5 ±1) V, k=1.00` now formats as `(5 ±1) V`, and parsing `k=1` yields a
  value without a stated coverage factor; `k=2.00` keeps its scale.
  Decoding and encoding CBOR still preserve an explicit factor of one, so a
  trip through text or JSON is no longer byte-identical for such a record.
  Keep the original bytes to verify a signature. The C# implementation uses
  the same format.
- **`integer()` and `decimal()` refuse JavaScript numbers that are not safe
  integers** with `ERR_VALUE_INEXACT`. `integer(2 ** 53 + 1)` used to lose
  its last digit silently. Pass larger values as `bigint`.
- **Mantissa sizes are checked before any `bigint` is built**, in the
  decimal, text and JSON parsers. A JSON number may have at most 1,000
  mantissa digits, counting the zeros a positive exponent adds, and its
  error message quotes the number, shortened in the middle when it is long.
- **The default `maxBignumBytes` is 416** (from 128), so every 1,000-digit
  mantissa round-trips: ceil(1000 · log₂10 / 8) = 416. Set it to 128 for
  the previous limit.
- **Decoder limits must be non-negative safe integers**, checked before any
  byte is read; anything else throws a `RangeError`. A limit given as
  `undefined` takes its default, and keys that are not limits are ignored.

### Security

- **TypeDoc's build-only `minimatch` is 11.0.13**, through an `overrides`
  entry, for GHSA-g3hv-75wg-m249 and GHSA-c859-jr93-m5j4. typedoc 0.28.20
  still asks for `minimatch ^10` and calls `Minimatch.prototype.matchOne`,
  which minimatch 11 no longer has, whenever it descends into a
  subdirectory while expanding its entry points. Its entry point is now
  `scripts/typedoc/index.ts`, which re-exports `src/index.ts` from a
  directory without subdirectories, and a test keeps the two aligned. The
  nightly audit is plain `npm audit --audit-level=moderate` again, without
  exceptions, and reports nothing. Revisit the override when typedoc
  accepts minimatch 11 (TypeStrong/typedoc#3150). The package has no
  runtime dependencies, and its entry point is unchanged.
- **`cross-spawn` 7.1.2 in the lock file** (from 7.0.6), for
  GHSA-ghv9-86vm-4v8m (critical: command injection on Windows when spawning
  batch files), and **eslint's own `minimatch` 11.0.12** (from 11.0.9), for
  GHSA-3924-r96c-gp9w (low). Both come in only through eslint, inside the
  ranges it already asks for.

### Development

- **The development dependencies are on their newest releases that fit:**
  eslint 10.16.0, typescript-eslint 8.75.0, vitest and
  `@vitest/coverage-v8` 5.1.2, fast-check 4.11.0, globals 17.15.0 and
  `@types/node` 26.6.11; the examples take `@noble/curves` 2.5.0. TypeScript
  stays on 6: typescript-eslint 8.75.0 accepts nothing newer.
- **Dependabot opens pull requests for new releases** of the development
  tooling, the examples' `@noble/curves` and the GitHub Actions
  (`.github/dependabot.yml`). Ranges move only when a release lies outside
  them, and TypeScript 7 is held back for as long as typescript-eslint and
  typedoc do not accept it.
- **`tests/fuzz/text.test.ts` is text to Git again.** Its fuzz alphabet held
  a raw NUL byte, so Git took the file for binary, showed no diffs for it and
  left it out of the `.gitattributes` line-ending rule. The byte is now the
  escape `\0`; the alphabet is the same string as before.

## [0.12.0] — 2026-11-01

A minor, because it refuses something the version before it accepted: a
tag 1 outside the years 0001 to 9999, which 0.11.1 wrote in ISO 8601's
expanded form (`+010000-01-01…`) and the specification now requires a
converter to refuse. Inside the range nothing changes, and nothing else in
the library does either. The specification states the range since the same
day (metrological-text.md §3.1, seven vectors in its annex), and the C#
implementation refuses the same instants, so the two implementations agree on both
sides of each edge. The rest is development-side: the dependencies on their
newest releases that fit, and the one advisory that cannot be closed yet.

### Changed

- **The development dependencies are on their newest releases that fit.**
  `eslint` 10.14.0, `typescript-eslint` 8.72.1, `globals` 17.14.0,
  `@types/node` 26.6.6 and the transitive tree within its ranges; the
  examples take `@noble/curves` 2.4.0, and all four signatures over the worked
  record still verify with it. TypeScript stays on 6 for the reason it stayed
  there before: typescript-eslint 8.72.1 and typedoc 0.28.20 accept nothing
  newer.

  One advisory stays open on purpose. GHSA-g3hv-75wg-m249 (moderate, a
  denial of service in `minimatch` through amplified glob patterns) is fixed
  only in `minimatch` 11, and eslint, `@eslint/config-array`,
  typescript-estree and typedoc all ask for `^10` in their newest releases.
  Overriding to 11 was tried: eslint and the suite run, typedoc fails with
  `mini.matchOne is not a function`. The cause is the directory layout, not
  the configuration: minimatch 11 removed `matchOne`, and typedoc 0.28.20
  still calls it from the glob walk that expands `entryPoints` — but only
  when that walk descends into a subdirectory of `src/`. This repository
  has six; COSE.TS has none, which is why the same override holds there
  under an otherwise identical typedoc configuration, and an empty
  subdirectory added to its `src/` reproduces the failure exactly. The
  nightly audit therefore stays red until those packages move, which is
  what it is for. The globs it concerns are
  this repository's own configuration, and the package has no runtime
  dependencies.

### Fixed

- **A tag 1 outside the years 0001 to 9999 is refused instead of written in
  another form.** `mcborToJsonText` handed every instant JavaScript's `Date`
  can hold to `toISOString`, which writes the year 10000 as `+010000` and the
  years before 0000 with a sign and six digits — ISO 8601's expanded form, not
  the `YYYY-MM-DDThh:mm:ss.fffZ` metrological-text.md §3.1 prescribes. The C#
  implementation refused the same bytes, so the two implementations parted there, and
  nothing caught it because no vector covered it. The specification now names
  the range — 0001-01-01T00:00:00.000Z to 9999-12-31T23:59:59.999Z, where .NET's
  `DateTimeOffset` and Python's `datetime` also end — and requires a converter
  to refuse what lies outside, as `ERR_JSON_UNSUPPORTED` here. Seven vectors
  in the specification's annex carry both edges, for integers and floats.

## [0.11.1] — 2026-10-25

A patch: one conversion wrote the wrong millisecond and now writes the
right one. `mcborToJsonText` over a tag 1 that wraps a float is the only
output that changes, nothing is refused that was accepted, and the text keeps
its form. The specification states the rule since the same day
(metrological-text.md §3.1, with seven vectors in its annex), and the C#
implementation already followed it, so the two implementations now write the same text
for the same bytes. Everything else here is development-side — a toolchain on
current majors, three closed coverage gaps, two advisories — and reaches no
installer.

### Changed

- **The test and lint toolchain moved up, and one step of it closes an
  advisory.** `vitest` and `@vitest/coverage-v8` go to 4.1.11, the first
  release outside GHSA-82fw-gwwq-j7x9 — a path traversal through
  `@vitest/mocker`'s redirect mock, which the nightly dependency audit began
  failing on once the advisory was published. `eslint` 10.10.0,
  `typescript-eslint` 8.70.0, `globals` 17.12.0 and `tsx` 4.23.13 come along
  in the same pass. Every one of these is a development dependency: the
  published package has none at runtime, so nothing an installer receives
  changes, and neither does any behaviour of the library.

- **Coverage is complete again.** Three reachable branches had no test:
  `dist=t`, accepted as the short spelling of `student-t` since 0.10.0 and
  never once given; a simple value on the exact JSON text path, refused like
  `undefined` but only ever tested on the tree path; and `sameQuantity` on two
  Celsius readings across a prefix, which answers `false` exactly where
  `compareQuantity` refuses. Each has one now, and statements, branches,
  functions and lines read 100% under vitest 5.

- **The development toolchain is on current majors where it can be.**
  `vitest` and `@vitest/coverage-v8` move to 5, `tsup` to 9, the rest to
  their newest minors. tsup 9 brings esbuild 0.28.2, which closes the low
  GHSA-g7r4-m6w7-qqqr that tsup 8's `^0.27.0` had held open since September,
  and `markdown-it` under typedoc moves to 14.3.3 for GHSA-vfgh-jcmw-g37q and
  GHSA-gfr2-rv44-r23c; `npm audit` reports nothing at any level. TypeScript
  stays on 6: neither typescript-eslint 8.72 nor typedoc 0.28.20, both the
  newest releases, accepts 7 yet. The built bundle does not change.

- **`source-map-js` is on 1.2.2**, the first release outside
  GHSA-68fv-2mgg-jv7q, an event-loop denial of service through indexed
  source-map section offsets. It arrives twice, through `@vitest/coverage-v8`
  and through `tsup`, both development dependencies; the lock file moved and
  nothing else did.

- **The tarball test reads both shapes `npm pack --json` has had.** npm 12
  returns an object keyed by package name where npm 11 and earlier returned an
  array of reports, one per packed package. `tests/bundle.test.ts` took the
  first element of an array and so stopped parsing on npm 12, on a morning when
  the CI matrix — still on the older npm — was green on the same commit. It
  accepts either now, because the runners and a maintainer's machine will be on
  different npm versions for a while and both answers are correct.

### Fixed

- **A float epoch time is written as the millisecond it was written with.**
  `mcborToJsonText` turned tag 1 over a float into milliseconds by truncating
  `seconds × 1000`, and that product lands below the integer often enough to
  matter: `1075906714.949` came out as `.948`. Truncating the double
  exactly is no better, because `1724096411.001` *is* a double a little below
  `.001`, as is about every other value written with three decimals. The
  seconds are now rounded to the microsecond first and only the rest below the
  millisecond is cut, toward the past before the epoch as after it — the rule
  the C# implementation adopted on 2026-10-09, so that the two implementations write
  the same text for the same bytes. NaN and the infinities, which denote no
  instant, are refused with `ERR_JSON_UNSUPPORTED` instead of escaping as a
  `RangeError` from `BigInt`. An integer epoch time is unaffected.

## [0.11.0] — 2026-08-22

A minor, and for the same reason 0.10.0 was one: it refuses something the
version before it accepted. `readings` no longer guesses which JSON strings
are measurements, and a default that decided that on the caller's behalf is
exactly the kind of thing to change while 0.x still allows it.

It is also the release that carries the README to npm. The entry below said
the absolute links would reach the registry when the next version was cut —
this is that version, and the page npm renders changes with it.

### Changed

- **BREAKING: `readings` defaults to `'none'`.** The JSON-to-mCBOR conversion
  no longer guesses which strings are readings. A string stays a string until
  the caller says otherwise — `{ readings: 'auto' }` to try every string
  against the grammar, or a predicate to decide per path. The old default made
  the round trip work without configuration and put the risk on the party who
  had not chosen: a prose field holding `"1 h"` became a perfectly well-formed
  reading of something nobody measured, and nothing downstream could tell.
  Callers performing the conversion `metrological-text.md` Section 3 describes
  — including its own document vectors — now ask for it, which is visible in
  the source rather than implied by a default.

- **The worked signed example was regenerated.** Its payloads are now the
  deterministic encoding of themselves, so the maps read in sorted order
  rather than in reading order. The record is the same 713 bytes and every
  signature within it still verifies; what changed is that a receiver can
  decode it, encode it again and forward it without breaking the signatures —
  which is what the specification's Section 6 now says a signed document
  SHOULD allow. `tests/vectors/signed-example.ts`, the two examples that carry
  the record, and the fetched `spec/` copy follow.

- **The four unreachable branches are marked for the coverage tool as well.**
  They were annotated with the argument for their unreachability and left
  uncovered; they now carry `/* v8 ignore */` hints beside those arguments, so
  coverage reads 100% of statements, branches, functions and lines rather than
  99.9% with four defended exceptions a reader had to look up.

- **The README is written for a registry as well as for a repository.** Its
  links are absolute now, because a relative link that resolves on GitHub need
  not resolve on an npm page, and four of the nine targets —
  `CONTRIBUTING.md`, `SECURITY.md` and two files under `examples/` — are
  deliberately not in the published package at all. No code changed, and none
  of it could reach npm before a version was cut: npm renders the README of the
  tarball it was handed, so the page kept 0.10.0's own README until this
  release replaced it.

- **The workflows run on actions that themselves run on Node 24.** GitHub has
  deprecated Node 20 for actions and force-migrates the v4 generation of
  `checkout` and `setup-node` onto Node 24, annotating every run to say so.
  `actions/checkout`, `actions/setup-node` and `actions/upload-artifact` are on
  v7 now, the same majors the rest of Vanaheimr uses. Nothing but the numbers
  changed: `node-version`, `cache: npm` and the artifact upload are the plain
  form every major since has kept stable.

## [0.10.0] — 2026-08-21

**The first version published to npm**, on 2026-08-21 — by hand, with
multi-factor authentication and a maintainer at the keyboard; see
[docs/releasing.md](docs/releasing.md) for why that is not a workflow's to do.
Everything through 0.9.1 was tagged in this changelog and in the git history and
never left the repository.

A minor rather than a patch, and deliberately: the canonical text output changes
shape, and encodings that 0.9.x accepted are now refused. Under 0.x that is what
a minor number is for.

The [cross-implementation conformance suite](https://github.com/Vanaheimr/MCBORConformanceTests)
compared this library against the C# reference implementation and the
specification, and the specification decided every point on which the two
implementations disagreed. This release implements those decisions.

### Added

- **The exact JSON text path**: `mcborToJsonText` and `jsonTextToMcbor` /
  `jsonTextToCbor` convert between CBOR and JSON *text* with the digits as
  written, in both directions — integers of any size, decimal fractions with
  their scale (`4([-2, 1999])` ↔ `19.99`), floats written with their point
  (`1.0`), tag 1 as an ISO 8601 instant, tags 2/3/4/37 and the text tags per
  metrological-text.md §3.1. JavaScript's native JSON tree cannot carry any
  of that exactly (`JSON.parse` rounds `1.10` and 2^53+1 before a library
  sees a digit), so the tree-based `mcborToJson`/`jsonToMcbor` remain as the
  documented lossy convenience.
- `dist=t` is accepted for `dist=student-t` on input.
- **The specification's test vectors run as part of this suite.** The
  specification carries a machine-readable conformance annex
  (`test-vectors/`) now; `npm run fetch:spec` fetches it together with the
  documents, and `tests/spec-vectors.test.ts` executes every normative entry
  — golden encodings, must-reject inputs, text renderings and the exact JSON
  conversion. Like the other specification-bound suites it skips where the
  annex is absent.
- **A reproducer for a fault in the platform**, not in this library:
  `scripts/v8-json-key-repro.mjs` shows `JSON.parse` returning the wrong object
  key on Node 26.3.0. V8 caches an object's property keys against the keys of
  the object it parsed before; a key ending in an escaped backslash poisons
  that cache, and the next object with the same preceding key gets the poisoned
  key back in place of its own. Already reported as
  [nodejs/node#63785](https://github.com/nodejs/node/issues/63785) and forwarded
  to V8 as [issue 521080746](https://issues.chromium.org/issues/521080746); the
  narrowing this project added is in the script and in
  [WORKPLAN.md](https://github.com/Vanaheimr/MetrologicalCBOR.TS/blob/master/WORKPLAN.md), WP8. It is plain JavaScript with no imports,
  deliberately: nothing of this library is in it, which is the whole point.
  Nothing in `src/` calls `JSON.parse` either — the JSON *text* reader here is
  this project's own scanner — so the library is unaffected. This is what stood
  behind the property failure listed as unexplained under 0.9.1.
- A nightly job runs that reproducer on Node 20, 22, 24 and latest and
  **reports rather than fails**, there being nothing here to fix. It answers
  what one machine could not: which versions carry this, and when it stops.
- `MCBOR_PROPERTY_RUNS` scales the property suites for a campaign, as
  `MCBOR_FUZZ_RUNS` already scales the fuzz corpus. Together with the pinned
  seed it is what turned that fault from a ghost into an afternoon.

### Changed

- **Tag 44252 is registered with IANA**, assigned 2026-08-19. Everything that
  called it pending says so now. Section 8 of the specification quotes the
  entry as published rather than the request that was sent, and the two are not
  word for word: the registry reads *quantity **value** with unit of measure,
  SI prefix and **GUM** measurement uncertainty*. Both differences are
  improvements, and the registry is the authority for that line. No code
  changed — the number lives in one constant, `METROLOGICAL_VALUE_TAG`, and the
  contingency that constant existed for never arose. *(The copy of this file
  inside the 0.10.0 tarball still lists this under `[Unreleased]`: it was
  written a quarter of an hour before the version was cut, and the release
  contains it.)*
- **The canonical text output follows metrological-text.md**: integer unit
  exponents are written with a caret (`9.81 m·s^-2`; superscripts remain
  accepted input), the explicit scale is `×10^3` (superscript scale remains
  accepted input), the degrees of freedom are written `ν=` (`nu=` remains
  accepted, and is what the ASCII mode writes), and a dimensionless reading
  states the unit `1` (`42 1`) — a bare number is prose, not a reading, which
  also stops the JSON conversion from tagging every numeric string.
- **A decimal fraction's exponent is negative on the wire** (specification
  §3.1): the decoder rejects `4([0, 500])` and `4([2, 5])`, the encoder
  refuses models holding them, and scientific text input whose exponent
  leaves no decimal places denotes the integer it equals (`5.0e2 V` is
  `500 V`).
- A unit exponent of zero (`m^0`, `[[15, 0]]`) is rejected.
- A prefix no longer folds onto a symbol that carries a power: `km²` is
  rejected instead of being read as 10³ m².
- A bare space no longer separates the factors of a product: the space's one
  job is separating the number from its unit, and `5 m s` stays prose
  (metrological-text §2.6 — the last open tolerance question, decided).
  Whitespace *around* `·` and `*` remains tolerated.

### Removed

- **The release workflow, and the npm credential it would have needed.**
  `.github/workflows/release.yml` published on a tag with an automation token.
  An automation token is a bearer secret that bypasses two-factor
  authentication *by design* — which is what makes it work unattended and what
  makes it worth stealing; anything able to read the repository's secrets could
  have published, a compromised workflow or a build-time dependency included.
  `.github/workflows/tag.yml` replaces it with `contents: read`, no secrets and
  no ability to publish: it refuses a tag that disagrees with `package.json`,
  runs `npm run verify` twice — the second time on a bare clone, without the
  specification — and rehearses the tarball. The cost is npm **provenance**,
  which needs an OIDC token from a CI run and so cannot be had from a laptop;
  `provenance` is gone from `publishConfig` with it. The trade is argued in
  [docs/releasing.md](docs/releasing.md), which is also where to argue back if
  npm trusted publishing becomes available for this scope.

### Fixed

- The text parser enforces two rules its grammar already stated, found by the
  conformance suite: the space between the number and its unit is required
  (`5.0mA` is no longer read as a reading), and stating the same uncertainty
  extension twice (`k=2, k=3`) is an error instead of last-one-wins.
- **`assertStable` no longer calls a repeating failure a counterexample.** It
  reports that the failure repeated, and then says what that does and does not
  mean — a process that has fallen into a fault stays in it and repeats just as
  faithfully, so repetition is not proof that the input is the cause. The
  remedy is one line long, *replay the input in a fresh process*, and it was
  never printed. It is now. On a failure the round-trip property also asks the
  platform outright, and says `THE PLATFORM LOST IT` where `JSON.parse` did not
  return what `JSON.stringify` wrote.

## [0.9.1] — 2026-08-18

Documentation, examples and the release machinery (WP8). No API change: the
freeze declared in 0.9.0 holds.

### Added

- `examples/`: six runnable programs, each printing something a reader can check
  against the specification — a reading on the wire, a document through JSON, a
  calibration certificate, a foreign 713-byte signed record, a private-use unit,
  and the signatures over the worked example.
- **The signature example verifies all four signatures over the specification's
  worked record**, and does something stronger than verify: because the
  specification signs deterministically (RFC 6979), re-signing the
  `Sig_structure` this library builds reproduces the recorded signature byte for
  byte. A construction that differed by one byte could not. All three key
  identifiers are recomputed too, as RFC 9679 thumbprints over this library's
  own canonical encoding.
- `@noble/curves` for that one example, in `examples/package.json` rather than
  the library's own, so a root `npm ci` never installs a cryptography library to
  test a data format. Without it the example says so and exits cleanly.
- `tests/examples.test.ts` runs every example and checks its output.
  Documentation that is not executed rots, and a rotted example is the first
  thing a reader meets.
- `tests/bundle.test.ts` loads the built bundle in a context with **no Node
  globals at all** — no `process`, no `require`, no `Buffer` — which is a
  stricter environment than a browser, so "runs in a browser" stops being a
  claim. It also asserts what the published tarball contains.
- API documentation: `npm run docs:api` (typedoc), and a CI job that builds it.
- `docs/releasing.md`: what publishing takes and what 1.0.0 is waiting for.

### Fixed

- The build wrote the `sourceMappingURL` comment twice into every bundle, once
  itself and once through esbuild. `scripts/finish-build.ts` keeps one.
- The published package would have carried the generated API reference — 272
  files of HTML that belong on a website, tripling the tarball. The `files`
  manifest names `docs/*.md` now, and a test asserts no HTML is in it.
- `npm run verify` builds before it tests rather than after, because one test is
  about the build artefact and would otherwise have skipped in CI.
- Summaries for the nine option interfaces that had documented members and no
  documented whole.
- The root type check tried to check `examples/`, which imports a dependency the
  root package deliberately does not have — so `npm run verify` passed only on a
  machine that had run `npm install --prefix examples`, and failed everywhere
  else. The examples are a package of their own now, with their own
  `tsconfig.json` and `npm run typecheck:examples`, run by the CI job that
  installs them. Found by the release workflow on the first attempt, which is
  what a release workflow is for.
- `npm run verify` is now what CI runs, rather than a list of steps repeated in
  the workflow file beside it. Twice a check existed in one and not the other,
  and both times the gap was invisible until a release failed: the API
  documentation build was a CI step alone, so a README link added afterwards
  broke it where nobody was looking. The script is the definition now, and it
  builds the documentation too.
- A README link pointed at the `examples/` directory rather than at a file,
  which typedoc refuses to resolve.
- **`npm run verify` failed on a fresh clone.** The suites that compare against
  the specification are written to skip where the document is absent, and one of
  them read it while the suite was being *collected* — which happens even for a
  suite about to be skipped, so the guard suppressed the tests and the read
  threw first. It failed everywhere except a machine that already had a working
  copy lying about, which is how it survived to break two release attempts. A CI
  job now runs `verify` on a bare clone, deliberately without fetching the
  specification, so the promise the README makes is one something checks.

### Known — **since closed, see 0.10.0**

- One property in `tests/json/roundtrip.test.ts` has failed twice under load
  with a counterexample that does not reproduce — replaying it passes, and some
  two million further executions found nothing. The property is therefore not a
  function of its input, and the value the tool reports is not the cause. The
  three properties there now go through a helper that repeats the computation
  before reporting and says which of the two it is, so the next occurrence is
  diagnostic rather than misleading. **The fault is open**; see WORKPLAN.md,
  WP8, for what has been ruled out.

  *Closed on 2026-08-20, and the diagnosis above is half right. The property is
  a function of its input; the platform underneath it is not. V8 caches an
  object's property keys against the previous object's, and a key ending in an
  escaped backslash poisons that cache — reproduced with no library in sight by
  `scripts/v8-json-key-repro.mjs`, and already upstream as nodejs/node#63785.*

## [0.9.0] — 2026-08-18

**The API freeze.** Nothing new to do; everything that was here, held against
input designed to break it. `docs/conformance.md` maps every normative clause
of the specification to the code that enforces it and the test that proves it,
and a test keeps that document from drifting away from the code.

Two defects and one silent loss came out of the fuzzing, all three in code that
passed every test written for it. They are listed under *Fixed* below, and the
first of them is the one that mattered.

### Added

- Fuzz suites under `tests/fuzz` (WP7): golden vectors damaged one edit at a
  time, random bytes, text from the grammar's own alphabet, and generated JSON
  documents. Every input must produce a value or a typed `McborError`; a
  `RangeError`, a `TypeError` or anything else is re-thrown as the defect it
  is. `MCBOR_FUZZ_RUNS` sizes the corpus, and the nightly workflow runs two
  hundred thousand cases per property.
- Two of those suites measure how often the corpus is *accepted*. Every other
  property has the form "if it was accepted, then …" and would hold vacuously
  over a corpus that had stopped reaching the decoder, so a fuzzer gone quiet
  now fails instead of passing.
- Resource-bound tests for every field of `DecodeLimits`, each with the input
  that just exceeds it and the one that just does not, and each timed: nine
  bytes claiming 2^64−1 items must cost nine bytes to refuse.
- `docs/conformance.md`, and `tests/conformance.test.ts` to hold it to the
  code. Adding an error code without saying which clause it enforces now fails
  the build.
- `InvariantError`, deliberately not an `McborError`: the hierarchy says the
  input was wrong, and this says the library is. It replaces the `?? ''`
  fallbacks behind the text parser's mandatory capture groups — each of those
  was a silent wrong answer where the reasoning was mistaken, and a branch no
  test could ever reach.
- `npm run test:fuzz`, and `docs/` in the published package.

### Fixed

- **A rational unit exponent that is not in lowest terms was accepted by strict
  mode and silently reduced.** `[20, 2]` decoded and re-encoded as `10`, so a
  signed document changed its bytes on the way through — which is the one thing
  a strict decoder exists to prevent. It is now `ERR_UNIT_EXPONENT_NOT_REDUCED`
  in strict mode, and reduced as before in lenient mode, which is what the
  specification requires of a decoder. Found by the round-trip property, not by
  a hand-written case.
- **A JSON member named `__proto__` was lost, and could replace the prototype
  of the object it was converted into.** `mcborToJson` assigned member names,
  and assignment does not mean what it appears to for that one name: the member
  vanished, and a map under it became the returned object's prototype — an
  object reporting no keys while answering to the ones the document supplied.
  Members are now defined rather than assigned, which is what `JSON.parse`
  does.
- **A `Date` became `{}` instead of its instant.** `jsonToMcbor` now consults
  `toJSON`, once per value as the serialisation algorithm does, so a value
  converts to what `JSON.stringify` would have written. A timestamp is the
  commonest non-primitive in a measurement record.
- The error code for a value too large to hold as a number was
  `ERR_UNIT_EXPONENT_DENOMINATOR` wherever it was raised — including for an SI
  prefix and for a probability distribution, which sent the reader to the wrong
  clause. Each caller now states its own code.

### Changed

- `sameNumericValue` is removed. It was a one-line wrapper around
  `compareDecimal`, unused and untested; at an API freeze, speculative surface
  is surface that has to be kept.

### Coverage

99.8 % of statements and 99.5 % of branches, and **100 % of both in `src/codec`
and `src/text`**, which was the acceptance criterion for this work package.
Three branches in the whole library are unreachable by any input; each is a
guard whose removal would turn an impossible state into a silent wrong answer,
and each is named with its reason in `docs/conformance.md` rather than hidden
behind an ignore comment.

## [0.3.0] — 2026-08-18

Whole documents between CBOR and JSON, with every metrological value as one
string. This completes what the library set out to do: read and write mCBOR,
and carry it through JSON without losing a decimal place.

### Added

- `mcborToJson` and `jsonToMcbor`, and `jsonToCbor` for a document embedded in
  a larger one (WP6). A metrological value becomes a string; everything else
  takes the JSON form it ordinarily would.
- A stated round-trip guarantee: a document of readings, text, integers within
  ±(2^53 − 1), booleans, nulls, arrays and text-keyed maps comes back
  byte-identical. Byte strings, floats, dates and big integers are one-way,
  because JSON has no room for what made them what they were, and each is
  either an error or an option that says so.
- An integer beyond the safe range is refused rather than rounded
  (`ERR_JSON_PRECISION`). Nanosecond timestamps pass 2^53, so this is not an
  exotic case, and the nearest double is a different number.
- `readings` decides which JSON strings are metrological values: `'auto'`
  tries every candidate against the grammar, `'none'` tries none, and a
  predicate decides per path. The `'auto'` hazard — a prose field holding
  `"1 h"` becomes one hour — is documented and tested rather than hidden.

### Fixed

- The test timeout, which the default of five seconds made load-dependent. A
  property test running a hundred thousand cases takes seconds, and one that
  fails only on a busy machine reports a timeout with no counterexample, which
  reads exactly like a real defect.

## [0.2.0] — 2026-08-18

The text format: a reading as one line of text, and back again without losing
anything. `docs/text-format.md` is its grammar, frozen with this release.

### Added

- `formatMetrologicalValue` and `parseMetrologicalValue`, and the grammar they
  implement (WP5). Text is a second encoding of a reading rather than a
  rendering of one: what is written reads back to the same canonical bytes.
- The renderer checks its own output before folding a prefix into a symbol or
  writing a superscript, because both can spell a different unit. The centi-day
  would fold into `cd`, which is the candela, and the metre cubed would be
  written `m³`, which is the registered cubic metre. Both now take the
  unambiguous form instead.
- The parser resolves a token as a whole symbol before splitting a prefix off
  it, which is what makes `cd` the candela, `min` the minute and `das` a
  decasecond. Only the leading factor of a product may carry a prefix, since a
  prefix applies to the quantity as a whole.
- ASCII input and output throughout: `+/-`, `*`, `^2`, `x10^3`. Both spellings
  of micro and of the ohm are accepted on input.

### Changed

- An uncertainty no longer has a `form` to choose. A map holding nothing but a
  magnitude says exactly what a bare number says, and Section 6 does not allow
  one uncertainty two encodings, so the form follows from what is stated:
  `uncertaintyForm` derives it, the encoder follows it, and a strict decoder
  rejects the redundant map (`ERR_UNCERTAINTY_REDUNDANT_MAP`). The ambiguity
  surfaced because the text format could not express it.

## [0.1.0] — 2026-08-18

The first version that reads and writes CBOR tag 44252. All ten examples of
specification Section 5 encode and decode byte for byte, in both directions.

The text format and the document-level JSON conversion are not here yet; see
[WORKPLAN.md](https://github.com/Vanaheimr/MetrologicalCBOR.TS/blob/master/WORKPLAN.md), WP5 and WP6.

### Added

- A minimal, deterministic CBOR implementation (RFC 8949) under `src/cbor`:
  reader, deterministic writer, resource limits, diagnostic notation and a
  document walker (WP2). No runtime dependencies.
- The decoder has a strict mode, on by default, which requires the
  deterministic encoding of RFC 8949 Section 4.2.1 — shortest arguments,
  definite lengths, sorted and unique map keys, bignums only where a basic
  integer will not do, floats in the shortest width that preserves them — and
  a lenient mode that accepts and normalises those spellings while still
  rejecting anything malformed or over a limit.
- `encode` takes `mapKeys: 'preserve'` and `floats: 'preserve'` for
  re-serialising a document this library did not produce. A signed document
  whose maps are not sorted must keep the order it was signed in.
- Integers of any magnitude are one type: major types 0 and 1 and the bignum
  tags 2 and 3 all decode to a `bigint`, and the writer picks the preferred
  encoding for the magnitude. Nothing above the core has to care where the
  64-bit boundary falls, which matters because a metrological mantissa may
  cross it.
- Golden vectors from the worked example of the specification, extracted
  mechanically by `npm run extract:example` rather than transcribed.
- The domain model under `src/model` (WP3): exact decimal numbers, the 25 SI
  prefixes, unit references with rational exponents, GUM measurement
  uncertainty, and `MetrologicalValue` itself. Every normative requirement of
  specification Sections 3.1 to 3.4 is a typed error with a stable code and the
  clause it enforces.
- `divideDecimal` and `standardUncertainty` require the caller to state the
  scale and the rounding. Deriving `u = U / k` is a metrological decision, and
  a library that picked a precision for a measurement result would be asserting
  something the measurement does not say.
- `MetrologicalValue.compareQuantity` compares mantissa and total exponent, so
  `5.0 mA` and `0.005 A` compare equal while their encodings stay distinct. It
  refuses two different units, because the registry carries no conversion
  factors, and refuses an interval scale across two prefixes, because an offset
  rather than a factor separates those.
- The codec for tag 44252 (WP4): `decodeMetrologicalValue`,
  `encodeMetrologicalValue`, and the `…FromCbor` / `…ToCbor` pair for a reading
  embedded in a larger document.
- Decoding is strict by default and additionally rejects two spellings the
  specification does not bless, because Section 6 requires one encoding per
  reading and each of these would be a second: a single named unit written as a
  one-element product, and a prefix of 0 written where nothing follows it.
  Lenient mode reads both and normalises them.
- Encoding takes `units: 'preserve'` to reproduce a symbolic unit as it
  arrived. A symbolic unit is discouraged but legal, and a signature over one
  has to survive.
- A rational unit exponent is reduced on decoding, so `[2, 1]` is the integer
  exponent 2 and `[-2, 4]` is `[-1, 2]`.
- An uncertainty map holding a key this version of the specification does not
  define is rejected rather than ignored: an uncertainty only partly understood
  is not one to pass on as though it were understood entirely.

- Project scaffolding: Apache-2.0 license, tsup build (ESM + CJS + type
  declarations), Vitest, ESLint flat configuration, GitHub Actions workflows
  for CI, nightly runs and releases (WP0).
- The unit registry of specification Section 4: all 50 registered units with
  their symbols, aliases, SenML mappings and the affine marker, as the data
  file `src/registry/units.json` with generated TypeScript lookup tables (WP1).
- `UnitRegistry` with lookup by identification and by symbol, NFC normalisation
  of symbols, and registration of private-use identifications (32768..65535).
- `METROLOGICAL_VALUE_TAG`, the single place where the tag number 44252 lives.

### Fixed

- Specification errata: four prose passages in Section 4 of `spec/README.md`
  carried unit identifications from an earlier numbering that contradicted the
  registry table — the alias list, the SenML paragraph, the percent reference
  and the note on mass. Corrected against the table, which the byte-level
  examples of Section 5 confirm. A test now parses the specification and fails
  if data file and specification ever diverge again. The specification is a
  working copy and is not committed here, so that test skips where `spec/` is
  absent rather than failing.
