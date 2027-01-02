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

import { McborError } from '../errors.js';
import { bytesToHex } from '../cbor/hex.js';
import { encode } from '../cbor/writer.js';
import { decode } from '../cbor/reader.js';
import { failAt, type Step } from '../cbor/location.js';
import type { CborValue } from '../cbor/types.js';
import type { ToJsonOptions } from './to-json.js';
import { toJsonPointer, type JsonPath } from './types.js';

/** JSON conversion is permissive unless the caller requests strict decoding. */
export function strictReadings(options: ToJsonOptions): boolean {
    return options.strict ?? options.cbor?.strict ?? false;
}

/** Room for the hexadecimal form of the longest byte string the reader accepts by default, twice over. */
const DEFAULT_MAX_OUTPUT_LENGTH = 64 * 1024 * 1024;

/**
 * Counts the output of one conversion (specification Section 7).
 *
 * The decoder limits bound the input, and the output is not proportional to
 * it: a decimal fraction of six bytes may state 65,536 decimal places. Each
 * piece is counted before it is joined to the rest, so a document that is
 * refused has cost one piece more than the limit at most.
 */
export class OutputBudget {

    readonly #limit: number;
    #spent = 0;

    constructor(options: ToJsonOptions) {
        this.#limit = options.maxOutputLength ?? DEFAULT_MAX_OUTPUT_LENGTH;
        if (!Number.isSafeInteger(this.#limit) || this.#limit < 0)
            throw new RangeError('maxOutputLength must be a non-negative safe integer.');
    }

    /** Count characters that are written without passing through {@link take}. */
    spend(characters: number): void {
        this.#spent += characters;
        if (this.#spent > this.#limit)
            throw new McborError('ERR_JSON_LIMIT_EXCEEDED',
                                 `The JSON output is longer than ${String(this.#limit)} characters.`,
                                 { clause: '7' });
    }

    /** Count a piece of output and hand it back. */
    take(text: string): string {
        this.spend(text.length);
        return text;
    }

}

/** Preserve the decoder's actual map keys. A reading becomes one JSON string. */
export function document(input: Uint8Array | CborValue, options: ToJsonOptions): CborValue {
    if (!(input instanceof Uint8Array)) return input;
    try {
        return decode(input, { ...options.cbor, strict: options.cbor?.strict ?? strictReadings(options) });
    } catch (error) {
        documentFailure(error, options);
    }
}

/** Map writer failures such as duplicate object names back to JSON. */
export function encodeDocument(item: CborValue): Uint8Array {
    try {
        return encode(item);
    } catch (error) {
        documentFailure(error);
    }
}

function documentFailure(error: unknown, options: ToJsonOptions = {}): never {
    if (error instanceof McborError && error.cborPath) {
        const path: (string | number)[] = [];
        for (const step of error.cborPath) {
            if (step.kind === 'index') path.push(step.index);
            else if (step.kind === 'key') {
                const name = keyName(step.key, options);
                if (name === undefined) break;
                path.push(name);
            } else if (step.tag !== 55799n) break;
        }
        Object.assign(error, { jsonPointer: toJsonPointer(path) });
    }
    throw error;
}

function annotate(error: McborError, path: JsonPath, clause: string): void {
    if (error.jsonPointer === undefined)
        Object.assign(error, { jsonPointer: toJsonPointer(path) });
    if (error.clause === undefined && error.code.startsWith('ERR_JSON_'))
        Object.assign(error, { specification: 'metrological-text.md', clause });
}

/** Keep the first JSON location, even when an enclosing container also fails. */
export function inputFailure(error: unknown, path: JsonPath, text?: string, start?: number): never {
    if (error instanceof McborError) {
        annotate(error, path, '3.2');
        if (error.offset === undefined && text !== undefined)
            Object.assign(error, { offset: new TextEncoder().encode(text.slice(0, start)).length });
    }
    throw error;
}

/** Preserve both coordinate systems for errors mapping CBOR into JSON. */
export function outputFailure(error: unknown, item: CborValue, path: JsonPath, step?: Step): never {
    if (error instanceof McborError)
        annotate(error, path, '3.1');
    failAt(error, item, step);
}

/** A failed decode can only project the prefix of a path that has a JSON spelling. */
function keyName(key: CborValue, options: ToJsonOptions): string | undefined {
    if (key.type === 'text') return key.value;
    if (options.mapKeys !== 'stringify') return undefined;
    switch (key.type) {
        case 'int':   return key.value.toString();
        case 'bool':  return key.value ? 'true' : 'false';
        case 'null':  return 'null';
        case 'bytes': return "h'" + bytesToHex(key.value).toLowerCase() + "'";
        case 'array':
        case 'map':
        case 'tag':
        case 'float':
        case 'simple':
        case 'undefined':
            return undefined;
    }
}

/** Attribute refused keys and collisions to the offending key in both APIs. */
export function memberName(key: CborValue, path: JsonPath, options: ToJsonOptions,
                           taken: (name: string) => boolean): string {
    const name = keyName(key, options);
    if (name === undefined) {
        const hint = options.mapKeys === 'stringify' ? '' : ' Set mapKeys to "stringify" to write it in diagnostic notation.';
        const error = new McborError('ERR_JSON_KEY', 'A map key of type ' + key.type + ' cannot name a JSON member.' + hint);
        outputFailure(error, key, path, key);
    }
    if (taken(name)) {
        const error = new McborError('ERR_JSON_KEY', 'Two map keys become the same JSON name ' + JSON.stringify(name) + '.');
        outputFailure(error, key, [...path, name], key);
    }
    return name;
}
