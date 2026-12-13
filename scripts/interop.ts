/** Differential test against an independent protocol-v1 Python runner.
 * No external checkout or interpreter is needed by the library at runtime.
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { record } from './conformance.js';
import { bytesToHex, encodeMetrologicalValue, parseMetrologicalValue } from '../src/index.js';

const runner = process.argv[2];
if (!runner) throw new Error('Supply the path to the Python protocol-v1 runner.');
const dir = mkdtempSync(join(tmpdir(), 'mcbor-interop-'));
try {
    const texts = ['(0.10 ±0.01) kWh, p=0.95, dist=rectangular',
                   '(12 ±1) V, k=2, dist=student-t, ν=5', '12.30 Pa·m^1/2', '1.23 µA',
                   '9'.repeat(1000) + ' A', '-0.' + '0'.repeat(9999) + '1 V'];
    for (const width of [5, 8, 16, 32, 53, 63, 64, 128, 1024, 3321]) {
        for (const offset of [-1n, 0n, 1n]) {
            const n = (1n << BigInt(width)) + offset;
            texts.push(String(n) + ' A', '-' + String(n) + ' A', '0.' + String(n) + ' V');
        }
    }
    const cases = texts.map((text, index) => ({
        id: 'value-' + String(index), text,
        hex: bytesToHex(encodeMetrologicalValue(parseMetrologicalValue(text))),
    }));
    const input = join(dir, 'values.json');
    const output = join(dir, 'python.json');
    writeFileSync(input, JSON.stringify({ suite: 'values', cases }));
    const local = record([input]);
    execFileSync(process.platform === 'win32' ? 'python' : 'python3',
                 ['-B', resolve(runner), '--protocol', '1', output, input]);
    const peer = JSON.parse(readFileSync(output, 'utf8')) as typeof local;
    assert.equal(peer.runner, 'python');
    assert.equal(peer.protocolVersion, local.protocolVersion);
    assert.deepEqual(peer.inputSha256, local.inputSha256);
    assert.deepEqual(Object.keys(peer.results).sort(), Object.keys(local.results).sort());
    for (const { id, hex, text } of cases) {
        const expected = {
            decode: { status: 'ok' }, parse: { status: 'ok', hex },
            reencode: { status: 'ok', hex }, format: { status: 'ok', text },
        };
        const key = 'values:' + id;
        assert.deepEqual(peer.results[key], expected, 'Python mismatch for ' + key);
        for (const [name, check] of Object.entries(expected))
            assert.deepEqual(local.results[key]?.[name], check, 'TypeScript mismatch for ' + key);
    }
    console.log(String(cases.length) + ' generated readings agree on bytes and text.');
}
finally {
    rmSync(dir, { recursive: true, force: true });
}
