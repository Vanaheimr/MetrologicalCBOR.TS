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
    UnitRegistry, compareQuantity, factor, formatMetrologicalValue, integer, metrologicalValue,
    parseMetrologicalValue, sameQuantity, sameUnitQuantity, unitById, unitBySymbol, unitExponent, unitProduct,
} from '../../src/index.js';
import { codeOf } from '../support/errors.js';

const standard = UnitRegistry.standard;
const definition = { id: 40000, symbol: 'flurbo', name: 'flurbo', aliases: ['flb'] };
const first = standard.withPrivateUnits(definition);
const second = standard.withPrivateUnits({ ...definition, symbol: 'blicket', affine: true });
const extended = first.withPrivateUnits({ id: 40001, symbol: 'blicket', name: 'other' });
const named = (registry: UnitRegistry) => unitById(40000, registry);
const reading = (registry: UnitRegistry, prefix = 0) =>
    metrologicalValue({ value: integer(1), unit: named(registry), prefix });

describe('§4 private-use agreements', () => {

    it('never infers a shared agreement from an ID or identical metadata', () => {
        for (const other of [second, standard.withPrivateUnits(definition)]) {
            const a = reading(first);
            const b = reading(other);
            expect(a.equalsRepresentation(b)).toBe(false);
            expect(sameQuantity(a, b)).toBe(false);
            expect(sameQuantity(b, a)).toBe(false);
            expect(codeOf(() => compareQuantity(a, reading(other, 3)))).toBe('ERR_VALUE_TYPE');
            expect(codeOf(() => compareQuantity(reading(other, 3), a))).toBe('ERR_VALUE_TYPE');
        }
    });

    it('shares inherited registrations, aliases and standard units', () => {
        const independent = standard.withPrivateUnits(definition);
        expect(formatMetrologicalValue(reading(first, 3), { registry: independent })).toBe('1×10^3 flurbo');
        expect(formatMetrologicalValue(reading(first, 3), { registry: extended })).toBe('1 kflurbo');
        expect(reading(first).equalsRepresentation(reading(extended))).toBe(true);
        expect(sameUnitQuantity(named(first), unitBySymbol('flb', extended))).toBe(true);
        expect(sameUnitQuantity(unitBySymbol('V', first), unitById(5, second))).toBe(true);
    });

    it('keeps multiplicities, powers and registrations in reordered products', () => {
        const a = factor(named(first), unitExponent(-2));
        const b = factor(named(second), unitExponent(-2));
        const v = factor(unitById(5));
        const product = unitProduct([a, b, v]);
        expect(sameUnitQuantity(product, unitProduct([a, b]))).toBe(false);
        expect(sameUnitQuantity(product, unitProduct([v, b, a]))).toBe(true);
        expect(sameUnitQuantity(product, unitProduct([v, a, a]))).toBe(false);
        expect(sameUnitQuantity(product, unitProduct([v, a, factor(named(second))]))).toBe(false);
        expect(sameUnitQuantity(unitProduct([a, a]), unitProduct([a, b]))).toBe(false);
    });

});

describe('metrological-text §2.1, §2.3 and §2.4 — private spellings', () => {

    it.each(['', ' V', 'a b', 'V·A', 'V*A', 'm^2', 's⁻²', 'm/second', 'foo,bar',
             'x10', 'x10³', '\u0000', '\uD800', 'kWh', 'daV', 'µA', 'μA', 'kOhm'])(
        'rejects %j as a symbol and as an alias', spelling => {
            for (const entry of [{ ...definition, symbol: spelling }, { ...definition, aliases: [spelling] }])
                expect(codeOf(() => standard.withPrivateUnits(entry))).toBe('ERR_REGISTRY_CONFLICT');
        },
    );

    it('detects NFC duplicates and prefix collisions in either registration order', () => {
        const k = { id: 40001, name: 'other', symbol: 'kflb' };
        expect(codeOf(() => standard.withPrivateUnits({ ...definition, aliases: ['é', 'e\u0301'] })))
            .toBe('ERR_REGISTRY_CONFLICT');
        expect(codeOf(() => first.withPrivateUnits(k))).toBe('ERR_REGISTRY_CONFLICT');
        expect(codeOf(() => standard.withPrivateUnits(k, definition))).toBe('ERR_REGISTRY_CONFLICT');
        expect(codeOf(() => standard.withPrivateUnits(k).withPrivateUnits(definition))).toBe('ERR_REGISTRY_CONFLICT');
    });

    it('keeps valid Unicode names and scaled private aliases round-trippable', () => {
        const registry = standard.withPrivateUnits({ ...definition, symbol: 'flürb' });
        const value = parseMetrologicalValue('5 kflb', { registry });
        expect(formatMetrologicalValue(value, { registry })).toBe('5 kflürb');
        expect(value.equalsRepresentation(parseMetrologicalValue('5 kflürb', { registry }))).toBe(true);
    });

});
