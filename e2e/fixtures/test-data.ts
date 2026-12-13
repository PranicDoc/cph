// Every value here is made up. The phone number is not a valid Indian mobile number (none starts
// with 0), and the email uses the reserved example.com domain, so neither can reach a person.

// Called inside the test, so `playwright test --list` works without secrets. Never logs or returns anything else.
export function credentials(): { username: string; password: string } {
  const username = process.env.E2E_USERNAME;
  const password = process.env.E2E_PASSWORD;
  if (!username) throw new Error('E2E_USERNAME is not set');
  if (!password) throw new Error('E2E_PASSWORD is not set');
  return { username, password };
}

// A unique last name per run, so the patient row found afterwards is this run's own patient.
export function makePatient() {
  const suffix = process.env.GITHUB_RUN_ID
    ? `${process.env.GITHUB_RUN_ID}-${process.env.GITHUB_RUN_ATTEMPT}`
    : `local-${Date.now()}`;
  return {
    firstName: 'E2E',
    lastName: 'Patient-' + suffix,
    dob: '01/01/1990',
    gender: 'Female',
    contact: '+910000000000',
    email: 'e2e.patient@example.com',
    generalHealth: 'Good',
    diet: 'Vegetarian',
    exercise: 'Walking',
    exerciseFrequency: 'Weekly',
  };
}
