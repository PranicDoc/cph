import { existsSync, readFileSync, appendFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const ANSI = /\u001b\[[0-9;]*m/g;
const norm = (p) => String(p || '').replace(/\\/g, '/');
const cell = (s) => String(s).replace(/\|/g, '\\|');
const firstLine = (s) => String(s || '').replace(ANSI, '').split('\n')[0];

// Every test under the suites, nested ones included: { title, file, status, result }.
function collect(suite, fallbackFile, rows) {
  const file = norm(suite.file || fallbackFile);
  for (const spec of suite.specs || []) {
    for (const test of spec.tests || []) {
      rows.push({ title: spec.title, file: norm(spec.file || file), status: test.status, result: (test.results || []).at(-1) || {} });
    }
  }
  for (const child of suite.suites || []) collect(child, file, rows);
  return rows;
}

// Depth-first: the first step with an error.
function failedStep(steps = []) {
  for (const step of steps) {
    const inner = failedStep(step.steps);
    if (inner) return inner;
    if (step.error) return step.title;
  }
  return null;
}

export function summarize(report, featureFiles) {
  if (!report) return { ok: false, markdown: '## End-to-end results\n\n**Failed:** no results file' };
  const features = new Set(featureFiles.map((f) => norm(f).replace(/^e2e\/tests\//, '')));
  const rows = (report.suites || []).flatMap((s) => collect(s, '', []));
  const passed = (r) => r.status === 'expected';
  const ok = (report.errors || []).length === 0 && rows.length > 0 && rows.every(passed);

  const section = (name, list) => {
    const n = list.filter(passed).length;
    const body = list.length === 0 ? 'none' : ['| Test | File | Result |', '| --- | --- | --- |',
      ...list.map((r) => `| ${cell(r.title)} | ${cell(r.file)} | ${passed(r) ? 'passed' : r.status === 'skipped' ? 'skipped' : 'failed'} |`)].join('\n');
    return [`### ${name} (${n} passed, ${list.length - n} failed)`, '', body, ''];
  };
  const lines = ['## End-to-end results', ''];
  lines.push(...section('Feature', rows.filter((r) => features.has(r.file))));
  lines.push(...section('Regression', rows.filter((r) => !features.has(r.file))));

  const bad = rows.filter((r) => !passed(r));
  if (bad.length) {
    lines.push('### Failures', '');
    for (const r of bad) {
      lines.push(`- ${cell(r.title)} (${cell(r.file)}): step \`${failedStep(r.result.steps) || 'none'}\`. ${firstLine(r.result.error?.message)}`);
    }
    lines.push('');
  }
  for (const e of report.errors || []) lines.push(`**Error:** ${firstLine(e.message)}`, '');
  if (rows.length === 0) lines.push('**Failed:** no tests ran', '');
  return { ok, markdown: lines.join('\n') };
}

// CLI: only when run directly, never on import from the tests.
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const reportPath = process.env.E2E_REPORT || 'playwright-report/results.json';
  const listPath = process.env.E2E_FEATURE_FILES;
  const report = existsSync(reportPath) ? JSON.parse(readFileSync(reportPath, 'utf8')) : null;
  const featureList = listPath && existsSync(listPath)
    ? readFileSync(listPath, 'utf8').split(/\r?\n/).map((l) => l.trim()).filter(Boolean) : [];
  const { ok, markdown } = summarize(report, featureList);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, markdown + '\n');
  console.log(markdown);
  process.exit(ok ? 0 : 1);
}
