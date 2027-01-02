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
import { existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';

const UPSTREAM = 'https://raw.githubusercontent.com/OpenChargingTechnology/Whitepapers';
const LOCK = 'spec.lock.json';
const STAGE = '.spec-fetch';

export const FILES = [
    'README.md',
    'IANA-registration.md',
    'tag-44252-signed-example.md',
    'metrological-text.md',
    'test-vectors/values.json',
    'test-vectors/values-invalid.json',
    'test-vectors/documents.json',
    'test-vectors/json-to-cbor.json',
] as const;

interface SpecLock {
    readonly commit: string;
    readonly sha256: Record<string, string>;
}

function validateCommit(commit: unknown): asserts commit is string {
    if (typeof commit !== 'string' || !/^[0-9a-f]{40}$/.test(commit))
        throw new Error('Expected a full lowercase Whitepapers commit SHA.');
}

function readLock(root: string): SpecLock {
    const lock: unknown = JSON.parse(readFileSync(join(root, LOCK), 'utf8'));
    if (!lock || typeof lock !== 'object' || !('commit' in lock) || !('sha256' in lock))
        throw new Error('Invalid spec.lock.json. Expected a commit and SHA-256 digests.');
    validateCommit(lock.commit);
    const hashes = lock.sha256;
    if (!hashes || typeof hashes !== 'object' || Object.keys(hashes).length !== FILES.length)
        throw new Error('Expected exactly eight SHA-256 digests in spec.lock.json.');
    const sha256: Record<string, string> = {};
    for (const file of FILES) {
        const hash: unknown = (hashes as Record<string, unknown>)[file];
        if (typeof hash !== 'string' || !/^[0-9a-f]{64}$/.test(hash))
            throw new Error('Missing or invalid SHA-256 digest for ' + file);
        sha256[file] = hash;
    }
    return { commit: lock.commit, sha256 };
}

function digest(bytes: Uint8Array): string {
    return createHash('sha256').update(bytes).digest('hex');
}

function validate(file: string, bytes: Uint8Array, expected?: string): string {
    const actual = digest(bytes);
    if (expected !== undefined && actual !== expected)
        throw new Error(`${file} SHA-256 mismatch. Expected ${expected}, received ${actual}.`);

    const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    if (file.endsWith('.json')) {
        const vector = JSON.parse(text) as { suite?: unknown; cases?: unknown };
        if (vector.suite !== basename(file, '.json') || !Array.isArray(vector.cases) || !vector.cases.length)
            throw new Error(`Invalid or empty vector suite in ${file}.`);
    } else if (!text.startsWith('#')) {
        throw new Error(`Expected Markdown in ${file}.`);
    }
    return actual;
}

/** A bare checkout may omit the entire snapshot. Partial installations always fail. */
export function checkSpec(root: string, optional = false): string | undefined {
    if (existsSync(join(root, STAGE)))
        throw new Error('Specification update in progress or interrupted. Inspect .spec-fetch/ before continuing.');
    const lock = readLock(root);
    const target = join(root, 'spec');
    if (optional && !existsSync(target)) return undefined;
    for (const file of FILES)
        validate(file, readFileSync(join(target, file)), lock.sha256[file]);
    return lock.commit;
}

// Never discard local additions or follow a link when replacing a directory.
function checkContents(dir: string, prefix = ''): void {
    if (!lstatSync(dir).isDirectory())
        throw new Error(`Expected a real directory at ${dir}.`);
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
        if (!prefix && entry.name === 'test-vectors' && entry.isDirectory())
            checkContents(join(dir, entry.name), 'test-vectors/');
        else if (!entry.isFile() || !FILES.some(file => file === prefix + entry.name))
            throw new Error('Refusing to overwrite an unmanaged path in spec/: ' + prefix + entry.name);
    }
}

/** The pauses before the second, third and fourth attempt, in milliseconds. */
const RETRY_DELAYS: readonly number[] = [1_000, 4_000, 16_000];

function pause(milliseconds: number): Promise<void> {
    return new Promise(resolve => { setTimeout(resolve, milliseconds); });
}

/**
 * GitHub answers a request with 503 now and then and serves the same file a
 * moment later. Such an answer, a rate limit and a broken connection are tried
 * again. Any other status is final. The caller checks the digest once, so a
 * wrong file is never fetched again in the hope of a better one.
 */
export async function download(url: string,
                               request: typeof fetch = fetch,
                               wait = pause): Promise<Uint8Array> {
    for (let attempt = 0; ; attempt++) {
        let failure: Error;
        let final = false;
        try {
            const response = await request(url, { signal: AbortSignal.timeout(30_000), redirect: 'error' });
            if (response.ok)
                return new Uint8Array(await response.arrayBuffer());
            failure = new Error(`HTTP ${String(response.status)} for ${url}`);
            final = response.status < 500 && response.status !== 429;
        } catch (cause) {
            failure = new Error(`No complete answer for ${url}`, { cause });
        }
        const delay = RETRY_DELAYS[attempt];
        if (final || delay === undefined) throw failure;
        console.warn(`${failure.message}. Trying again in ${String(delay / 1_000)} s.`);
        await wait(delay);
    }
}

/**
 * Stage an entire snapshot on the destination filesystem. Only an explicit
 * update may derive new hashes. A failed transfer never touches the old tree.
 */
export async function fetchSpec(root: string, update?: string,
                                get: (url: string) => Promise<Uint8Array> = download): Promise<string> {
    const stage = join(root, STAGE);
    const next = join(stage, 'next');
    const previous = join(stage, 'previous');
    const target = join(root, 'spec');
    mkdirSync(stage); // exclusive, also guards the two directory renames
    try {
        const lock = update === undefined ? readLock(root) : undefined;
        const commit = update ?? lock!.commit;
        validateCommit(commit);
        const sha256: Record<string, string> = {};
        mkdirSync(join(next, 'test-vectors'), { recursive: true });

        for (const file of FILES) {
            const bytes = await get(`${UPSTREAM}/${commit}/MetrologicalCBOR/${file}`);
            sha256[file] = validate(file, bytes, lock?.sha256[file]);
            writeFileSync(join(next, file), bytes);
        }
        if (update !== undefined)
            writeFileSync(join(stage, LOCK), JSON.stringify({ commit, sha256 }, null, 2) + '\n');

        const replace = existsSync(target);
        if (replace) {
            checkContents(target);
            renameSync(target, previous);
        }
        try {
            renameSync(next, target);
            if (update !== undefined)
                renameSync(join(stage, LOCK), join(root, LOCK));
        } catch (error) {
            if (!existsSync(next)) renameSync(target, next);
            if (replace) renameSync(previous, target);
            throw error;
        }
        if (replace) rmSync(previous, { recursive: true });
        return commit;
    } finally {
        // Preserve the backup if rollback itself was interrupted.
        if (!existsSync(previous)) rmSync(stage, { recursive: true, force: true });
    }
}
