# Plan check

Run: 2026-12-13-e2e-tests-on-pr

Plan commit checked: `2521b584036348ffa1f194b21f154b4490000176`

Second round. The first round (plan commit `753c880`) failed on one point, the failure artifact. This round
checks the whole revised plan and that point.

| Check | Result |
|---|---|
| 1. Every acceptance criterion maps to a test that would fail without the change | pass |
| 2. Every task names its files, and existing ones exist | pass |
| 3. Every required living doc is listed | pass |
| 4. Inside the approved change and the size limit | pass |

## The first round's points

| Point | Evidence in the revised plan | Result |
|---|---|---|
| The artifact published the whole `test-results/` folder | Task 6 step 11 deletes every file that is not a `.png`; step 12 uploads only `e2e/test-results/**/*.png` | fixed |
| Page snapshot holding the filled sign-in fields | Task 6 step 9 sets `PLAYWRIGHT_NO_COPY_PROMPT: "1"` | fixed |
| Nothing checked the artifact's contents | "Artifact check (AC3, AC6)": a failing run of the real spec against a local stub with sentinel credentials, then step 11's block, then checks for non-`.png` files, the sentinels and the masked image | fixed |
| `patient@email.com` in the AC9/AC10 grep | Named as an expected hit | fixed |
| No dry run of the "no end-to-end tests" step | New AC5 row | fixed |

## 1. Acceptance criteria and tests

| AC | Evidence in the plan | Result |
|---|---|---|
| AC1 | `actionlint` (1.7.12 is installed), read check of triggers and the `e2e` job, `--list`, O2 | pass |
| AC2 | Dry run of the check step with unset, wrong and allowed targets | pass |
| AC3 | Dry run for each missing secret; `secrets: inherit` grep; artifact check | pass |
| AC4 | `register-patient.spec.ts`, O1 | pass |
| AC5 | `summary.test.mjs`, dry run of the version check, `continue-on-error` grep, `retries: 0`, `forbidOnly` | pass |
| AC6 | `summary.test.mjs#fails and names the failed step`, artifact check, O3 | pass |
| AC7 | Two `summary.test.mjs` tests and the local `git describe` / `git diff` run | pass |
| AC8, AC9, AC10 | `git grep` checks | pass |
| AC11 | UI test run and empty `ui/` diff. A "nothing changes" criterion, so no test can fail without the change. `ui/` has 129 test files, as `impact.md` says | pass |
| AC12 | Read check of `node-version: 20` | pass |

AC4 and parts of AC1, AC2, AC5 and AC6 are confirmed only by the owner after merge (O1 to O3), as the approved
test strategy in `impact.md` says. The journey was not run.

Source spot checks: the form's required fields (`RegistrationSchemas.ts`) are all filled by Task 4; the
placeholders, the four checkbox labels (`Field.tsx#CheckboxField` wraps each checkbox in a `<label>`), both submit
button texts (`Registration.tsx`) and the "New Patient" link (`Patients.tsx:545`) match.

## 2. Files

All eight tasks name their files. `.github/workflows/deploy.yml`, `docs/architecture.md` (with the `deploy` row and
External dependencies that Task 8 edits) and the cited source files exist. `e2e/`, `.github/workflows/e2e.yml` and
`docs/adr/` do not exist yet, and the plan marks them new. `git describe` from `HEAD^` gives `v0.3.36`, as the AC7
row expects.

## 3. Living docs

`docs/architecture.md` (the two workflows match `architecture_paths`) and the ADR that `change.md` asks for are
listed. No file under `e2e/` or `.github/workflows/` matches a `docs.flows` path.

## 4. Scope and size

The files match `change.md`, "Files expected to change", plus `e2e/scripts/summary.test.mjs`, a test of the listed
`summary.mjs` that adds no behaviour. Deleting non-`.png` files before the upload is consistent with `change.md`,
which asks for masked screenshots only. `factory.config.yml` sets no limit, so the default of 400 applies
(`code-factory/gates/factory_gates/config.py`, `max_pr_lines`). The budgets sum to 378; `e2e/package-lock.json`
and `docs/**` are excluded. `e2e/**` is outside `paths.main` and `paths.test`, so the `unclaimed-source` gate does
not apply to it.

## Notes for the builder (not reasons to fail)

- The AC2 dry run feeds `https://app.healingark.in` but not `https://app-uat.healingark.in`. Add the second
  allowed value, since switching to it is what AC2 is about.
- The size headroom is 22 lines.
- Not re-run in this round: the first round's Playwright reproduction and the behaviour of
  `PLAYWRIGHT_NO_COPY_PROMPT`. The plan's artifact check verifies the result during the build.

factory-plan-check: pass
