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
 * The decoder limits bound what goes in. What comes out is not proportional
 * to it: six bytes of CBOR denote a number with 65,536 decimal places.
 */

import { describe, expect, it } from 'vitest';
import { hexToBytes, mcborToJson, mcborToJsonText } from '../../src/index.js';
import type { ToJsonOptions } from '../../src/index.js';
import { codeOf } from '../support/errors.js';

/** An array of `count` copies of one encoded item. */
const repeated = (hex: string, count: number) =>
    hexToBytes('99' + count.toString(16).padStart(4, '0') + hex.repeat(count));

const HUGE_INTEGER  = 'C48219FFFF01';       // 4([ 65535, 1])
const TINY_FRACTION = 'C48239FFFF01';       // 4([-65536, 1])

describe('§7 the length of the JSON output', () => {

    for (const [name, hex] of [['positive', HUGE_INTEGER], ['negative', TINY_FRACTION]] as const)
        it(`refuses 54 kB that would expand to half a gigabyte, ${name} exponents`, () => {
            const input = repeated(hex, 9000);
            for (const strict of [false, true])
                expect(codeOf(() => mcborToJsonText(input, { strict }))).toBe('ERR_JSON_LIMIT_EXCEEDED');
        });

    it('counts every character of the text, and only those', () => {
        // Each kind of item once, with empty and nested containers, an escape,
        // a key that needs one, and a transparent tag.
        const input = hexToBytes('A6' + '6161' + '80' + '6162' + 'A0' + '6163' + '83F5F4F6' +
                                 '6122' + 'D9D9F7820A61 0A'.replaceAll(' ', '') +
                                 '6164' + '84F93C0043010203C48221186E1BFFFFFFFFFFFFFFFF' +
                                 '6165' + 'D9ACDC83C4822018320422');
        const text = mcborToJsonText(input);
        expect(JSON.parse(text)).toMatchObject({ a: [], b: {}, c: [true, false, null], e: '5.0 mA' });
        expect(mcborToJsonText(input, { maxOutputLength: text.length })).toBe(text);
        expect(codeOf(() => mcborToJsonText(input, { maxOutputLength: text.length - 1 }))).toBe('ERR_JSON_LIMIT_EXCEEDED');
    });

    it('counts the strings and the member names of a tree', () => {
        // {"key": [5.0 mA, h'010203', 2^64 - 1]}
        const input = hexToBytes('A1636B657983D9ACDC83C4822018320422430102031BFFFFFFFFFFFFFFFF');
        const options: ToJsonOptions = { bigIntegers: 'string' };
        const tree = { key: ['5.0 mA', 'AQID', '18446744073709551615'] };
        const length = 'key'.length + tree.key.join('').length;
        expect(mcborToJson(input, { ...options, maxOutputLength: length })).toEqual(tree);
        expect(codeOf(() => mcborToJson(input, { ...options, maxOutputLength: length - 1 }))).toBe('ERR_JSON_LIMIT_EXCEEDED');
    });

    it('bounds readings with thousands of decimal places in both conversions', () => {
        const input = repeated('D9ACDC82C48239270F0104', 1000);      // 1e-10000 A
        for (const convert of [mcborToJson, mcborToJsonText])
            expect(codeOf(() => convert(input, { maxOutputLength: 1_000_000 }))).toBe('ERR_JSON_LIMIT_EXCEEDED');
    });

    it('says where, and names the clause', () => {
        try {
            mcborToJsonText(repeated(TINY_FRACTION, 3), { maxOutputLength: 100_000 });
            expect.unreachable();
        } catch (error) {
            expect(error).toMatchObject({ code: 'ERR_JSON_LIMIT_EXCEEDED', clause: '7',
                                          specification: 'Metrological CBOR', jsonPointer: '/1', offset: 9 });
        }
    });

    it('takes a non-negative safe integer and nothing else', () => {
        for (const maxOutputLength of [-1, 0.5, NaN, Infinity])
            for (const convert of [mcborToJson, mcborToJsonText])
                expect(() => convert(hexToBytes('01'), { maxOutputLength })).toThrow(RangeError);
    });

    it('writes integers stated with a positive exponent as before', () => {
        const text = (hex: string) => mcborToJsonText(hexToBytes(hex));
        expect(text('C482031863')).toBe('99000');       // 4([3, 99])
        expect(text('C482033862')).toBe('-99000');      // 4([3, -99])
        expect(text('C4820300')).toBe('0');             // 4([3, 0])
        expect(text('C4820007')).toBe('7');             // 4([0, 7])
    });

});
