import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import withConfig, { missingRequiredEnv } from './app.config.js';

const exampleFile = (contents) => {
  const path = join(mkdtempSync(join(tmpdir(), 'env-example-')), '.env.example');
  writeFileSync(path, contents);
  return path;
};

test('a required key the environment lacks, or holds empty, is reported', () => {
  const path = exampleFile('# NOT_A_KEY=\n\nEXPO_PUBLIC_A=\nEXPO_PUBLIC_B=x\nEXPO_PUBLIC_C= # optional\n');

  assert.deepEqual(missingRequiredEnv({ EXPO_PUBLIC_A: '' }, path), ['EXPO_PUBLIC_A', 'EXPO_PUBLIC_B']);
  assert.deepEqual(missingRequiredEnv({ EXPO_PUBLIC_A: '1', EXPO_PUBLIC_B: '2' }, path), []);
});

test('the real .env.example parses to the keys a build needs', () => {
  assert.deepEqual(missingRequiredEnv({}), ['EXPO_PUBLIC_CLUSTER']);
});

const evaluate = (env) => {
  const saved = { ...process.env };
  delete process.env.EAS_BUILD;
  delete process.env.APP_VARIANT;
  Object.assign(process.env, env);
  try {
    return withConfig({ config: JSON.parse(readFileSync('./app.json', 'utf8')).expo });
  } finally {
    process.env = saved;
  }
};

test('the dev variant installs beside the release app', () => {
  const dev = evaluate({ APP_VARIANT: 'dev' });

  assert.equal(dev.android.package, 'io.monklabs.tailseek.dev');
  assert.equal(dev.name, 'Tailseek Dev');
  assert.equal(dev.scheme, 'tailseek-dev');
});

test('without a variant the build is the release app', () => {
  const release = evaluate({});

  assert.equal(release.android.package, 'io.monklabs.tailseek');
  assert.equal(release.name, 'Tailseek');
});

test('an EAS build with a required key missing is refused', () => {
  assert.throws(() => evaluate({ EAS_BUILD: 'true', EXPO_PUBLIC_CLUSTER: '' }), /EXPO_PUBLIC_CLUSTER/);
});
