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

/** Development adapter for the versioned Metrological CBOR conformance protocol. */
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join }                                      from 'node:path';

import {
    McborError,
    decodeMetrologicalValue,
    encodeMetrologicalValue,
    formatMetrologicalValue,
    parseMetrologicalValue,
    mcborToJsonText,
    jsonTextToMcbor,
    decode,
    encodeToHex,
    bytesToHex,
    hexToBytes,
    type MetrologicalValue,
} from '../src/index.js';

export type Check = Record<string, unknown>;

const ok      = (): Check                    => ({ status: 'ok' });
const okHex   = (hex: string): Check         => ({ status: 'ok', hex });
const okText  = (text: string): Check        => ({ status: 'ok', text });
const okJson  = (json: string): Check        => ({ status: 'ok', json });

export function error(cause: unknown): Check {
    if (cause instanceof Error) {
        const code = (cause as { code?: unknown }).code;
        return { status: 'error', message: typeof code === 'string' ? `${code}: ${cause.message}` : cause.message };
    }
    return { status: 'error', message: String(cause) };
}

function capture(action: () => Check): Check {
    try {
        return action();
    }
    catch (cause) {
        return error(cause);
    }
}

// Only the operation under test can refuse input. In particular, failures
// while preparing a vector or encoding an accepted value are runner errors.
function readInput<T>(phase: 'decode' | 'parse' | 'toJson' | 'toCbor',
                      read: () => T, accepted: (value: T) => Check): Check {
    let value: T;
    try {
        value = read();
    }
    catch (cause) {
        if (cause instanceof McborError)
            return { status: 'rejected', phase, code: cause.code, message: cause.message };
        return error(cause);
    }
    return capture(() => accepted(value));
}


// ------------------------------------------------------------- primitives --

function encodeCanonical(value: MetrologicalValue): string {
    return bytesToHex(encodeMetrologicalValue(value));
}

function parseTextToHex(text: string): Check {
    return readInput('parse', () => parseMetrologicalValue(text), value => okHex(encodeCanonical(value)));
}

function jsonToCborHex(jsonText: string): Check {
    // `readings: 'auto'` explicitly, because that is what is being compared:
    // metrological-text.md Section 3 says a string that reads as a reading
    // converts back to one, and this library guesses nothing unless asked.
    // Leaving the default here would compare C#'s conversion against this
    // library declining to perform one.
    return readInput('toCbor', () => jsonTextToMcbor(jsonText, { readings: 'auto' }), bytes => okHex(bytesToHex(bytes)));
}


// ------------------------------------------------------------------ suites --

export interface VectorCase {
    id:           string;
    hex?:         string;
    text?:        string;
    parseTexts?:  { text: string }[];
    cborHex?:     string;
    maxOutputLength?: number;
    json?:        string;

}

function runValues(testCase: VectorCase, checks: Record<string, Check>): void {

    let value: MetrologicalValue | undefined;

    checks['decode'] = capture(() => {
        value = decodeMetrologicalValue(hexToBytes(testCase.hex!));
        return ok();
    });

    if (value !== undefined) {
        const decoded = value;
        checks['reencode']    = capture(() => okHex(encodeCanonical(decoded)));
        checks['format']      = capture(() => okText(formatMetrologicalValue(decoded)));
        checks['formatAscii'] = capture(() => okText(formatMetrologicalValue(decoded, { ascii: true })));
    }

    if (testCase.text !== undefined)
        checks['parse'] = parseTextToHex(testCase.text);

    testCase.parseTexts?.forEach((entry, index) => {
        checks[`parse:${index}`] = parseTextToHex(entry.text);
    });

}

function runValuesInvalid(testCase: VectorCase, checks: Record<string, Check>): void {

    if (testCase.hex !== undefined) {
        const bytes = hexToBytes(testCase.hex);
        checks['decode'] = readInput('decode', () => decodeMetrologicalValue(bytes), ok);
    }

    if (testCase.text !== undefined)
        checks['parse'] = parseTextToHex(testCase.text);

}

