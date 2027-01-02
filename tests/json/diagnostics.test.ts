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

import { describe, expect, it } from 'vitest';
import {
    CborError, McborError, UnitError, decode, decodeHex, decodeMetrologicalValue,
    hexToBytes, jsonTextToCbor, jsonTextToMcbor, jsonToCbor, jsonToMcbor,
    mcborToJson, mcborToJsonText, metrologicalValueFromCbor,
} from '../../src/index.js';
import { codeOf } from '../support/errors.js';

function failure(action: () => unknown): McborError {
    try {
        action();
    } catch (error) {
        if (error instanceof McborError) return error;
        throw error;
    }
    throw new Error('Expected a typed refusal');
}

const key = { kind: 'key', key: { type: 'text', value: 'a/b~' } };
const outer = [key, { kind: 'index', index: 0 }];
const tag = { kind: 'tag', tag: 44252n };
const nested = (hex: string) => hexToBytes('A164612F627E81' + hex);
const pointer = '/a~1b~0/0';

for (const convert of [mcborToJson, mcborToJsonText]) {
    describe(convert.name, () => {
        it('§6 controls wire and tag strictness independently', () => {
            const wire = nested('D9ACDC82180105');
            const redundant = nested('D9ACDC83010500');
            const lenient = convert(nested('D9ACDC820105'));
            expect(convert(wire)).toEqual(lenient);
            expect(convert(wire, { cbor: { limits: { maxDepth: 8 } } })).toEqual(lenient);
            expect(convert(redundant)).toEqual(lenient);
            expect(convert(wire, { strict: true, cbor: { strict: false } })).toEqual(lenient);
            expect(convert(redundant, { strict: false, cbor: { strict: true } })).toEqual(lenient);
            for (const options of [{ strict: true }, { cbor: { strict: true } }]) {
                expect(codeOf(() => convert(wire, options))).toBe('ERR_CBOR_NON_PREFERRED');
                expect(codeOf(() => convert(redundant, options))).toBe('ERR_PREFIX_REDUNDANT');
                expect(codeOf(() => convert(decode(redundant), options))).toBe('ERR_PREFIX_REDUNDANT');
            }
            expect(codeOf(() => convert(wire, { cbor: { limits: { maxDepth: 1 } } })))
                .toBe('ERR_CBOR_LIMIT_EXCEEDED');
        });

        it('§7 enforces explicit limits on indefinite containers and string chunks', () => {
            const cases = [
                ['9F0102FF', 'maxArrayItems', 1],
                ['BF616101616202FF', 'maxMapPairs', 1],
                ['5F4040FF', 'maxItems', 2],
                ['7F6060FF', 'maxItems', 2],
            ] as const;
            for (const [hex, limit, bound] of cases) {
                const read = (n: number) => convert(hexToBytes(hex), { cbor: { limits: { [limit]: n } } });
                expect(failure(() => read(bound))).toMatchObject({
                    code: 'ERR_CBOR_LIMIT_EXCEEDED', clause: '7', jsonPointer: '', cborPath: [],
                });
                expect(() => read(bound + 1)).not.toThrow();
            }
        });

        it('§3.2 locates a bad unit in the document and in the original bytes', () => {
            const bytes = nested('D9ACDC8201182D');
            for (const input of [bytes, decode(bytes)]) {
                const error = failure(() => convert(input));
                expect(error).toBeInstanceOf(UnitError);
                expect(error).toMatchObject({
                    code: 'ERR_UNIT_UNKNOWN', clause: '3.2', specification: 'Metrological CBOR',
                    jsonPointer: pointer, offset: 12, cborPath: [...outer, tag, { kind: 'index', index: 1 }],
                });
            }
        });

        it('RFC 8949 §4.2.1 locates wire errors inside a tag', () => {
            const error = failure(() => convert(nested('D9ACDC82180105'), { strict: true }));
            expect(error).toBeInstanceOf(CborError);
            expect(error).toMatchObject({
                clause: '4.2.1', specification: 'RFC 8949', offset: 11,
                jsonPointer: pointer, cborPath: [...outer, tag, { kind: 'index', index: 0 }],
            });
        });

        it('metrological-text §3.1 reports keys that cannot name a unique member', () => {
            const conflict = hexToBytes('A20100613101');
            expect(failure(() => convert(conflict)))
                .toMatchObject({ code: 'ERR_JSON_KEY', offset: 1, jsonPointer: '', cborPath: [
                    { kind: 'key', key: { type: 'int', value: 1n } },
                ] });
            expect(failure(() => convert(conflict, { mapKeys: 'stringify' })))
                .toMatchObject({ code: 'ERR_JSON_KEY', offset: 3, jsonPointer: '/1', cborPath: [
                    { kind: 'key', key: { type: 'text', value: '1' } },
                ] });
            const wire = hexToBytes('D9D9F7A101811801');
            expect(failure(() => convert(wire, { strict: true })).jsonPointer).toBe('');
            expect(failure(() => convert(wire, { mapKeys: 'stringify', strict: true })).jsonPointer).toBe('/1/0');
        });

        it('metrological-text §3.1 retains a native map key after stringification', () => {
            const error = failure(() => convert(hexToBytes('A10181F7'), { mapKeys: 'stringify' }));
            expect(error).toMatchObject({
                code: 'ERR_JSON_UNSUPPORTED', clause: '3.1', specification: 'metrological-text.md',
                jsonPointer: '/1/0', offset: 3, cborPath: [
                    { kind: 'key', key: { type: 'int', value: 1n } }, { kind: 'index', index: 0 },
                ],
            });
        });
    });
}

