/** Fixed development workloads. Validate each fixture outside the timed region. */
import assert from 'node:assert/strict';
import {
    bytesToHex, decodeMetrologicalValue, encodeMetrologicalValue, formatMetrologicalValue,
    jsonTextToMcbor, mcborToJsonText, parseMetrologicalValue,
} from '../src/index.js';

export interface Workload {
    name: string;
    count: number;
    iterations: number;
    bytes: number;
    operation: () => unknown;
}

export const examples = [
    ['energy', '1234.50 kWh'],
    ['uncertainty', '(230.00 ±0.12) V, k=2, p=0.95, dist=normal, ν=45'],
    ['product', '4.5 nV·Hz^-1/2'],
    ['bignum', '9'.repeat(1000) + ' A'],
] as const;

export function* workloads(sizes: readonly number[]): Generator<Workload> {
    for (const [label, text] of examples) {
        const value = parseMetrologicalValue(text);
        const wire = encodeMetrologicalValue(value);
        const decoded = decodeMetrologicalValue(wire);
        assert.equal(formatMetrologicalValue(decoded), text);
        assert.equal(bytesToHex(encodeMetrologicalValue(decoded)), bytesToHex(wire));
        const base = { bytes: wire.length, count: 1, iterations: label === 'bignum' ? 100 : 1000 };
        yield { ...base, name: label + '/encode', operation: () => encodeMetrologicalValue(value) };
        yield { ...base, name: label + '/decode', operation: () => decodeMetrologicalValue(wire) };
        yield { ...base, name: label + '/parse', operation: () => parseMetrologicalValue(text) };
        yield { ...base, name: label + '/format', operation: () => formatMetrologicalValue(value) };
    }
    const options = { readings: 'auto' } as const;
    for (const count of sizes) {
        const text = JSON.stringify(Array.from({ length: count }, (_, i) => String(i) + '.10 kWh'));
        const wire = jsonTextToMcbor(text, options);
        assert.equal(mcborToJsonText(wire), text);
        const base = { bytes: wire.length, count, iterations: 1 };
        yield { ...base, name: 'json/encode/' + String(count), operation: () => jsonTextToMcbor(text, options) };
        yield { ...base, name: 'json/decode/' + String(count), operation: () => mcborToJsonText(wire) };
    }
}

export function summarize(times: readonly number[], count: number) {
    if (!times.length || times.some(t => !Number.isFinite(t) || t <= 0))
        throw new RangeError('Expected positive sample durations.');
    const ordered = [...times].sort((a, b) => a - b);
    const medianMs = (ordered[Math.floor((ordered.length - 1) / 2)]! + ordered[Math.floor(ordered.length / 2)]!) / 2;
    const p95Ms = ordered[Math.ceil(ordered.length * 0.95) - 1]!;
    return { medianMs, p95Ms, readingsPerSecond: Math.round(count * 1000 / medianMs) };
}
