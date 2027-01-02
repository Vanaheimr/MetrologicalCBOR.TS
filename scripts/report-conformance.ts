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

import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PROPERTY_SEED, PROPERTY_SCALE } from '../tests/support/stability.js';
import { annexFiles, record } from './conformance.js';
import { evidence, selectedTests, type TestFile } from './evidence.js';
import { traceability } from './traceability.js';
import { FILES } from './specification.js';

const root = fileURLToPath(new URL('../', import.meta.url));
const destination = join(root, 'reports', 'conformance.json');

function sha256(file: string): string {
    return createHash('sha256').update(readFileSync(join(root, file))).digest('hex');
}

function revision() {
    if (!existsSync(join(root, '.git'))) return null;
    const commit = spawnSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' });
    const status = spawnSync('git', ['status', '--porcelain'], { cwd: root, encoding: 'utf8' });
    if (commit.status !== 0 || status.status !== 0) return null;
    return { commit: commit.stdout.trim(), dirty: status.stdout.length > 0 };
}

function inputHashes() {
    const inputs = [
        'package.json', 'package-lock.json', 'spec.lock.json', 'docs/conformance.md', 'vitest.config.ts',
        ...FILES.map(file => 'spec/' + file),
        ...['src', 'scripts', 'tests'].flatMap(dir =>
            readdirSync(join(root, dir), { recursive: true, encoding: 'utf8' })
                .filter(name => /\.(?:ts|json|mjs)$/.test(name))
                .map(name => dir + '/' + name.replaceAll('\\', '/'))),
    ];
    return Object.fromEntries(inputs.sort().map(file => [file, sha256(file)]));
}

function runReport(): void {
    rmSync(destination, { force: true });
    const registry = spawnSync(process.execPath, ['--import', 'tsx', 'scripts/generate-registry.ts', '--check'],
                               { cwd: root, stdio: 'inherit' });
    if (registry.status !== 0) throw new Error('Registry check failed.');
    const hashes = inputHashes();
    const trace = traceability(root);
    const selection = selectedTests(trace.requirements);
    const temp = mkdtempSync(join(tmpdir(), 'mcbor-evidence-'));
    try {
        const json = join(temp, 'vitest.json');
        const execution = spawnSync(process.execPath, [
            join(root, 'node_modules/vitest/vitest.mjs'), 'run', ...selection,
            '--reporter=json', '--outputFile=' + json,
        ], { cwd: root, stdio: 'inherit' });
        if (execution.error) throw execution.error;
        const result = JSON.parse(readFileSync(json, 'utf8')) as { success: boolean; testResults: TestFile[] };
        for (const file of result.testResults)
            file.name = relative(root, file.name).replaceAll('\\', '/');
        const { tests, cases, passed } = evidence(trace.requirements, trace.vectors, result.testResults);
        const observations = record(annexFiles('all', join(root, 'spec/test-vectors')));
        const errors = Object.entries(observations.results).filter(([, checks]) =>
            !Object.keys(checks).length || Object.values(checks).some(check => check['status'] === 'error'));
        const ok = execution.status === 0 && result.success && passed && !errors.length;
        if (JSON.stringify(hashes) !== JSON.stringify(inputHashes()))
            throw new Error('Conformance inputs changed during the test run. Run the report again.');

        const report = {
            schemaVersion: 1,
            scope: 'MetrologicalCBOR.TS local conformance',
            passed: ok,
            implementation: observations.implementation, version: observations.version,
            runtime: process.version, propertySeed: PROPERTY_SEED, propertyScale: PROPERTY_SCALE,
            specification: { commit: trace.commit, version: trace.version, date: trace.date, tag: trace.tag },
            revision: revision(), sha256: hashes,
            summary: {
                requirements: trace.requirements.length,
                exceptions: trace.requirements.filter(row => row.exception).length,
                assertions: tests.reduce((n, file) => n + file.assertions.length, 0),
                failedCases: cases.filter(c => c.status !== 'passed' && c.status !== 'survey').length,
                passedCases: cases.filter(c => c.status === 'passed').length,
                surveyCases: cases.filter(c => c.status === 'survey').length,
                runnerErrors: errors.map(([key]) => key),
            },
            requirements: trace.requirements, tests, cases, observations,
        };
        mkdirSync(join(root, 'reports'), { recursive: true });
        writeFileSync(destination, JSON.stringify(report, null, 2) + '\n');
        console.log('reports/conformance.json', report.summary);
        if (!ok) process.exitCode = 1;
    } finally {
        rmSync(temp, { recursive: true, force: true });
    }
}

runReport();
