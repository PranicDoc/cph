# Review

Reviewed commit: 786176c174f825f72b8806729e4cd99801cca9e0

## Acceptance criteria

`e2e.yml` and `deploy.yml` mean `.github/workflows/`. Workflow behaviour has no automated test (the approved
test strategy leaves real runs to the owner), so those rows rest on reading, `actionlint` and dry runs.

"Harness" below is a throwaway copy of `e2e/`, outside the repository, run against the local Vite UI with the API
mocked in the browser. It never reached a live site.

| AC | Met | Evidence |
|---|---|---|
| AC1 | yes | `deploy.yml:131-146` (`needs`, `always()`, environment match, `ref` = deployed sha); `e2e.yml:5-15` (only `workflow_call` and `workflow_dispatch`), `e2e.yml:61-74` (target and version printed); `playwright.config.ts:15` (Chromium). `actionlint` on both workflows: exit 0 |
| AC2 | yes | `e2e.yml:23-37`. Dry run of that block: unset, `https://example.org` and a trailing slash exit 1 with the named message; both allowed addresses exit 0 |
| AC3 | yes | `e2e.yml:35-36`, `e2e.yml:101-107`, `deploy.yml:144-146` (two secrets by name, no `inherit`). Dry run: either secret empty exits 1 naming it. Harness screenshot: email field and error text holding the username are solid black, password shows dots |
| AC4 | yes | `e2e/tests/register-patient.spec.ts:22-76`. Harness: passed on the new view and on the classic view (`VITE_NEW_VIEW=off`), and on Node 20. The live run is the owner's |
| AC5 | yes | `playwright.config.ts:6-7`, `summary.mjs:34-37`, `summary.mjs:71`, `e2e.yml:52-54`, no `continue-on-error`. Harness: forced failures exit 1 from Playwright and from the summary. Test: `summary.test.mjs:34-40` |
| AC6 | yes | `register-patient.spec.ts:14-20`, `e2e.yml:108-116`. Harness: summary named `sign in`, `submit registration` (on a timeout) and `see patient in list`; masked `failure.png` written. Test: `summary.test.mjs:26-32` |
| AC7 | yes | `e2e.yml:75-93`, `summary.mjs:44-52`. `git describe` on `HEAD^` gives `v0.3.36` and the diff lists `e2e/tests/register-patient.spec.ts`. Tests: `summary.test.mjs:9-24` |
| AC8 | yes | `git grep` for `http(s)://` in `e2e/` (lock file excluded) and `e2e.yml`: only the two allowed hosts, in the check step. `permissions: contents: read` (`e2e.yml:17-18`); no service credential |
| AC9 | yes | `e2e/fixtures/test-data.ts:25-26` (`+910000000000`, `example.com`); `PatientService.register` saves a `LOCKED` case and sends nothing |
| AC10 | yes | `test-data.ts:19-29`, all made up; no credential or real address in the diff |
| AC11 | yes | No diff under `ui/`. `npm --prefix ui test` equivalent (`vitest run`): 129 files passed, 789 tests, 1 skipped; no `e2e/` file listed |
| AC12 | yes | `e2e.yml:55-57`, `e2e.yml:74`. Harness journey and summary tests also passed under Node 20.20.2 |

## Findings

| # | Severity | Where | Problem | Status |
|---|---|---|---|---|
| 1 | low | `.github/workflows/e2e.yml:24-25` | A concurrency group keeps one pending run. With one e2e run going and one waiting, a third cancels the waiting one, so that deploy is never tested (its run shows cancelled, not passed). `change.md` only says runs wait. Accept and note it in the ADR, or re-run the cancelled job by hand | open |
| 2 | low | `e2e/scripts/summary.test.mjs:1-40` | No workflow or gate runs these tests (`ci.yml` and `e2e.yml` do not call `test:summary`), so a later break in `summary.mjs` goes unnoticed. No case covers a skipped test (AC5, "none ran"). Add `npm run test:summary` after `npm ci` and a skipped-only report case | open |
| 3 | low | `e2e/tests/register-patient.spec.ts:30`, `:67` | When an earlier line fails, the pending `waitForResponse` adds a second error, "page.waitForResponse: Test ended", to the log and annotations (seen in the harness). If the request never fires, the step waits the full 180 s. Add `consents.catch(() => {})` (same for `registered`) and a `{ timeout: 30_000 }` | open |
| 4 | low | `.github/workflows/deploy.yml:136-139` | The condition ignores `inputs.target`. A `cloudrun` + `prod` deploy would test the VM's `app.healingark.in`, which did not change, with that commit's tests. It matches AC1 as written (by environment). Add `inputs.target == 'vm'` for the prod case if that combination is ever used | open |

## Not checked

- No GitHub Actions run: the `e2e` job's skip and run conditions, the reusable workflow call, secret masking,
  the step summary and the artifact upload were not observed.
- Nothing ran against `app.healingark.in`. The journey was checked against the UI with a mocked API, so live
  timing, the real consent gate, rate limits and Cloudflare bot checks are unverified.
- Whether "Re-run failed jobs" can upload `e2e-failure-screenshots` again under the same name
  (`upload-artifact@v4` refuses duplicate names within a run).
- Whether the shared `resolve-release.yml` in `PranicDoc/infra` rejects `cloudrun` + `prod` (finding 4).

## Verdict

No high or medium findings; four low ones. The change can go on.

```factory-review
high: 0
medium: 0
low: 4
```
