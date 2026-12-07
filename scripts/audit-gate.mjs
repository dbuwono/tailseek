import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const allowlist = [];

const blockingSeverities = new Set(['high', 'critical']);

const advisoryId = (advisory) => advisory.url?.match(/GHSA-[\w-]+/)?.[0] ?? String(advisory.source);

export function gate(report, allowed) {
  const found = new Map();
  for (const vulnerability of Object.values(report.vulnerabilities ?? {})) {
    for (const advisory of vulnerability.via) {
      if (typeof advisory === 'string' || !blockingSeverities.has(advisory.severity)) continue;
      found.set(advisoryId(advisory), `${advisory.severity} ${advisory.name}: ${advisory.title}`);
    }
  }
  const allowedIds = new Set(allowed.map((entry) => entry.id));
  return {
    blocked: [...found].filter(([id]) => !allowedIds.has(id)).map(([id, summary]) => `${id} ${summary}`),
    stale: [...allowedIds].filter((id) => !found.has(id)),
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const run = spawnSync('npm', ['audit', '--omit=dev', '--json'], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  const report = JSON.parse(run.stdout || '{}');
  if (report.error || !report.metadata) {
    console.error('npm audit did not return a report:', report.error?.summary ?? run.stderr);
    process.exit(1);
  }
  const { blocked, stale } = gate(report, allowlist);
  for (const line of blocked) console.error(`::error::Unallowed advisory ${line}`);
  for (const id of stale) console.error(`::error::Allowlisted advisory ${id} no longer appears; remove it from scripts/audit-gate.mjs`);
  if (blocked.length || stale.length) process.exit(1);
  console.log('No unallowed high or critical advisories.');
}
