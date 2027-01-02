/*
 * Copyright (c) 2026-2027 GraphDefined GmbH <achim.friedland@graphdefined.com>
 * This file is part of Metrological CBOR <https://github.com/Vanaheimr/MetrologicalCBOR.TS>
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

/**
 * The text parser against text it was not written for.
 *
 * It has a wider attack surface than the binary decoder, because a string is
 * the shape data arrives in from a form, a spreadsheet, a log line or a URL,
 * and because a text grammar has ambiguities a byte format does not. The
 * contract is the same one: a reading, or a typed refusal, and nothing else.
 *
 * The dangerous outcome here is not a crash, it is a *quiet* one — text that
 * parses to a different quantity than it says. `230 V` read as 230 millivolts
 * would pass every test that only checks for the absence of an exception, so
 * the property below re-renders whatever was parsed and demands the two agree.
 */

import { seeded } from '../support/stability.js';
import * as fc from 'fast-check';
import { describe, expect, it }  from 'vitest';

import { bytesToHex }            from '../../src/cbor/hex.js';
import { encodeMetrologicalValue } from '../../src/codec/index.js';
import { formatMetrologicalValue, parseMetrologicalValue } from '../../src/text/index.js';
import { FUZZ_RUNS }             from './corpus.js';
import { outcome }               from '../support/errors.js';


/** Every character the grammar gives a meaning to, and a few next to them. */
const ALPHABET = [
    ...'0123456789',
    ...'+-.,eE',
    ...'()/^*·× ',
    ...'±', ...'+/-',
    ...'kmMGµμnpc',
    ...'VAWhsmgKΩ°',
    ...'⁰¹²³⁴⁵⁶⁷⁸⁹⁻⁺',
    ...'k=p=dist=nu=',
    ...'normal',
    ...'\0\t\n ',
];


/**
 * Text assembled from the grammar's own alphabet.
 *
 * Uniform random strings almost never look like a reading, so they exercise the
 * first character of the number and nothing after it. Drawing from the alphabet
 * the format actually uses produces input that gets several tokens in before it
 * goes wrong, which is where a parser confuses one thing for another.
 */
const grammarSoup = fc.array(fc.constantFrom(...ALPHABET), { maxLength: 40 }).map(chars => chars.join(''));


/**
 * The renderings the format itself produces, as text.
 *
 * The binary seeds of `corpus.ts` written out, plus the shapes only the text
 * form has: an affine unit, a percentage, a factor of ten.
 */
const RENDERED: readonly string[] = [
    '5 V',
    '230 V',
    '5.0 mA',
    '1.10 kWh',
    '(5.00 ±0.2) mA',
    '(5 ±0.5) V',
    '9.81 m·s⁻²',
    '(230.00 ±0.12) V, k=2',
    '(1234.567 ±12.3) kWh, k=2, p=0.95, dist=normal',
    '3 V·Hz^-1/2',
    '5×10³ A',
    '20 °C',
    '99.5 %',
];


describe('the parser, against text from its own alphabet', () => {

    it('either reads a reading or refuses, and never a third thing', async () => {

        await fc.assert(
            fc.property(grammarSoup, text => {
                outcome(() => parseMetrologicalValue(text));
            }),
            seeded(FUZZ_RUNS),
        );

    });

    it('means what it writes, for everything it accepts', async () => {

        // The quiet failure this exists to catch: text accepted as a reading
        // other than the one it denotes. Re-rendering and re-reading turns that
        // into a visible disagreement, because a misread prefix or a swallowed
        // exponent cannot survive the second pass unchanged.
        await fc.assert(
            fc.property(grammarSoup, text => {

                const first = outcome(() => parseMetrologicalValue(text));

                if (!first.ok)
                    return;

                const written = formatMetrologicalValue(first.value);
                const second  = parseMetrologicalValue(written);

                expect(bytesToHex(encodeMetrologicalValue(second)))
                    .toBe(bytesToHex(encodeMetrologicalValue(first.value)));

            }),
            seeded(FUZZ_RUNS),
        );

    });

    it('either reads or refuses text of any content at all', async () => {

        await fc.assert(
            fc.property(fc.string({ unit: 'binary', maxLength: 64 }), text => {
                outcome(() => parseMetrologicalValue(text));
            }),
            seeded(FUZZ_RUNS),
        );

    });

});


