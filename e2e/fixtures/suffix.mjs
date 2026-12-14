// Makes the test patient's last name unique per run, and per attempt when the caller retries the whole
// run (E2E_ATTEMPT): a patient left by the first attempt would otherwise match the list check twice.
export function patientSuffix(env = process.env, now = Date.now) {
  const run = env.GITHUB_RUN_ID ? `${env.GITHUB_RUN_ID}-${env.GITHUB_RUN_ATTEMPT}` : `local-${now()}`;
  return env.E2E_ATTEMPT ? `${run}-r${env.E2E_ATTEMPT}` : run;
}
