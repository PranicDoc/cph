# cph: end-to-end tests run after each deploy

## Summary

After each successful deploy to the environment under test, the Deploy run drives a real browser (Playwright) against the live app: sign in as a dedicated test healer, register a patient, see the patient in the list. It can also be started by hand and does not run on pull requests.

## Change docs

- [Spec](spec.md)
- [Current behaviour](current.md)
- [Change](change.md)
- [Impact](impact.md)
- [Diagrams](diagrams.md)
- [Approval](approval.md)
- [Plan](plan.md)
- [Review](review.md)

## Gate evidence

Unit tests: passed

| Gate | Result | Summary |
|---|---|---|
| pr-size | PASS | 387/400 changed lines |
| anti-mock | PASS | no stub patterns in added lines |
| tests-ran | PASS | 2697 tests, 0 failed, 1 skipped |
| diff-coverage | PASS | no executable changed lines |
| migration-lint | PASS | migrations ok |
| complexity | PASS | no changed source files to check |
| integration-tagged | PASS | no changed test files to check |
| change-docs | PASS | change docs complete |
| docs-updated | PASS | living docs up to date |
| unclaimed-source | PASS | every changed source file has a language |
| approved-docs | PASS | approved docs unchanged |

## Open low findings

- `e2e.yml`: with one run going and one waiting, a third cancels the waiting one, so that deploy is never tested.
- `e2e/scripts/summary.test.mjs`: no workflow or gate runs these tests, and none covers a skipped test.
- `register-patient.spec.ts`: a pending `waitForResponse` adds a misleading second error; a request that never fires waits 180 s.
- `deploy.yml`: the condition ignores `inputs.target`, so a `cloudrun` + `prod` deploy would test the VM site.
