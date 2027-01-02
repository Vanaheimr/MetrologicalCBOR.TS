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
import { checkExamples, inventory, readMatrix } from '../scripts/traceability.js';
import { evidence, type TestFile } from '../scripts/evidence.js';

describe('conformance evidence', () => {
    it('§5 checks the symbolic spelling as well as the numeric unit', () => {
        const values = Array.from({ length: 10 }, (_, n) => ({
            id: 'spec5-' + String(n + 1).padStart(2, '0') + '-reading',
            hex: n === 6 ? 'D9ACDC82056141' : 'D9ACDC820504',
        }));
        const spec = values.map(v => '| `5 A` | `' + v.hex + '` |').join('\n');
        expect(() => checkExamples(spec, values)).not.toThrow();
        expect(() => checkExamples(spec.replace('6141', '04'), values)).toThrow('spec5-07');
        expect(() => checkExamples('', [])).toThrow('ten examples');
    });

    it('requires unique case IDs and a testable input', () => {
        const item = { id: 'bad-unit', hex: '00' };
        expect(() => inventory([{ suite: 'values-invalid', cases: [item, item] }])).toThrow('duplicate');
        expect(() => inventory([{ suite: 'values-invalid', cases: [{ id: 'empty' }] }])).toThrow('expectation');
        expect(() => inventory([{ suite: 'json-to-cbor', cases: [{ id: 'empty', json: '1' }] }])).toThrow('expectation');
    });

    it('distinguishes missing chapters, implementation files, tests and vector references', () => {
        const clauses = ['3', '3.1', '3.2', '3.3', '3.4', '4', '6', '7', 'text 3.1', 'text 3.2', 'text 3.3'];
        const doc = clauses.map(clause =>
            '| ' + clause + ' | rule | [code](../src/tag.ts) | `spec-vectors.test.ts` — `values:example` |').join('\n');
        const read = (input: string) => readMatrix(input, clauses, new Set(['src/tag.ts', 'tests/spec-vectors.test.ts']),
                                                   new Set(['values:example']));
        expect(read(doc)).toHaveLength(clauses.length);
        expect(() => read(doc.replace('3.1', '3.8'))).toThrow('clause 3.8');
        expect(() => read(doc.replace('tag.ts', 'gone.ts'))).toThrow('src/gone.ts');
        expect(() => read(doc.replace('spec-vectors.test', 'lost.test'))).toThrow('tests/lost.test.ts');
        expect(() => read(doc.replace('values:example', 'values:other'))).toThrow('values:other');
        expect(() => read(doc.replace('`values:example`', ''))).toThrow('Missing vector');
        expect(() => read('')).toThrow('Missing tested clause');
    });

    it('keeps surveys separate and fails on missing, duplicate or skipped evidence', () => {
        const cases = inventory([{ suite: 'values-invalid', cases: [
            { id: 'bad', hex: '00' }, { id: 'study', hex: '01', expect: 'survey' },
        ] }]);
        const test = { title: 'rejects bad', ancestorTitles: ['values-invalid'], fullName: 'rejects bad',
                       status: 'passed', failureMessages: [] };
        const files: TestFile[] = ['tests/conformance.test.ts', 'tests/spec-vectors.test.ts']
            .map(name => ({ name, status: 'passed', assertionResults: [test] }));
        const result = evidence([], cases, files);
        expect(result.passed).toBe(true);
        expect(result.cases.map(item => item.status)).toEqual(['passed', 'survey']);
        expect(evidence([], cases, files.slice(0, 1)).passed).toBe(false);
        test.status = 'pending';
        expect(evidence([], cases, files).passed).toBe(false);
        files[1]!.assertionResults.push(test);
        expect(() => evidence([], cases, files)).toThrow('Duplicate');
    });
});