describe('metrological-text §3.2 — JSON input', () => {
    it.each([2 ** 53, -(2 ** 53), Number.MAX_VALUE])('refuses unsafe integer %s at the correct pointer', n => {
        for (const fn of [jsonToCbor, jsonToMcbor]) {
            const error = failure(() => fn({ 'a/b~': [n] }));
            expect(error).toMatchObject({ code: 'ERR_JSON_PRECISION', jsonPointer: pointer, clause: '3.2' });
            expect(error.offset).toBeUndefined();
        }
    });

    it('retains the safe endpoints, negative zero, fractions and exact text tokens', () => {
        for (const n of [Number.MAX_SAFE_INTEGER, Number.MIN_SAFE_INTEGER])
            expect(jsonToCbor(n)).toEqual({ type: 'int', value: BigInt(n) });
        expect(jsonToCbor(-0)).toMatchObject({ type: 'float', value: -0 });
        expect(jsonToCbor(0.25)).toMatchObject({ type: 'float', value: 0.25 });
        expect(mcborToJsonText(jsonTextToMcbor('9007199254740993'))).toBe('9007199254740993');
    });

    it('provides a UTF-8 byte offset for a token after non-ASCII text', () => {
        expect(failure(() => jsonTextToCbor('{"µ": [1 2]}')))
            .toMatchObject({ code: 'ERR_JSON_TYPE', jsonPointer: '/µ', offset: 10 });
        const error = failure(() => jsonTextToCbor('{"µ": [ 1e99999 ]}'));
        expect(error).toMatchObject({ code: 'ERR_JSON_PRECISION', jsonPointer: '/µ/0', offset: 9 });
    });

    it('keeps the original error for schema-selected readings in both APIs', () => {
        const options = { readings: () => true };
        expect(failure(() => jsonToCbor({ 'a/b~': ['1 m**s'] }, options)))
            .toMatchObject({ code: 'ERR_TEXT_SYNTAX', jsonPointer: pointer });
        expect(failure(() => jsonTextToCbor('{"a/b~":["1 m**s"]}', options)))
            .toMatchObject({ code: 'ERR_TEXT_SYNTAX', jsonPointer: pointer, offset: 9 });
    });
});

