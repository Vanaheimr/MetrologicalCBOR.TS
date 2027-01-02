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

import { uncertainty } from '../../src/model/uncertainty.js';
import { metrologicalValue } from '../../src/model/value.js';
import type { MetrologicalValue } from '../../src/model/value.js';

// Independent expectation for Section 2.5. Remove only an explicit one.
// Avoid the production formatter and decimal comparator in the test oracle.
export function afterText(value: MetrologicalValue): MetrologicalValue {
    const u = value.uncertainty;
    const k = u?.coverageFactor;
    if (!u || !k)
        return value;
    const unity = k.kind === 'int'
        ? k.value === 1n
        : k.exponent <= 0 && k.mantissa === 10n ** BigInt(-k.exponent);
    return unity ? metrologicalValue({ ...value, uncertainty: uncertainty({ ...u, coverageFactor: undefined }) })
                 : value;
}
