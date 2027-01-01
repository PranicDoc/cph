# UI on Cloudflare Workers static assets: design

Date: 2027-01-01. Status: waiting for owner approval. No code until then.

## Why

The UI is a static Vite build, but every page load goes through Cloudflare to the VM's nginx and then to a second nginx in the `ui` container. Serving the files from Cloudflare gives:

- a faster first load: `index.html` is fetched from the VM on every visit today; hashed files already carry a one-year cache header, so the gain is modest
- a UI that still loads when the VM is down (sign-in and data still need the VM)
- UI releases without a container restart

It does not make saves or other API calls faster, and it does not replace the backend server.

## Goals

- `app.healingark.in` serves the UI from Cloudflare. Same address, same cookies, no change to UI code that calls the API.
- Same release flow: Release, then Deploy with a tag and an "approve" comment. Rollback is deploying an older tag.
- Going back to the VM's UI takes one route change and no deploy.

Not in scope: moving the API, pdfWorker or creditService; a UAT backend; moving the VM or databases; an "API is down" screen; enforcing the report-only content policy.

It fails if API traffic starts to pass through Worker code, if a deploy can leave users on a blank page, or if the security headers get weaker.

## Approaches

| | Trade-off |
|---|---|
| **A. Workers static assets (chosen)** | API paths bypass the Worker by route. Adds a deploy target and a Cloudflare token. |
| B. Cloudflare Pages | Takes the whole hostname, so each API call would be proxied by a function: cost, limits, one more thing that can fail. |
| C. Cache more at the edge, keep nginx | One cache rule, no new deploy, but stale pages after a release and the UI still depends on the VM. |

## Design

### Routing

| Path on `app.healingark.in` | Served by |
|---|---|
| `/cph/*`, `/credits/*`, `/templates/*`, `/grafana/*`, `/health` | the VM, as today (routes with no Worker) |
| `/*` | Worker `healingark-ui` |

- Cloudflare uses the most specific route, so the bypass routes win. They mirror the `location` blocks of the VM's nginx. A new backend path there needs a bypass route too.
- **The bypass routes are created before `/*`.** The other way round, API calls would reach the Worker.
- Routes are not in the Wrangler config: Cloudflare's docs describe routes without a Worker only for the dashboard and API, and a deploy must not change them. They are set up once, by hand or with a reviewed script.

### Worker config (`ui/wrangler.jsonc`)

- `assets.directory`: the built files. `not_found_handling`: `single-page-application`. Compatibility date after 2025-04-01, so page navigations get `index.html` without running the Worker.
- A very small script runs only when a request matches no file and is not a page navigation. It answers 404 with `Cache-Control: no-store`. Without it, a missing JS file would return the home page with status 200.
- `workers_dev` and `preview_urls` are off: no second public address.

### Files in the build

- **Delete `ui/public/_redirects`** (`/* /index.html 200`). Workers applies redirects even when a file matches, so this rule could return the home page for every JS and CSS file. nginx does not use it.
- **Add `ui/public/_headers`** with the headers of `security-headers.conf` on `/*`, one year and `immutable` on `/assets/*`, and one day on the icons and `/email/*`. Pages keep Cloudflare's default (`max-age=0, must-revalidate`), which has the same effect as today's `no-cache`. No two rules set the same header for one path, because Cloudflare would join the values.

### Deploy

A job `deploy_ui_cloudflare` in `deploy.yml`, on only when the repository variable `UI_ON_CLOUDFLARE` is `true`:

1. Runs for prod deploys that include the UI, after `deploy_vm` succeeded. The existing approval covers both, and the new API is live before the new UI.
2. Copies the files out of the `cph-ui` image built for this version, so the VM and Cloudflare serve the same build.
3. Runs `wrangler deploy` with a pinned version, then checks the home page, one hashed file, one missing file and an API path.

If it fails, the run is red and Cloudflare keeps the previous UI against the new API, as after a `backend`-only deploy today. `whats_new` and `e2e` wait for this job when it is on.

The `ui` container keeps being deployed, as the way back.

### Secrets

`CLOUDFLARE_API_TOKEN` (Workers edit, limited to this account and zone) and `CLOUDFLARE_ACCOUNT_ID`, created by the owner and used only in this job. GitHub does not give secrets to pull requests from forks.

## Tests

CI, on every PR:

- `_headers` has the same security headers and values as `security-headers.conf`
- no `_redirects` in the build
- every built file is under 25 MiB and there are fewer than 20,000 (free plan limits). **Not measured yet.**
- the script returns 404 with `no-store`
- `wrangler deploy --dry-run` accepts the config

On the trial address, by hand:

- pages open directly and after a refresh; a missing `/assets/x.js` gives 404; the pdf.js `.mjs` worker is served as JavaScript
- sign-in, saving, live updates (`/cph/api/v1/events/stream`) and file upload work
- a second deploy leaves the routes unchanged

## Rollout

Each step needs the owner's go-ahead.

1. Merge the code with `UI_ON_CLOUDFLARE` unset. Nothing changes for users.
2. Owner adds the token and account ID.
3. **Trial on `app-next.healingark.in`**, with the same routes. There is no UAT backend, so it uses the **prod API and real data**: test account only, and the address is removed afterwards. Google sign-in and direct file downloads may fail there, because they are set up for `app.healingark.in`.
4. Add the bypass routes, then `/*`, on `app.healingark.in`. Run the end-to-end tests.
5. After a few good releases, a separate change removes the `ui` container.

**Back to the VM:** delete the `/*` route. The container has the same version.

## Risks

| Risk | Handling |
|---|---|
| An open tab asks for a file of the previous version after a deploy | Gets a 404, as today. Reloading fixes it. An automatic reload is a possible follow-up. |
| A missing `/assets/` address opened directly in a tab counts as a page navigation and could get the home page with the one-year header | Rare. Checked on the trial; if it happens, that path goes through the script. |
| A new backend path is added without a bypass route | A comment next to the nginx locations and in the runbook. |
| UI and API are out of step during a deploy | API first, and it must still work with the previous UI, as today. |

## Questions for the owner

1. Is the trial against the prod API acceptable, with the test account only? The alternative is to wait for a UAT backend.
2. Should the `ui` container stay for three releases after the switch? That is the proposal.

## Sources

Cloudflare docs, read 2027-01-01: [single-page applications](https://developers.cloudflare.com/workers/static-assets/routing/single-page-application/), [headers](https://developers.cloudflare.com/workers/static-assets/headers/), [redirects](https://developers.cloudflare.com/workers/static-assets/redirects/), [routes](https://developers.cloudflare.com/workers/configuration/routing/routes/), [limits](https://developers.cloudflare.com/workers/platform/limits/), [GitHub Actions](https://developers.cloudflare.com/workers/ci-cd/external-cicd/github-actions/).
