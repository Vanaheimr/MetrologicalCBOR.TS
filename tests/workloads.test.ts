import { describe, it, expect } from 'vitest';
import { summarize, workloads } from '../scripts/workloads.js';

describe('benchmark workloads', () => {
    it('checks fixture round trips and runs all operations without timing thresholds', () => {
        const rows = [...workloads([1, 1000])];
        expect(new Set(rows.map(row => row.name)).size).toBe(20);
        for (const row of rows) {
            expect(row.operation()).toBeDefined();
            expect(row.bytes).toBeGreaterThan(0);
        }
        expect(rows.at(-1)?.count).toBe(1000);
    });

    it('normalizes throughput by the number of readings, not the array count', () => {
        expect(summarize([7, 1, 3, 5], 100)).toEqual({ medianMs: 4, p95Ms: 7, readingsPerSecond: 25000 });
        expect(summarize([3, 1, 2], 1).medianMs).toBe(2);
        expect(() => summarize([], 1)).toThrow(RangeError);
        expect(() => summarize([0], 1)).toThrow(RangeError);
    });
});
