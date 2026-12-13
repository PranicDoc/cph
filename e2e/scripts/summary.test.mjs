import { test } from 'node:test';
import assert from 'node:assert/strict';
import { summarize } from './summary.mjs';

const spec = (file, title, status, steps = [], error) =>
  ({ title, file, tests: [{ status, results: [{ error, steps }] }] });
const report = (...specs) => ({ suites: [{ file: specs[0]?.file, specs, suites: [] }], errors: [] });

test('splits tests into feature and regression by file', () => {
  const out = summarize(report(spec('a.spec.ts', 'feature test', 'expected'),
    spec('b.spec.ts', 'regression test', 'expected')), ['e2e/tests/a.spec.ts']);
  assert.equal(out.ok, true);
  const [feature, regression] = out.markdown.split('### Regression');
  assert.match(feature, /feature test/);
  assert.doesNotMatch(feature, /regression test/);
  assert.match(regression, /regression test/);
});

test('shows none for an empty set', () => {
  const out = summarize(report(spec('b.spec.ts', 'regression test', 'expected')), []);
  assert.equal(out.ok, true);
  assert.match(out.markdown.split('### Regression')[0], /none/);
  assert.match(out.markdown.split('### Regression')[1], /regression test/);
});

test('fails and names the failed step', () => {
  const steps = [{ title: 'sign in' }, { title: 'submit registration', error: { message: 'boom' } }];
  const out = summarize(report(spec('a.spec.ts', 'broken', 'unexpected', steps, { message: 'boom' })), []);
  assert.equal(out.ok, false);
  assert.match(out.markdown, /submit registration/);
  assert.match(out.markdown, /boom/);
});

test('fails when the report is missing or lists no tests', () => {
  assert.equal(summarize(null, []).ok, false);
  assert.match(summarize(null, []).markdown, /no results file/);
  assert.equal(summarize({ suites: [], errors: [] }, []).ok, false);
  assert.match(summarize({ suites: [], errors: [] }, []).markdown, /no tests ran/);
  assert.equal(summarize({ suites: [], errors: [{ message: 'config broke' }] }, []).ok, false);
});