/**
 * Hand raw CBOR to the generic reader and record what happened.
 *
 * Everything else in this file goes through a metrological entry point, which
 * means the layer beneath - the CBOR reader itself - is only ever exercised on
 * bytes that were already going to be a reading. These cases exercise it
 * directly: a text string that is not UTF-8 and a document nested past any
 * sensible bound are refused by the reader, not by anything above it.
 *
 * The re-encoded bytes are recorded for the accepted cases as well, so that
 * "both accepted it" is not mistaken for "both read the same thing".
 */
function runCborRobustness(testCase: VectorCase, checks: Record<string, Check>): void {

    const bytes = hexToBytes(testCase.hex!);
    checks['decode'] = readInput('decode', () => decode(bytes), value => okHex(encodeToHex(value)));

}

/**
 * Encode a value with this library's DEFAULT writer options.
 *
 * There is nothing to choose here: `encodeMetrologicalValue` writes through
 * `encode`, whose default is `mapKeys: 'sorted'`, and no option makes it write
 * otherwise. That is the whole reason this suite exists — the other side *does*
 * have a choice, its default is the non-deterministic one, and every other
 * comparison in this project hands it `Canonical` explicitly. This records what
 * a caller who asked for nothing in particular gets, on both sides.
 */
function runDefaultEncoding(testCase: VectorCase, checks: Record<string, Check>): void {

    checks['defaultEncoding'] = capture(() =>
        okHex(bytesToHex(encodeMetrologicalValue(parseMetrologicalValue(testCase.text!)))));

}

/**
 * Convert a JSON document with this library's DEFAULT options.
 *
 * Deliberately *not* the `readings: 'auto'` that `jsonToCborHex` passes, and
 * that is the entire point of the suite. Every other JSON comparison in this
 * project asks for the conversion `metrological-text.md` Section 3.2
 * describes, so a suite that overrides the default can never see a divergence
 * in it — which is not hypothetical: the two implementations disagreed about
 * this exact default for a day and nothing here noticed.
 */
function runDefaultReadings(testCase: VectorCase, checks: Record<string, Check>): void {

    checks['defaultReadings'] = capture(() => okHex(bytesToHex(jsonTextToMcbor(testCase.json!))));

}

function runJsonLimits(testCase: VectorCase, checks: Record<string, Check>): void {

    const item = decode(hexToBytes(testCase.cborHex!));
    const maxOutputLength = testCase.maxOutputLength!;
    try {
        checks['toJson'] = okJson(mcborToJsonText(item, { maxOutputLength }));
    }
    catch (cause) {
        if (!(cause instanceof McborError) || cause.code !== 'ERR_JSON_LIMIT_EXCEEDED')
            throw cause;
        checks['toJson'] = { status: 'rejected', phase: 'toJson', code: cause.code, message: cause.message };
    }

}

function runDocuments(testCase: VectorCase, checks: Record<string, Check>): void {

    const bytes = hexToBytes(testCase.cborHex!);
    const result = readInput('toJson', () => mcborToJsonText(bytes), okJson);
    checks['toJson'] = result;
    if (typeof result['json'] === 'string')
        checks['roundtrip'] = jsonToCborHex(result['json']);

}

/**
 * String escapes, in whichever direction the case names.
 *
 * The reading direction is the one that matters: this implementation carries
 * its own JSON reader, and therefore its own unescaper, which no vector in this
 * project had ever reached - not one of the JSON-carrying cases contained a
 * backslash. The writing direction records what each side produces without
 * insisting they agree, because JSON permits several spellings of one string;
 * what has to hold is that each reads its own output back.
 */
function runJsonEscapes(testCase: VectorCase, checks: Record<string, Check>): void {

    if (testCase.json !== undefined)
        checks['toCbor'] = jsonToCborHex(testCase.json);

    if (testCase.cborHex !== undefined)
        runDocuments(testCase, checks);

}

