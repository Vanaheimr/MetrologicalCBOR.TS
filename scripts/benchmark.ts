import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { arch, cpus, platform } from 'node:os';
import { performance } from 'node:perf_hooks';
import { gzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import { parseArgs } from 'node:util';
import { summarize, workloads } from './workloads.js';

const { values } = parseArgs({ options: { quick: { type: 'boolean' } } });
const samples = values.quick ? 3 : 7;
const sizes = values.quick ? [1000] : [1000, 100000];
const bundle = readFileSync(new URL('../dist/index.js', import.meta.url));
const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as { version: string };
const rows = [];
for (const { name, operation, iterations, count, bytes } of workloads(sizes)) {
    const n = values.quick ? Math.min(iterations, 10) : iterations;
    const times = [];
    // One warm-up batch, then independent wall-clock samples per operation.
    for (let batch = 0; batch <= samples; batch++) {
        const start = performance.now();
        for (let i = 0; i < n; i++) operation();
        if (batch > 0) times.push((performance.now() - start) / n);
    }
    const row = { name, count, bytes, iterations: n, ...summarize(times, count), samplesMs: times };
    console.log(name, row.medianMs.toFixed(4), 'ms', row.readingsPerSecond, 'readings/s');
    rows.push(row);
}
const report = {
    library: pkg.version, node: process.version, os: platform(), architecture: arch(), cpu: cpus()[0]?.model,
    bundleBytes: bundle.length, gzipBytes: gzipSync(bundle).length,
    bundleSha256: createHash('sha256').update(bundle).digest('hex'),
    peakRssKiB: process.resourceUsage().maxRSS, rows,
};
const dir = new URL('../benchmarks/', import.meta.url);
mkdirSync(dir, { recursive: true });
writeFileSync(new URL(values.quick ? 'quick.json' : 'results.json', dir), JSON.stringify(report, null, 2));
