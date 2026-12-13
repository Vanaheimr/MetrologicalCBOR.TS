# Metrological CBOR for TypeScript

[![CI](https://github.com/Vanaheimr/MetrologicalCBOR.TS/actions/workflows/ci.yml/badge.svg)](https://github.com/Vanaheimr/MetrologicalCBOR.TS/actions/workflows/ci.yml)
[![Nightly](https://github.com/Vanaheimr/MetrologicalCBOR.TS/actions/workflows/nightly.yml/badge.svg)](https://github.com/Vanaheimr/MetrologicalCBOR.TS/actions/workflows/nightly.yml)
[![npm](https://img.shields.io/npm/v/@vanaheimr/metrological-cbor.svg)](https://www.npmjs.com/package/@vanaheimr/metrological-cbor)

A reference implementation of [Metrological CBOR (Tag 44252)](https://github.com/OpenChargingTechnology/Whitepapers/tree/master/MetrologicalCBOR) for TypeScript: a compact, signable binary representation of a measured physical quantity with unit of measure, SI prefix and GUM measurement uncertainty.

```
44252([4([-1, 50]), 4, -3])                     ->  5.0 mA

D9ACDC 84 C482211959D8 05 00 A201C482210C0202   -> (230.00 ±0.12) V, k=2	
```

A bare `230` is meaningless without "volt". A reading of `1.10 kWh` says more
than `1.1 kWh`, because the trailing zero states the resolution of the
measurement. And a value without a statement of uncertainty is, strictly
speaking, not a measurement result at all. Tag 44252 carries all three — unit,
exact decimal scale and GUM uncertainty — while a generic CBOR decoder that has
never heard of the tag still sees a well-formed array of standard numbers.


## Current Status

- IANA assigned [CBOR tag 44252](https://www.iana.org/assignments/cbor-tags) on 2026-08-19.
- [docs/conformance.md](https://github.com/Vanaheimr/MetrologicalCBOR.TS/blob/master/docs/conformance.md) maps every normative clause to the
code that enforces it and the test that proves it, and the four signatures over
the specification's worked record verify against bytes this library produced.
- [Cross-Implementation Conformance Test Suite](https://github.com/Vanaheimr/MCBORConformanceTests)
then compared this library against the [C# reference implementation](https://github.com/Vanaheimr/Styx/tree/master/Styx/Illias/CBOR), and the
[specification](https://github.com/OpenChargingTechnology/Whitepapers/tree/master/MetrologicalCBOR) decided every point on which the two disagreed.


## Installation

```bash
npm install @vanaheimr/metrological-cbor
```

Node 20 or newer. No runtime dependencies. ESM and CommonJS, with type
declarations.

## Reading and writing a metrological value

```ts
import { decodeMetrologicalValue, encodeMetrologicalValue,
         metrologicalValue, decimal, unitById, Units, SIPrefix,
         bytesToHex, hexToBytes } from '@vanaheimr/metrological-cbor';

// 5.0 mA — nine bytes on the wire
const reading = decodeMetrologicalValue(hexToBytes('D9ACDC83C4822018320422'));

reading.formatValue();     // '5.0'  — the trailing zero is the resolution
reading.prefix;            // -3
reading.unit;              // the ampere

bytesToHex(encodeMetrologicalValue(reading));   // back to the identical bytes
```

Writing one is the same in reverse:

```ts
const energy = metrologicalValue({
    value:  decimal(110, -2),       // 1.10, exactly
    unit:   unitById(Units.WattHour),
    prefix: SIPrefix.Kilo,
});

bytesToHex(encodeMetrologicalValue(energy));    // 'D9ACDC83C48221186E0203'
```

Decoding is strict by default: bytes that are not the encoding a conforming
encoder would have produced are rejected, which is what data that was signed
requires. `{ strict: false }` accepts those spellings and normalises them.
`{ units: 'preserve' }` on the way out reproduces a symbolic unit as it
arrived, so a signature over a document this library did not write survives.

## A whole document through JSON

```ts
import { mcborToJson, jsonToMcbor } from '@vanaheimr/metrological-cbor';

mcborToJson(meterReading);
// {
//   meter:       '1ISA0000000042',
//   transaction: 'a4f1c9e2',
//   context:     'Transaction.Begin',
//   time:        '2026-08-15T08:14:00Z',
//   energy:      '(1234.567 ±12.3) kWh, k=2, p=0.95, dist=normal'
// }
```

Each measurement becomes one string. The canonical text preserves the scale
of the reading and the uncertainty magnitude. Section 2.5 omits a coverage
factor equal to one, so `(5 ±1) V, k=1.00` becomes `(5 ±1) V`. A stated
`k=2.00` retains its scale. Direct CBOR decoding and encoding preserve an
explicit factor of one. A trip through text or JSON makes it implicit.
Keep the original bytes when verifying signatures.

What JSON cannot hold exactly is refused rather than rounded: an integer beyond
2^53 is an error, not the nearest double. Byte strings, floats and dates
convert one way, and say so.

For exact JSON number tokens use `jsonTextToMcbor`. Its limit is 1,000
mantissa digits, including trailing zeros and any zeros added when expanding
a positive exponent to an integer. Leading zeros do not consume this budget.
The adjusted decimal exponent must be between −65,536 and 65,536.
The CBOR reader accepts up to 416 bytes per bignum by default. Custom
decode limits must be non-negative safe integers.

**Which strings are readings is the caller's decision, and there is no default
guess.** `readings` defaults to `'none'`: a string stays a string. Turning a
prose field into a measurement is the failure nothing downstream can notice —
the result is a perfectly well-formed reading of something nobody measured — so
it is not something a caller gets without asking.

```ts
jsonToMcbor(json, { readings: 'auto' });                                  // try every string
jsonToMcbor(json, { readings: (text, path) => path.at(-1) === 'energy' }); // or decide per path
```

`'auto'` tries every string against the reading grammar, which is what recovers
a document nobody described and what the round trip above needs. Its hazard is
the documented one: a free-text field holding `"1 h"` becomes one hour. An
application with a schema should use the predicate.

## A reading as text

```ts
import { formatMetrologicalValue, parseMetrologicalValue } from '@vanaheimr/metrological-cbor';

formatMetrologicalValue(reading);            // '(230.00 ±0.12) V, k=2'
formatMetrologicalValue(reading, { ascii: true });  // '(230.00 +/-0.12) V, k=2'

parseMetrologicalValue('9.81 m·s⁻²');        // and 'm*s^-2'
```

This is a second encoding rather than a pretty-printing: what is written reads
back to the same bytes, which is what will let a whole document travel through
JSON with every measurement intact. The grammar is
[docs/text-format.md](https://github.com/Vanaheimr/MetrologicalCBOR.TS/blob/master/docs/text-format.md).

Two of its rules exist because a generated reading found them missing. A prefix
is folded into a symbol only where the result reads back as the same unit —
a centi-day would fold into `cd`, which is the candela — and a superscript is
only written where symbol and exponent do not together spell some other symbol:
the metre cubed is `m^3`, because `m³` is the registered cubic metre.

## What else works today

```ts
import { UnitRegistry, Units, METROLOGICAL_VALUE_TAG } from '@vanaheimr/metrological-cbor';

const registry = UnitRegistry.standard;

registry.byId(Units.Volt).symbol;     // 'V'
registry.bySymbol('Wh').id;           // 2
registry.bySymbol('Ohm').id;          // 14, via the alias
registry.bySymbol('Ω').id;       // 14, the OHM SIGN normalises onto U+03A9
registry.byId(Units.DegreeCelsius);   // affine: true

METROLOGICAL_VALUE_TAG;               // 44252
```

The CBOR core reads and writes the format the tag lives in:

```ts
import { decodeHex, encodeToHex, diagnostic, walk } from '@vanaheimr/metrological-cbor';

const reading = decodeHex('D9ACDC 83 C482201832 04 22');

diagnostic(reading);        // '44252([4([-1, 50]), 4, -3])'  — 5.0 mA
encodeToHex(reading);       // back to the identical bytes
```

Integers are integers whatever their magnitude — a bignum mantissa is a
`bigint`, not a lost decimal place — and the encoder is deterministic, so the
same value always produces the same bytes and therefore the same signature.
Decoding is strict by default: anything that is not the encoding a
deterministic encoder would have produced is rejected, which is what data that
was signed requires.

And the model expresses a reading, exactly:

```ts
import { metrologicalValue, decimal, integer, unitById, uncertainty,
         Units, SIPrefix, standardUncertainty } from '@vanaheimr/metrological-cbor';

// (230.00 ±0.12) V, k = 2 — a calibration certificate, as written
const voltage = metrologicalValue({
    value:       decimal(23000, -2),      // 230.00, and the trailing zeros are data
    unit:        unitById(Units.Volt),
    uncertainty: uncertainty({ magnitude: decimal(12, -2), coverageFactor: integer(2) }),
});

voltage.formatValue();                    // '230.00'
standardUncertainty(voltage.uncertainty!, { scale: 3, rounding: 'half-even' });  // 0.060
```

The magnitude stays as the certificate reported it, together with the coverage
factor it belongs to — it is never normalised to `u` behind your back. Deriving
`u = U / k` makes you state the scale and the rounding, because choosing a
precision for a measurement result is not the library's decision.

Lookups reject rather than guess, because a value silently attributed to the
wrong unit is worse than a decoding failure:

```ts
registry.byId(0);        // UnitError ERR_UNIT_ID_RESERVED
registry.byId(70000);    // UnitError ERR_UNIT_ID_OUT_OF_RANGE
registry.byId(45);       // UnitError ERR_UNIT_UNKNOWN
registry.tryById(45);    // undefined, where the caller prefers that
```

Registries are immutable, so an application registering a private-use unit
cannot change how unrelated code decodes the wire:

```ts
const extended = registry.withPrivateUnits({
    id:     40000,          // 32768..65535 is the private-use range
    symbol: 'flurbo',
    name:   'flurbo',
});
```

## Signing it

The library does no cryptography and never will. Signing belongs to COSE, and a
data format that also carried a crypto stack would be unusable as the leaf of
somebody else's schema. What the library does is produce the bytes a signature
is over, exactly — and [examples/06](https://github.com/Vanaheimr/MetrologicalCBOR.TS/blob/master/examples/06-verify-a-signed-record.ts)
checks that against the specification's own worked record:

```
station   ES256   verifies
          re-sign reproduces the recorded signature byte for byte

meter[0]  ESB256  verifies   (1234.567 ±12.3) kWh, k=2, p=0.95, dist=normal
meter[1]  ESB256  verifies   (1259.869 ±12.6) kWh, k=2, p=0.95, dist=normal

operator  ES384   verifies
```

The second line is the stronger claim. That record is signed deterministically
(RFC 6979), so a signature is a function of what it signs: re-signing the
`Sig_structure` this library builds reproduces the recorded signature byte for
byte, which a construction differing by one byte could not do.

## Examples

Six runnable programs, in [examples/](https://github.com/Vanaheimr/MetrologicalCBOR.TS/blob/master/examples/README.md):

```bash
npx tsx examples/01-a-reading.ts
```

They are tested by running them, because documentation that is not executed
rots.

## Two commitments

Two design commitments run through all of it:

- **No binary floating point.** An IEEE 754 double can represent neither `0.1`
  exactly nor a decimal scale at all. Mantissas are `bigint`, formatting and
  parsing are exact string arithmetic, and a linter rule keeps it that way.
- **The written representation is data.** `4([-1, 50])` and `5` denote the same
  quantity but different measurement resolutions, and both survive a
  decode/encode round trip unchanged.

## The unit registry

50 units, transcribed from Section 4 of the specification. The single-byte
identifications 1..23 are allocated by frequency rather than by taxonomy — the
watt-hour is 2 and the candela is 25 — because those 23 places are the scarcest
thing the registry has to give away, and the cost is paid once per value
transmitted, forever.

`src/registry/units.json` is the single source of truth;
`src/registry/units.generated.ts` is produced from it and never edited by hand.
`tests/registry/specification.test.ts` parses the specification document itself
and compares it with the registry in both directions — table rows, alias list,
affine marker, SenML mappings and the unit-factor examples — so the two cannot
silently drift apart.

## Working on it

```bash
git clone https://github.com/Vanaheimr/MetrologicalCBOR.TS.git
cd MetrologicalCBOR.TS && npm ci && npm run verify
```

`verify` is the one definition of what is checked — registry, types, lint,
build, tests, API documentation — and it is what CI runs, so a green run on
your machine means the same thing as a green run there.

The fuzz suites take an environment variable, because a pull request and a
nightly run can afford different things:

```bash
MCBOR_FUZZ_RUNS=200000 npm run test:fuzz
```

Two hundred thousand cases per property is the nightly figure. What survived it,
and where every normative requirement of the specification went, is in
[docs/conformance.md](https://github.com/Vanaheimr/MetrologicalCBOR.TS/blob/master/docs/conformance.md).

Dependabot opens the pull requests for new releases of what the work rests
on — daily for the development tooling, in one, and weekly for the examples'
`@noble/curves` and for the GitHub Actions — so that each arrives through CI
like any other change. The library itself has no runtime dependency for it to
update.

The specification lives in
[its own repository](https://github.com/OpenChargingTechnology/Whitepapers/tree/master/MetrologicalCBOR)
and is not committed here — `npm run fetch:spec` retrieves it, and the suites
that compare against it skip rather than fail where it is absent.

### Recording conformance results

The development runner works independently of the COSE library. After
`npm run fetch:spec`, select one of the local annex profiles.

```sh
npm run conformance -- --profile mcbor values-result.json
npm run conformance -- --profile json documents-result.json
npm run conformance -- --profile all annex-result.json
```

The mCBOR profile covers values and invalid values. The JSON profile covers
documents and JSON-to-CBOR conversion. For explicitly pinned input files use
`npm run conformance -- --protocol 1 result.json path/to/values.json`.
The runner records observations, the package, Node.js and protocol versions and
SHA-256 digests of the input files in order. The comparison project supplies
additional suites, exchanges results with C# and Python and evaluates conformance.

### Performance and independent verification

Run `npm run benchmark` to build the bundle and measure the library in
process. The fixtures cover energy readings, uncertainty, products of
units, a 1,000-digit mantissa and JSON arrays of 1,000 and 100,000 readings.
Each operation gets one warm-up batch and seven timed batches. The report
in `benchmarks/results.json` contains per-operation sample times, median,
nearest-rank p95, readings per second, peak process RSS and raw and gzipped
ES module sizes. The operations use the TypeScript source. RSS includes the
runtime and fixtures. Use `npm run benchmark -- --quick` for a smaller run.

When the independent Python adapter is available, run
`npm run test:interop -- ../../runners/python/runner.py` from this checkout.
It generates 96 readings and checks both readers' exact bytes and text,
including integer boundaries and large decimal scales. The parent comparison
project runs this check automatically. Python is optional for standalone
library development and is never imported by the runtime library.

Further reading, all of it in the repository:
[the conformance matrix](https://github.com/Vanaheimr/MetrologicalCBOR.TS/blob/master/docs/conformance.md),
[the text grammar](https://github.com/Vanaheimr/MetrologicalCBOR.TS/blob/master/docs/text-format.md),
[what a release takes](https://github.com/Vanaheimr/MetrologicalCBOR.TS/blob/master/docs/releasing.md),
[the rules that are not negotiable](https://github.com/Vanaheimr/MetrologicalCBOR.TS/blob/master/CONTRIBUTING.md),
and [what counts as a vulnerability](https://github.com/Vanaheimr/MetrologicalCBOR.TS/blob/master/SECURITY.md)
in a library that parses signed, legally relevant measurement data.


## Publishing

```
# After merging the version bump and changelog for 0.13.0 into master
git tag -s v0.13.0 -m "v0.13.0"
git push origin master v0.13.0
git push git1 master v0.13.0
git push git2 master v0.13.0

npm run verify
npm pack --dry-run
npm pack
npm login
npm whoami
npm publish
```


## Related

- [MetrologicalCBOR.PY](https://github.com/Vanaheimr/MetrologicalCBOR.PY) implements the measurement and JSON profiles in Python.

- IANA [CBOR tag 44252](https://www.iana.org/assignments/cbor-tags) assignment
- The official [Metrological CBOR Specification](https://github.com/OpenChargingTechnology/Whitepapers/tree/master/MetrologicalCBOR) on GitHub.
- [C# reference implementation](https://github.com/Vanaheimr/Styx/tree/master/Styx/Illias/CBOR) of the Metrological CBOR specification.
- [Cross-Implementation Conformance Test Suite](https://github.com/Vanaheimr/MCBORConformanceTests)
- [RFC 8949](https://www.rfc-editor.org/rfc/rfc8949) CBOR specification
- [RFC 9052](https://www.rfc-editor.org/rfc/rfc9052) COSE specification for signing the result
- [SI Digital Framework](https://si-digital-framework.org) Digital references for FAIR measurement data
- [Guide to the Expression of Uncertainty in Measurement](https://www.bipm.org/en/committees/jc/jcgm/publications) (GUM, JCGM 100:2008)
- [ChargyCore.TS](https://github.com/OpenChargingCloud/ChargyCore.TS) transparency software for e-mobility charging processes using this software library

## License

[Apache License 2.0](https://github.com/Vanaheimr/MetrologicalCBOR.TS/blob/master/LICENSE) and [NOTICE](https://github.com/Vanaheimr/MetrologicalCBOR.TS/blob/master/NOTICE).

Copyright 2026 GraphDefined GmbH
