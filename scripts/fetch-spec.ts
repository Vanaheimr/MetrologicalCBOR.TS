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

import { fileURLToPath } from 'node:url';
import { checkSpec, fetchSpec } from './specification.js';

const args = process.argv.slice(2);

async function main(): Promise<void> {
    const dir = fileURLToPath(new URL('../', import.meta.url));
    if (args.length === 1 && (args[0] === '--check' || args[0] === '--if-present')) {
        const commit = checkSpec(dir, args[0] === '--if-present');
        console.log(commit ? 'Verified specification ' + commit : 'Bare checkout. No specification installed.');
        return;
    }
    if (args.length && (args.length !== 2 || args[0] !== '--update'))
        throw new Error('Usage: fetch-spec.ts [--check | --if-present | --update <commit SHA>]');
    const commit = await fetchSpec(dir, args[1]);
    console.log('Installed specification ' + commit);
}

await main();
