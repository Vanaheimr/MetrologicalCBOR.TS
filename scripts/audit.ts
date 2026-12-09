/*
 * Copyright (c) 2026 GraphDefined GmbH <achim.friedland@graphdefined.com>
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
 * Audits the dependency tree, as `npm audit --audit-level=moderate` would,
 * except for the advisories listed in `ACCEPTED` below.
 *
 *   npm run check:audit
 *
 * An advisory is let through only on the package it is listed for, and only
 * while every package that pulls that package in is one the entry names. The
 * same advisory reached through anything else, every other advisory of
 * moderate severity or above, and a package that brings its own advisories
 * fail the run as before. An accepted advisory that no longer turns up is
 * reported, so that its entry is deleted rather than kept out of habit.
 *
 * The list is meant to be short and to empty itself. Each entry says why it is
 * there and what will close it.
 */

import { spawnSync } from 'node:child_process';

interface Accepted {
    /** The package the advisories are reported on. */
    readonly package:    string;
    /** The advisories accepted on it, by their GHSA identifier. */
    readonly advisories: readonly string[];
    /** The only packages allowed to pull it in. */
    readonly via:        readonly string[];
    /** Why, and what will close it. */
    readonly reason:     string;
}

const ACCEPTED: readonly Accepted[] = [
    {
        package:    'minimatch',
        advisories: ['GHSA-g3hv-75wg-m249', 'GHSA-c859-jr93-m5j4'],
        via:        ['typedoc'],
        reason:     'typedoc 0.28.20 asks for minimatch ^10 and calls Minimatch.prototype.matchOne, ' +
                    'which minimatch 11 no longer has, so the fixed releases break docs:api. ' +
                    'typedoc only matches the globs of this repository\'s own typedoc.json. ' +
                    'Closes when typedoc accepts minimatch 11: https://github.com/TypeStrong/typedoc/issues/3150',
    },
];

const FAILING = new Set(['moderate', 'high', 'critical']);

interface Advisory {
    readonly title:    string;
    readonly url:      string;
    readonly severity: string;
}

interface Vulnerability {
    readonly name:     string;
    readonly severity: string;
    readonly via:      readonly (string | Advisory)[];
    readonly effects:  readonly string[];
}

// One command string rather than arguments: Windows needs the shell to find
// npm.cmd, and Node no longer wants arguments passed alongside a shell.
const run = spawnSync('npm audit --json', { encoding: 'utf8', shell: true });
if (run.error)
    throw run.error;

const report = JSON.parse(run.stdout) as { vulnerabilities?: Record<string, Vulnerability> };
const found  = Object.values(report.vulnerabilities ?? {});

const ghsa     = (advisory: Advisory): string => advisory.url.split('/').pop() ?? advisory.url;
const failures = [] as string[];
const accepted = [] as string[];
const seen     = new Set<string>();

for (const vulnerability of found) {

    const advisories = vulnerability.via.filter((via): via is Advisory => typeof via !== 'string');
    const entry      = ACCEPTED.find(a => a.package === vulnerability.name);
    const strayVia   = entry ? vulnerability.effects.filter(effect => !entry.via.includes(effect)) : [];

    for (const advisory of advisories) {
        const id = ghsa(advisory);
        if (entry?.advisories.includes(id))
            seen.add(`${entry.package} ${id}`);
        if (entry?.advisories.includes(id) && strayVia.length === 0) {
            accepted.push(`${vulnerability.name}: ${id} (${advisory.severity}), only through ${vulnerability.effects.join(', ')}`);
        }
        else if (FAILING.has(advisory.severity))
            failures.push(`${vulnerability.name}: ${id} (${advisory.severity}) ${advisory.title}` +
                          (strayVia.length > 0 ? ` — also through ${strayVia.join(', ')}` : ''));
    }

    // A package listed only because what it depends on is affected carries no
    // advisory of its own. It is fine exactly when everything it is affected
    // through was let through above, which the loop over that package decides.
    const through = vulnerability.via.filter((via): via is string => typeof via === 'string');
    for (const name of through)
        if (!found.some(v => v.name === name))
            failures.push(`${vulnerability.name}: affected through ${name}, which the report does not list`);
}

for (const line of accepted)
    console.log(`accepted  ${line}`);

for (const entry of ACCEPTED)
    for (const id of entry.advisories)
        if (!seen.has(`${entry.package} ${id}`))
            console.log(`::warning::${entry.package} ${id} is accepted in scripts/audit.ts but no longer reported. Delete its entry.`);

if (failures.length > 0) {
    for (const line of failures)
        console.log(`::error::${line}`);
    console.log(`\n${String(failures.length)} finding(s) of moderate severity or above. Run \`npm audit\` for the full report.`);
    process.exit(1);
}

console.log(found.length === 0
    ? 'npm audit found nothing.'
    : 'Nothing but the accepted findings above. Their reasons are in scripts/audit.ts.');
