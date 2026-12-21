/*
 * Copyright (c) 2026 GraphDefined GmbH <achim.friedland@graphdefined.com>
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

import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { checkSpec, fetchSpec, FILES } from '../scripts/specification.js';

const first = '1'.repeat(40);
const second = '2'.repeat(40);
let root: string;
const lock = () => join(root, 'spec.lock.json');
const file = (name: string) => join(root, 'spec', name);

// The same path at a different commit gives different bytes. Preserve CRLF
// and non-ASCII text to detect accidental re-serialization while hashing.
function fixture(url: string): Promise<Uint8Array> {
    const name = basename(url);
    const text = name.endsWith('.json')
        ? JSON.stringify({ suite: basename(name, '.json'), cases: [{ id: url }] })
        : '# µ ' + url + '\r\n';
    return Promise.resolve(Buffer.from(text));
}

beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'mcbor-spec-'));
});

afterEach(() => {
    rmSync(root, { recursive: true, force: true });
});

describe('locked Whitepapers snapshot', () => {
    it('replays all eight inputs byte for byte and leaves the lock unchanged', async () => {
        await fetchSpec(root, first, fixture);
        const original = readFileSync(lock());
        rmSync(join(root, 'spec'), { recursive: true });
        expect(checkSpec(root, true)).toBeUndefined();
        expect(() => checkSpec(root)).toThrow(/README/);
        const urls: string[] = [];
        await fetchSpec(root, undefined, url => {
            urls.push(url);
            return fixture(url);
        });
        expect(urls).toEqual(FILES.map(name =>
            'https://raw.githubusercontent.com/OpenChargingTechnology/Whitepapers/' + first + '/MetrologicalCBOR/' + name));
        expect(urls).toHaveLength(8);
        expect(readFileSync(file('README.md'))).toEqual(await fixture(urls[0]!));
        expect(readFileSync(lock())).toEqual(original);
        expect(checkSpec(root)).toBe(first);
        await fetchSpec(root, second, fixture);
        expect(checkSpec(root)).toBe(second);
        expect(readFileSync(file('README.md'), 'utf8')).toContain(second);
    });

    it('rejects a partial or modified snapshot even when a bare checkout is allowed', async () => {
        await fetchSpec(root, first, fixture);
        const path = file('test-vectors/documents.json');
        writeFileSync(path, '{}');
        expect(() => checkSpec(root, true)).toThrow(/documents.json SHA-256/);
        rmSync(path);
        expect(() => checkSpec(root, true)).toThrow(/documents.json/);
    });

    it('refuses a branch name, a missing hash, an extra path or a malformed digest', async () => {
        await expect(fetchSpec(root, 'master', fixture)).rejects.toThrow(/commit/);
        await fetchSpec(root, first, fixture);
        const original = JSON.parse(readFileSync(lock(), 'utf8')) as { sha256: Record<string, string> };
        for (const sha256 of [{}, { ...original.sha256, '../other': first },
                              { ...original.sha256, 'README.md': 'broken' }]) {
            writeFileSync(lock(), JSON.stringify({ commit: first, sha256 }));
            expect(() => checkSpec(root)).toThrow(/SHA-256/);
        }
    });

    it('rejects even a one-byte difference from a pin before replacing the old tree', async () => {
        await fetchSpec(root, first, fixture);
        await expect(fetchSpec(root, undefined, async url =>
            Buffer.concat([await fixture(url), Buffer.from(' ')]))).rejects.toThrow(/README.md SHA-256/);
        expect(checkSpec(root)).toBe(first);
    });

    it('keeps the previous snapshot and lock on a failed last download', async () => {
        await fetchSpec(root, first, fixture);
        await expect(fetchSpec(root, second, url => {
            if (url.endsWith('json-to-cbor.json')) throw new Error('transfer interrupted');
            return fixture(url);
        })).rejects.toThrow('transfer interrupted');
        expect(checkSpec(root)).toBe(first);
        expect(existsSync(join(root, '.spec-fetch'))).toBe(false);
    });

    it.each([
        ['README.md', 'a proxy error page'],
        ['values.json', '{"suite":"documents","cases":[{}]}'],
        ['values.json', '{"suite":"values","cases":[]}'],
        ['values.json', '{'],
    ])('refuses a malformed %s during an explicit update (%s)', async (name, invalid) => {
        await fetchSpec(root, first, fixture);
        await expect(fetchSpec(root, second, url => url.endsWith(name)
            ? Promise.resolve(Buffer.from(invalid)) : fixture(url))).rejects.toThrow();
        expect(checkSpec(root)).toBe(first);
    });

    it('does not discard unrelated files or overwrite a concurrent transaction', async () => {
        await fetchSpec(root, first, fixture);
        writeFileSync(file('test-vectors/local.json'), 'local');
        await expect(fetchSpec(root, second, fixture)).rejects.toThrow(/unmanaged/);
        expect(readFileSync(file('test-vectors/local.json'), 'utf8')).toBe('local');
        mkdirSync(join(root, '.spec-fetch'));
        await expect(fetchSpec(root, second, fixture)).rejects.toThrow(/EEXIST/);
        expect(() => checkSpec(root, true)).toThrow(/interrupted/);
    });

    it('rolls back the directory when publishing the lock fails', async () => {
        await fetchSpec(root, first, fixture);
        const original = readFileSync(lock());
        rmSync(lock());
        mkdirSync(lock()); // rename of the staged lock onto this directory must fail
        await expect(fetchSpec(root, second, fixture)).rejects.toThrow();
        rmSync(lock(), { recursive: true });
        writeFileSync(lock(), original);
        expect(checkSpec(root)).toBe(first);
    });
});
