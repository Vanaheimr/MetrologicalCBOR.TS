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

/**
 * The base of a class that adds a private field to an object it did not make.
 *
 * A constructor may return another object, and the private fields of a
 * subclass are then installed on that one. The field is invisible: it is not
 * a property, so it neither appears in the public types nor in a comparison,
 * a spread or `JSON.stringify`, and it is not copied along with the object.
 *
 * A WeakMap or a WeakSet says the same thing and is what stood here first.
 * Filling one for every decoded item made reading CBOR five times slower,
 * for information that only an error message needs.
 *
 * An object can be stamped once, and before it is frozen. Use what `new`
 * returns, which is the target itself: a bundler may drop a `new` expression
 * whose result nobody looks at.
 */
export class Stamp {

    constructor(target: object) {
        return target;
    }

}