describe('the parser, against renderings it wrote itself', () => {

    it('either reads or refuses a rendering with one character changed', async () => {

        await fc.assert(
            fc.property(
                fc.constantFrom(...RENDERED),
                fc.nat(),
                fc.oneof(fc.constant(''), fc.constantFrom(...ALPHABET)),
                (reading, at, replacement) => {

                    const index   = at % reading.length;
                    const damaged = reading.slice(0, index) + replacement + reading.slice(index + 1);

                    outcome(() => parseMetrologicalValue(damaged));

                },
            ),
            seeded(FUZZ_RUNS),
        );

    });

    it('means what it writes, for every damaged rendering it accepts', async () => {

        await fc.assert(
            fc.property(
                fc.constantFrom(...RENDERED),
                fc.nat(),
                fc.oneof(fc.constant(''), fc.constantFrom(...ALPHABET)),
                (reading, at, replacement) => {

                    const index   = at % reading.length;
                    const damaged = reading.slice(0, index) + replacement + reading.slice(index + 1);
                    const first   = outcome(() => parseMetrologicalValue(damaged));

                    if (!first.ok)
                        return;

                    expect(bytesToHex(encodeMetrologicalValue(parseMetrologicalValue(formatMetrologicalValue(first.value)))))
                        .toBe(bytesToHex(encodeMetrologicalValue(first.value)));

                },
            ),
            seeded(FUZZ_RUNS),
        );

    });

    it('reaches the parser often enough to be testing it', () => {

        // As in the decoder suite: the two properties above hold vacuously over
        // input that is never accepted, so the rate is what makes them mean
        // anything. Single-character damage to a valid reading is accepted far
        // more often than random text, which is the point of this corpus.
        let accepted = 0;
        const total  = RENDERED.length * 40;

        for (const reading of RENDERED)
            for (let index = 0; index < 40; index += 1) {
                const at      = index % reading.length;
                const damaged = reading.slice(0, at) + reading.slice(at + 1);
                if (outcome(() => parseMetrologicalValue(damaged)).ok)
                    accepted += 1;
            }

        expect(accepted / total).toBeGreaterThan(0.1);

    });

});


describe('what damaged text must never become', () => {

    // Named cases rather than generated ones, because each is a specific way
    // one reading could be read as another, and a named test says which.

    it('does not read a lost minus sign as a positive exponent', () => {
        expect(formatMetrologicalValue(parseMetrologicalValue('5×10⁻³ A'))).toBe('5 mA');
        expect(formatMetrologicalValue(parseMetrologicalValue('5×10³ A'))).toBe('5 kA');
    });

    it('does not silently drop an unreadable uncertainty', () => {
        expect(outcome(() => parseMetrologicalValue('(230.00 ±) V')).ok).toBe(false);
        expect(outcome(() => parseMetrologicalValue('230.00 V, k=')).ok).toBe(false);
    });

    it('does not take a trailing fragment for the whole reading', () => {
        expect(outcome(() => parseMetrologicalValue('5 V 3')).ok).toBe(false);
        expect(outcome(() => parseMetrologicalValue('5 VV')).ok).toBe(false);
    });

    it('does not accept an uncertainty stated twice', () => {
        expect(outcome(() => parseMetrologicalValue('(5 ±1 ±2) V')).ok).toBe(false);
    });

    it('keeps the decimal scale of everything it does accept', () => {
        expect(parseMetrologicalValue('1.10 kWh').formatValue()).toBe('1.10');
        expect(parseMetrologicalValue('1.100 kWh').formatValue()).toBe('1.100');
        expect(parseMetrologicalValue('1.1 kWh').formatValue()).toBe('1.1');
    });

});