function runJsonToCbor(testCase: VectorCase, checks: Record<string, Check>): void {
    checks['toCbor'] = jsonToCborHex(testCase.json!);
}

function runParseTexts(testCase: VectorCase, checks: Record<string, Check>): void {
    checks['parse'] = parseTextToHex(testCase.text!);
}


const operations: Record<string, (item: VectorCase, checks: Record<string, Check>) => void> = {
    'values': runValues,
    'coverage-factors': runValues,
    'values-invalid': runValuesInvalid,
    'cbor-robustness': runCborRobustness,
    'default-encoding': runDefaultEncoding,
    'default-readings': runDefaultReadings,
    'documents': runDocuments,
    'json-to-cbor': runJsonToCbor,
    'json-escapes': runJsonEscapes,
    'json-tags': runDocuments,
    'json-limits': runJsonLimits,
    'parse-texts': runParseTexts,
};

export const PROTOCOL_VERSION = 1;

/** Only the four suites published with the specification are fetched here. */
export function annexFiles(profile: string, dir: string): string[] {
    if (!['mcbor', 'json', 'all'].includes(profile))
        throw new Error('Unsupported profile ' + profile);
    const suites = [
        ...(profile === 'json' ? [] : ['values', 'values-invalid']),
        ...(profile === 'mcbor' ? [] : ['documents', 'json-to-cbor']),
    ];
    return suites.map(name => join(dir, name + '.json'));
}

type Extension = (suite: string, item: VectorCase, checks: Record<string, Check>, directory: string) => void;

/** Return a recording. The caller owns expectations and verdicts. */
export function record(files: readonly string[], extension?: Extension) {
    if (files.length === 0)
        throw new Error('No vector files supplied');
    const results: Record<string, Record<string, Check>> = {};
    const inputSha256: string[] = [];
    for (const file of files) {
        const bytes = readFileSync(file);
        const root = JSON.parse(bytes.toString('utf8')) as { suite?: string; cases?: VectorCase[] };
        if (typeof root.suite !== 'string' || !root.suite || !Array.isArray(root.cases))
            throw new Error('Invalid vector file ' + file);
        inputSha256.push(createHash('sha256').update(bytes).digest('hex'));
        const operation = Object.hasOwn(operations, root.suite) ? operations[root.suite] : undefined;
        if (!operation && !extension)
            throw new Error('Unsupported suite ' + root.suite);
        for (const item of root.cases) {
            if (typeof item.id !== 'string' || !item.id)
                throw new Error('Missing case id in ' + file);
            const key = root.suite + ':' + item.id;
            if (Object.hasOwn(results, key))
                throw new Error('Duplicate case ' + key);
            const checks: Record<string, Check> = {};
            try {
                if (operation) operation(item, checks);
                else extension!(root.suite, item, checks, dirname(file));
            }
            catch (cause) {
                checks['runner'] = error(cause);
            }
            results[key] = checks;
        }
    }
    const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as { version: string };
    return { protocolVersion: PROTOCOL_VERSION, runner: 'typescript', implementation: 'MetrologicalCBOR.TS',
             version: pkg.version, runtime: process.version, inputSha256, results };
}

export function run(args: readonly string[], extension?: Extension): void {
    let options = args;
    if (args[0] === '--protocol') {
        if (args[1] !== String(PROTOCOL_VERSION)) throw new Error('Unsupported runner protocol');
        options = args.slice(2);
    }
    const [output, ...inputs] = options;
    if (!output || inputs.length === 0)
        throw new Error('Expected <output.json> <vectorFileOrDir> [more...]');
    const files = inputs.flatMap(input => statSync(input).isDirectory()
        ? readdirSync(input).filter(name => name.endsWith('.json') && name !== 'cose-x509-corpus.json')
                            .sort().map(name => join(input, name))
        : [input]);
    const recording = record(files, extension);
    writeFileSync(output, JSON.stringify(recording, null, 2), 'utf8');
    console.log('typescript runner: ' + String(Object.keys(recording.results).length) + ' cases -> ' + output);
}