describe('CBOR diagnostics', () => {
    it('serializes map keys and bigint tag numbers without losing the error identity', () => {
        const error = failure(() => mcborToJson(nested('D9ACDC8201182D')));
        expect(JSON.parse(JSON.stringify(error))).toMatchObject({
            name: 'UnitError', code: 'ERR_UNIT_UNKNOWN', jsonPointer: pointer, offset: 12,
            cborPath: [
                { kind: 'key', key: '"a/b~"' }, { kind: 'index', index: 0 },
                { kind: 'tag', tag: '44252' }, { kind: 'index', index: 1 },
            ],
        });
        expect(failure(() => jsonToCbor(2 ** 53)).toJSON().cborPath).toBeUndefined();
    });

    it('§3.1 locates each component of a decimal fraction', () => {
        for (const [index, hex] of ['C4820001', 'C48220F6'].entries()) {
            const error = failure(() => decodeMetrologicalValue(hexToBytes('D9ACDC82' + hex + '05')));
            expect(error).toMatchObject({ offset: 6 + index, cborPath: [
                tag, { kind: 'index', index: 0 }, { kind: 'tag', tag: 4n }, { kind: 'index', index },
            ] });
        }
    });

    it('§3.2 distinguishes an invalid denominator from the numerator', () => {
        const error = failure(() => decodeMetrologicalValue(hexToBytes('D9ACDC820181820F820100')));
        expect(error).toMatchObject({ offset: 10, cborPath: [
            tag, ...[1, 0, 1, 1].map(index => ({ kind: 'index', index })),
        ] });
    });

    it('RFC 8949 §5.6 points at the repeated key, including on encode', () => {
        const path = [{ kind: 'key', key: { type: 'text', value: 'a' } }];
        expect(failure(() => mcborToJson(hexToBytes('A2616101616102'))))
            .toMatchObject({ offset: 4, cborPath: path, jsonPointer: '/a' });
        expect(failure(() => jsonTextToMcbor('{"a":1,"a":2}')))
            .toMatchObject({ cborPath: path, jsonPointer: '/a' });
    });

    it('RFC 8949 §3.1 locates text that cannot be encoded as UTF-8', () => {
        expect(failure(() => jsonToMcbor({ a: ['\uD800'] })).jsonPointer).toBe('/a/0');
        expect(failure(() => jsonToMcbor({ '\uD800': 1 })).jsonPointer).toBe('/\uD800');
    });

    it('does not wrap application exceptions or invalid options', () => {
        const sentinel = new Error('test');
        const abort = (): never => { throw sentinel; };
        expect(() => mcborToJson(decodeHex('D86400'), { onUnknownTag: abort })).toThrow(sentinel);
        expect(() => jsonToCbor('1 V', { readings: abort })).toThrow(sentinel);
        expect(() => mcborToJson(hexToBytes('01'), { cbor: { limits: { maxDepth: -1 } } })).toThrow(RangeError);
    });

    it('§3.3 reports a redundant prefix at its own byte', () => {
        expect(failure(() => decodeMetrologicalValue(hexToBytes('D9ACDC83010500'))))
            .toMatchObject({ code: 'ERR_PREFIX_REDUNDANT', offset: 6, cborPath: [tag, { kind: 'index', index: 2 }] });
    });

    it('§3.2 locates a failing factor and leaves synthetic offsets undefined', () => {
        const error = failure(() => metrologicalValueFromCbor(decodeHex('D9ACDC82018182182D02')));
        expect(error).toMatchObject({ offset: 7, cborPath: [tag, ...[1, 0, 0].map(index => ({ kind: 'index', index }))] });
        const synthetic = failure(() => metrologicalValueFromCbor({ type: 'int', value: 0n }));
        expect(synthetic.cborPath).toEqual([]);
        expect(synthetic.offset).toBeUndefined();
    });

    it('§3.4 identifies the actual uncertainty key', () => {
        const error = failure(() => decodeMetrologicalValue(hexToBytes('D9ACDC84010500A201010200')));
        expect(error).toMatchObject({ offset: 11, cborPath: [
            tag, { kind: 'index', index: 3 }, { kind: 'key', key: { type: 'int', value: 2n } },
        ] });
    });

    it('§3.4 distinguishes a missing field from a bad value in an unordered map', () => {
        const missing = failure(() => decodeMetrologicalValue(hexToBytes('D9ACDC84010500A10201')));
        expect(missing).toMatchObject({ offset: 7, cborPath: [tag, { kind: 'index', index: 3 }] });
        const negative = failure(() => decodeMetrologicalValue(hexToBytes('D9ACDC84010500A202020120'), { strict: false }));
        expect(negative).toMatchObject({ code: 'ERR_UNCERTAINTY_NEGATIVE', offset: 11, cborPath: [
            tag, { kind: 'index', index: 3 }, { kind: 'key', key: { type: 'int', value: 1n } },
        ] });
    });

    it('§7 enforces nesting limits across indefinite arrays and maps', () => {
        const bytes = hexToBytes('9FBF61618101FFFF');
        const err = failure(() => decode(bytes, { strict: false, limits: { maxDepth: 2 } }));
        expect(err).toMatchObject({ code: 'ERR_CBOR_LIMIT_EXCEEDED', offset: 5, cborPath: [
            { kind: 'index', index: 0 }, { kind: 'key', key: { type: 'text', value: 'a' } }, { kind: 'index', index: 0 },
        ] });
        expect(() => decode(bytes, { strict: false, limits: { maxDepth: 3 } })).not.toThrow();
    });
});
