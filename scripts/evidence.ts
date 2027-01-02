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

import type { Requirement } from './traceability.js';

interface Assertion {
    title: string;
    ancestorTitles: string[];
    fullName: string;
    status: string;
    failureMessages: string[];
}

export interface TestFile {
    name: string;
    status: string;
    assertionResults: Assertion[];
}

export function selectedTests(requirements: Requirement[]): string[] {
    return [...new Set(['tests/conformance.test.ts', 'tests/spec-vectors.test.ts',
        ...requirements.flatMap(row => row.tests)])].sort();
}

/** Keep only reproducible evidence, excluding durations, worker IDs and start times. */
export function evidence(requirements: Requirement[], vectors: { key: string; survey: boolean }[], files: TestFile[]) {
    const byName = new Map(files.map(file => [file.name, file]));
    const tests = selectedTests(requirements).map(path => {
        const file = byName.get(path);
        const assertions = (file?.assertionResults ?? []).map(test => ({
            name: test.fullName, status: test.status,
            ...(test.failureMessages.length ? { failures: test.failureMessages } : {}),
        }));
        const passed = file?.status === 'passed' && assertions.length > 0 && assertions.every(t => t.status === 'passed');
        return { path, passed, assertions };
    });

    const executed = new Map<string, string>();
    for (const test of byName.get('tests/spec-vectors.test.ts')?.assertionResults ?? []) {
        const suite = test.ancestorTitles.at(-1);
        const id = suite === 'values-invalid' ? test.title.replace(/^rejects /, '') : test.title;
        const key = String(suite) + ':' + id;
        if (executed.has(key)) throw new Error('Duplicate test for ' + key);
        executed.set(key, test.status);
    }
    const cases = vectors.map(({ key, survey }) => {
        const status = survey ? 'survey' : executed.get(key) ?? 'missing';
        executed.delete(key);
        return { key, status };
    });
    if (executed.size) throw new Error('Unexpected annex tests: ' + [...executed.keys()].join(', '));

    // The matrix references files. Only named vectors have a case-level assertion.
    const passed = tests.every(file => file.passed) && cases.every(c => c.status === 'passed' || c.status === 'survey');
    return { passed, tests, cases };
}
