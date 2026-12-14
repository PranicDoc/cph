import { test } from 'node:test';
import assert from 'node:assert/strict';
import { patientSuffix } from './suffix.mjs';

const ci = { GITHUB_RUN_ID: '77', GITHUB_RUN_ATTEMPT: '2' };

test('a retry inside one run gets its own patient', () => {
  const first = patientSuffix({ ...ci, E2E_ATTEMPT: '1' });
  const second = patientSuffix({ ...ci, E2E_ATTEMPT: '2' });
  assert.equal(first, '77-2-r1');
  assert.equal(second, '77-2-r2');
});

test('without E2E_ATTEMPT the name is as before', () => {
  assert.equal(patientSuffix(ci), '77-2');
  assert.equal(patientSuffix({}, () => 1234), 'local-1234');
});
