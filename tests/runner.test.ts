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

import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { annexFiles, record, run } from '../scripts/conformance.js';

describe('standalone conformance runner', () => {
    let dir: string;
    beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'mcbor-vectors-')); });
    afterEach(() => { rmSync(dir, { recursive: true, force: true }); });

    it('isolates the two annex profiles', () => {
        expect(annexFiles('mcbor', dir)).toEqual([join(dir, 'values.json'), join(dir, 'values-invalid.json')]);
        expect(annexFiles('json', dir)).toEqual([join(dir, 'documents.json'), join(dir, 'json-to-cbor.json')]);
        expect(annexFiles('all', dir)).toEqual([...annexFiles('mcbor', dir), ...annexFiles('json', dir)]);
        expect(() => annexFiles('unknown', dir)).toThrow(/Unsupported profile/);
    });

    it('records input bytes in order, preserves scale and distinguishes refusals from errors', () => {
        const files = annexFiles('mcbor', dir);
        const sources = [
            { suite: 'values', cases: [{ id: 'five', hex: 'D9ACDC820504', text: '5 A' }] },
            { suite: 'values-invalid', cases: [{ id: 'bad', hex: '00' }, { id: 'fixture', hex: 'GG' }] },
            { suite: 'json-to-cbor', cases: [{ id: 'scale', json: '1.10' }] },
        ].map(value => JSON.stringify(value) + '\n');
        files.push(join(dir, 'json-to-cbor.json'));
        files.forEach((file, i) => writeFileSync(file, sources[i]!));
        const result = record(files);
        expect(result.protocolVersion).toBe(1);
        expect(result.runtime).toBe(process.version);
        expect(result.version).toMatch(/^\d+\.\d+\.\d+/);
        expect(result.inputSha256).toEqual(sources.map(text => createHash('sha256').update(text).digest('hex')));
        expect(result.results['values:five']).toMatchObject({ formatAscii: { text: '5 A' }, parse: { hex: 'D9ACDC820504' } });
        expect(result.results['values-invalid:bad']).toMatchObject({ decode: { status: 'rejected', phase: 'decode' } });
        expect(result.results['values-invalid:fixture']).toMatchObject({ runner: { status: 'error' } });
        expect(result.results['json-to-cbor:scale']).toMatchObject({ toCbor: { hex: 'C48221186E' } });
        expect(() => record([...files, ...files])).toThrow(/Duplicate case/);
    });

    it('refuses unsupported protocols and unknown suites', () => {
        expect(() => run(['--protocol', '2'])).toThrow(/Unsupported runner protocol/);
        const file = join(dir, 'unknown.json');
        writeFileSync(file, JSON.stringify({ suite: 'unknown', cases: [] }));
        expect(() => record([file])).toThrow(/Unsupported suite/);
        expect(() => record([])).toThrow(/No vector files/);
    });
});
