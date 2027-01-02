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

import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import * as documented from '../scripts/typedoc/index.js';
import * as published from '../src/index.js';

it('keeps the TypeDoc entry point aligned with the public API and package comment', () => {
    expect(Object.keys(documented).sort()).toEqual(Object.keys(published).sort());
    const summary = (path: string) => {
        const source = readFileSync(new URL(path, import.meta.url), 'utf8').replaceAll('\r\n', '\n');
        return /\/\*\*.*?@packageDocumentation/s.exec(source)?.[0];
    };
    const original = summary('../src/index.ts');
    expect(original).toBeDefined();
    expect(summary('../scripts/typedoc/index.ts')).toBe(original);
});
