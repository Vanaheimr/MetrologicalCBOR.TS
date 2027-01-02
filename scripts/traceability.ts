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

import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { METROLOGICAL_VALUE_TAG } from '../src/tag.js';
import { REGISTRY_SPECIFICATION } from '../src/registry/units.generated.js';
import { checkSpec, FILES } from './specification.js';

export interface Vector {
    id: string;
    hex?: string;
    text?: string;
    json?: string;
    cborHex?: string;
    expect?: string;
    class?: string;
}

export interface Suite {
    suite: string;
    cases: Vector[];
}

export interface Requirement {
    line: number;
    clauses: string[];
    requirement: string;
    sources: string[];
    tests: string[];
    vectors: string[];
    exception?: string;
}

/** Match the exact examples in section 5, including the symbolic ampere. */
export function checkExamples(spec: string, values: Vector[]): void {
    const table = [...spec.matchAll(/^\| `[^`]+`[^|]*\| `(D9ACDC[ 0-9A-F]*)` \|$/gm)]
        .map(row => row[1]!.replaceAll(' ', ''));
    const examples = values.filter(item => item.id.startsWith('spec5-'));
    if (table.length !== 10 || examples.length !== table.length)
        throw new Error('Expected ten examples in section 5 and in the values suite.');
    for (const [index, hex] of table.entries()) {
        const prefix = 'spec5-' + String(index + 1).padStart(2, '0') + '-';
        if (examples.find(item => item.id.startsWith(prefix))?.hex !== hex)
            throw new Error('Section 5 does not match ' + prefix + ' in values.json.');
    }
}

/** An unasserted vector must never become passing evidence. */
export function inventory(suites: Suite[]) {
    const seen = new Set<string>();
    return suites.flatMap(({ suite, cases }) => cases.map(item => {
        const key = suite + ':' + item.id;
        if (!item.id || seen.has(key)) throw new Error('Missing or duplicate vector ID ' + key);
        seen.add(key);
        const survey = suite === 'values-invalid' ? item.expect === 'survey'
            : suite === 'json-to-cbor' && item.class === 'survey';
        if ((suite === 'values' && !item.hex) ||
            (suite === 'values-invalid' && item.hex === undefined && item.text === undefined) ||
            (suite === 'documents' && !item.cborHex) ||
            (suite === 'json-to-cbor' && (item.json === undefined || (!survey && !item.cborHex))))
            throw new Error('Missing input or expectation for ' + key);
        return { key, survey };
    }));
}

function sections(markdown: string, prefix: string): string[] {
    return [...markdown.matchAll(/^#{2,3} (\d+[a-z]?(?:\.\d+)?)(?:\. | )/gm)]
        .map(match => prefix + match[1]!);
}

/** Use the maintained matrix directly so the report cannot drift from a second list. */
export function readMatrix(markdown: string, headings: string[], paths: Set<string>, ids: Set<string>): Requirement[] {
    const rows: Requirement[] = [];
    for (const [index, line] of markdown.split(/\r?\n/).entries()) {
        if (!/^\| (?:text )?\d/.test(line)) continue;
        const cells = line.slice(2, -2).split(' | ');
        const [label, requirement, site, evidence] = cells;
        if (cells.length !== 4 || !label || !requirement || !site || !evidence)
            throw new Error('Malformed conformance row at line ' + String(index + 1));
        const clauses = label.split(', ').map(part =>
            label.startsWith('text ') && !part.startsWith('text ') ? 'text ' + part : part);
        for (const clause of clauses)
            if (!headings.includes(clause)) throw new Error('Unknown specification clause ' + clause);

        const sources = [...site.matchAll(/\]\(\.\.\/(src\/[^)]+)\)/g)].map(m => m[1]!);
        const tests = [...evidence.matchAll(/`([\w/-]+\.test\.ts)`/g)].map(m => 'tests/' + m[1]!);
        const vectors = [...evidence.matchAll(/`([\w-]+:[\w-]+)`/g)].map(m => m[1]!);
        const exception = evidence === '—' && /^Not (enforced|implemented)/.test(site);
        if (!exception && (!sources.length || !tests.length))
            throw new Error('Missing implementation or test for ' + requirement);
        for (const path of [...sources, ...tests])
            if (!paths.has(path.split('#')[0]!)) throw new Error('Missing matrix reference ' + path);
        if (tests.includes('tests/spec-vectors.test.ts') && !vectors.length)
            throw new Error('Missing vector reference for ' + requirement);
        for (const key of vectors)
            if (!ids.has(key)) throw new Error('Unknown or survey-only vector ' + key);
        rows.push({ line: index + 1, clauses, requirement, sources, tests, vectors,
                    ...(exception ? { exception: site } : {}) });
    }
    for (const clause of ['3', '3.1', '3.2', '3.3', '3.4', '4', '6', '7', 'text 3.1', 'text 3.2', 'text 3.3'])
        if (!rows.some(row => row.clauses.includes(clause) && row.tests.length))
            throw new Error('Missing tested clause ' + clause);
    return rows;
}

export function traceability(root: string) {
    const commit = checkSpec(root)!;
    const read = (file: string) => readFileSync(join(root, file), 'utf8');
    const spec = read('spec/README.md');
    const text = read('spec/metrological-text.md');
    const matrix = read('docs/conformance.md');
    const { version, date, title } = REGISTRY_SPECIFICATION;
    if (!spec.startsWith('# ' + title) || !spec.includes('**Version:** ' + version + ' (' + date + ')') ||
        !matrix.includes('version ' + version + ', ' + date) ||
        !matrix.includes('Tag ' + String(METROLOGICAL_VALUE_TAG)))
        throw new Error('Specification revision or tag differs between the registry, specification and matrix.');

    const suites = FILES.filter(file => file.endsWith('.json')).map(file => JSON.parse(read('spec/' + file)) as Suite);
    const vectors = inventory(suites);
    checkExamples(spec, suites.find(s => s.suite === 'values')!.cases);
    const paths = new Set(['src', 'tests'].flatMap(dir => readdirSync(join(root, dir), { recursive: true, encoding: 'utf8' })
        .map(path => dir + '/' + path.replaceAll('\\', '/'))));
    const requirements = readMatrix(matrix, [...sections(spec, ''), ...sections(text, 'text ')], paths,
        new Set(vectors.filter(v => !v.survey).map(v => v.key)));
    return { commit, version, date, tag: METROLOGICAL_VALUE_TAG, requirements, vectors };
}
