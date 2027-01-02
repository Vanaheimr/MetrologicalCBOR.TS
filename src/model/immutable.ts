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

import { Stamp } from '../stamp.js';

// Public model types are structural. A caller can pass a frozen record with
// mutable children, so Object.isFrozen alone cannot establish ownership.
// Only reuse records built here from immutable components.
class Snapshot extends Stamp {

    readonly #owned: undefined;

    static has(record: object): boolean {
        return #owned in record;
    }

}

/** Freeze a newly constructed record whose children are already immutable. */
export function freezeModel<const T extends object>(record: T): Readonly<T> {
    return Object.freeze(new Snapshot(record) as object as T);
}

/** Whether a model factory has already taken a snapshot of this record. */
export function isSnapshot(record: object): boolean {
    return Snapshot.has(record);
}
