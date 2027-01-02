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
import { Stamp } from '../stamp.js';
import type { CborValue } from './types.js';
import type { CborPathSegment } from './walk.js';

// Keep locations off the public value model and do not retain the input buffer.
class Located extends Stamp {

    readonly #offset: number;

    constructor(item: CborValue, offset: number) {
        super(item);
        this.#offset = offset;
    }

    static offsetOf(item: CborValue): number | undefined {
        return #offset in item ? item.#offset : undefined;
    }

}

/** Remember the first byte of a decoded item, including non-canonical inputs. */
export function located(item: CborValue, start: number): CborValue {
    return new Located(item, start) as object as CborValue;
}

/** An array index, a tag number or an actual map key. */
export type Step = number | bigint | CborValue;

function segment(step: Step): CborPathSegment {
    if (typeof step === 'number') return { kind: 'index', index: step };
    if (typeof step === 'bigint') return { kind: 'tag', tag: step };
    return { kind: 'key', key: step };
}

/** Enrich the original exception as the stack unwinds. Keep the innermost offset. */
export function failAt(error: unknown, item?: CborValue, step?: Step): never {
    if (error instanceof McborError) {
        const path = error.cborPath ?? [];
        Object.assign(error, {
            offset:   error.offset ?? (item && Located.offsetOf(item)),
            cborPath: step === undefined ? path : [segment(step), ...path],
        });
    }
    throw error;
}

/** Run a semantic check on a child item without allocating a path on success. */
export function at<T>(item: CborValue, step: Step | undefined, check: () => T): T {
    try {
        return check();
    } catch (error) {
        failAt(error, item, step);
    }
}
