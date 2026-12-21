# Working on MetrologicalCBOR.TS

This repository implements CBOR tag 44252. Read [CONTRIBUTING.md](CONTRIBUTING.md)
and the relevant rows of [docs/conformance.md](docs/conformance.md) before
changing behavior. Use [WORKPLAN.md](WORKPLAN.md) for design history and work
package references. Write code, comments, documentation and commit messages
in English. Follow `.editorconfig` and copy the Apache-2.0 header into new
source files.

## Find the right layer

- `src/cbor/` handles generic CBOR, deterministic encoding and decoder limits.
  Keep measurement semantics in `src/codec/`, which maps tag 44252 to the
  types and constructors in `src/model/`.
- `src/registry/units.json` is the source for standard units. Check changes
  against the specification, run `npm run generate:registry` and review the
  generated diff. Never hand-edit `units.generated.ts`. Add application
  units through `UnitRegistry.withPrivateUnits()`.
- `src/text/` implements [the text grammar](docs/text-format.md).
  Check both parsing and formatting, including prefix and symbol collisions.
- `src/json/` has separate JavaScript tree and JSON text APIs. Use
  `jsonTextToMcbor` when number tokens must retain precision and scale.
  Keep reading detection opt-in. Test both APIs where their contracts overlap.
- `src/index.ts` defines the package API. Use relative `.js` import specifiers
  and type-only imports where appropriate. Keep the runtime dependency-free
  and usable without Node globals. Cryptography belongs in the separate
  examples package or a consuming application.

## Preserve the measurement

- Use `bigint` mantissas and exact decimal arithmetic. Check bounds before
  expanding powers of ten or converting integers to `number`. Never round
  silently. Require explicit scale and rounding for derived uncertainty.
- Distinguish quantity equality from representation equality. Test `5` and
  `5.0`, absent and zero uncertainty, and numeric and symbolic units.
  A prefix applies to the whole unit product. Respect affine units.
- Keep strict decoding as the default for `decodeMetrologicalValue`. Test
  permissive normalization separately. Check canonical output and
  `{ units: 'preserve' }` against independently specified bytes.
- Verify signatures against the original bytes. Text and JSON omit a
  coverage factor equal to one, including `k=1.00`. Direct CBOR encoding
  retains an explicit factor. See `tests/support/after-text.ts`.
- Reject ambiguous or inexact input. Retain decoder budgets, duplicate-key
  checks and error codes. For a new error, update `src/errors.ts`, the
  relevant clause and Appendix A in `docs/conformance.md`.

## Verify changes

Use Node.js 24.11.0 or newer. CI tests Node.js 24 and 26. Install
with `npm ci` in a fresh checkout. Run commands from the repository root.

| Purpose | Command |
| --- | --- |
| Focused test, for example | `npm test -- tests/codec/rejection.test.ts` |
| Main check | `npm run verify` |
| Coverage or targeted fuzzing | `npm run test:coverage` or `npm run test:fuzz` |
| Check the generated registry | `npm run check:registry` |
| Inspect package contents after building | `npm pack --dry-run` |

`verify` checks the registry, types and lint, builds JS and declarations,
runs Vitest and generates TypeDoc. Run it before handing off code changes.
Build before running bundle tests on their own. They skip without `dist/`.
Do not edit generated output in `dist/`, `docs/api/` or `coverage/`.

- **Specification** — `npm run fetch:spec` installs the eight inputs pinned by
  `spec.lock.json` into ignored `spec/`. Use `npm run check:spec` offline.
  Only use `npm run update:spec -- <full-commit-sha>` for an intentional
  revision change. Review the lock diff and run `npm run check:consistency`.
  Run `verify`
  with the complete specification for conformance changes and keep a fresh
  checkout without it working. Report which inputs were present.
- **Conformance** — `npm run report:conformance` writes local evidence to
  `reports/conformance.json`. The protocol v1 command
  `npm run conformance -- --profile all result.json`
  records observations and input hashes. The comparison project evaluates
  them. [MCBORConformanceTests](https://github.com/Vanaheimr/MCBORConformanceTests) compares this library with
  [MetrologicalCBOR.NET](https://github.com/Vanaheimr/MetrologicalCBOR.NET) (C#),
  [MetrologicalCBOR.PY](https://github.com/Vanaheimr/MetrologicalCBOR.PY) (Python) and
  [MetrologicalCBOR.RS](https://github.com/Vanaheimr/MetrologicalCBOR.RS) (Rust). Keep result files out of commits.
- **Examples** — run `npm install` inside `examples/` for the optional dependency.
  From the root run `npm run build`, `npm run typecheck:examples` and
  `npm test -- tests/examples.test.ts` to exercise the signature example.
- **Regression tests** — add a minimal failing case and a positive control.
  Cite normative clauses in test names. Preserve golden vectors and fuzz
  acceptance floors. Record fast-check seed and path for failures.
  `MCBOR_PROPERTY_SEED` controls every suite. `MCBOR_PROPERTY_RUNS` scales
  ordinary properties. `MCBOR_FUZZ_RUNS` controls cases per fuzz property.
- **Handoff** — document public APIs and user-visible changes under
  `[Unreleased]` in [CHANGELOG.md](CHANGELOG.md). Report skipped checks.
  Follow [SECURITY.md](SECURITY.md) for private reporting and
  [docs/releasing.md](docs/releasing.md) for manual releases.
