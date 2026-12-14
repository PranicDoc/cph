"""Mails the owner when the end-to-end job fails: the failed step, the kept patient, the run link, the screenshot.

Standard library only, taken from the workflow's own commit, so it runs whatever failed before it.
"""
import json
import os
import re
import smtplib
import ssl
import sys
from email.message import EmailMessage
from pathlib import Path

# Step ids of .github/workflows/e2e.yml, in order, in the owner's words.
STEPS = {
    "check": "check the target and the secrets",
    "checkout": "check out the deployed version",
    "tests_present": "check the version has end-to-end tests",
    "node": "set up Node",
    "feature": "list the feature test files",
    "npm": "install the end-to-end dependencies",
    "browser": "install the browser",
    "tests": "run the end-to-end tests",
}
SECRETS = ("E2E_USERNAME", "E2E_PASSWORD", "E2E_MAIL_TO", "E2E_SMTP_HOST", "E2E_SMTP_USER", "E2E_SMTP_PASSWORD")
ANSI = re.compile(r"\x1b\[[0-9;]*m")


def read_json(path):
    try:
        return json.loads(Path(path).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}


def failed_step(steps):
    """Depth-first: the first journey step with an error."""
    for step in steps or []:
        found = failed_step(step.get("steps")) or (step.get("title") if "error" in step else None)
        if found:
            return found
    return None


def failed_tests(suite):
    """(title, journey step, first line of the assertion) of every test that did not pass."""
    for spec in suite.get("specs", []):
        for test in spec.get("tests", []):
            if test.get("status") == "expected":
                continue
            result = (test.get("results") or [{}])[-1]
            message = ANSI.sub("", (result.get("error") or {}).get("message", ""))
            yield spec.get("title"), failed_step(result.get("steps")), message.split("\n")[0]
    for child in suite.get("suites", []):
        yield from failed_tests(child)


def describe(env):
    report = read_json(env.get("E2E_REPORT", ""))
    state = read_json(env.get("E2E_STATE_FILE", ""))
    failures = [f for suite in report.get("suites", []) for f in failed_tests(suite)]
    patients = [f'{p["name"]} ({p["id"]})' if p.get("id") else p["name"] for p in state.get("patients", [])]
    lines = []
    if state.get("cleanup") == "failed":
        lines += ["Failed step: cleanup after a passing run",
                  "The tests passed, but deleting this run's test data failed: " + state.get("detail", "")]
        lines += ["Left behind: " + p for p in patients]
        return lines
    for title, step, message in failures:
        lines += [f"Failed test: {title}", f"Failed step: {step or STEPS['tests']}", f"Assertion: {message}"]
    if not failures:
        outcomes = json.loads(env.get("E2E_STEPS") or "{}")
        step = next((name for key, name in STEPS.items() if outcomes.get(key, {}).get("outcome") == "failure"),
                    "unknown (see the run)")
        lines.append(f"Failed step: {step}")
    return lines + ["Kept for investigation: " + p for p in patients]


def build(env):
    message = EmailMessage()
    version = env.get("E2E_VERSION") or "run by hand"
    message["Subject"] = f"HealingARK end-to-end tests failed: {env.get('E2E_BASE_URL', '')} {version}"
    message["From"] = env["E2E_SMTP_USER"]
    message["To"] = env["E2E_MAIL_TO"]
    body = "\n".join(describe(env) + ["", "Run: " + env.get("E2E_RUN_URL", "")])
    for name in SECRETS:
        if env.get(name):
            body = body.replace(env[name], "***")
    message.set_content(body + "\n")
    for shot in sorted(Path(env.get("E2E_SCREENSHOTS", "test-results")).glob("**/*.png")):
        message.add_attachment(shot.read_bytes(), maintype="image", subtype="png", filename=shot.name)
    return message


def send(message, env):
    host, port = env["E2E_SMTP_HOST"], int(env["E2E_SMTP_PORT"])
    context = ssl.create_default_context()
    implicit_tls = port == 465
    connection = (smtplib.SMTP_SSL(host, port, timeout=30, context=context) if implicit_tls
                  else smtplib.SMTP(host, port, timeout=30))
    with connection as server:
        if not implicit_tls:
            server.starttls(context=context)
        server.login(env["E2E_SMTP_USER"], env["E2E_SMTP_PASSWORD"])
        server.send_message(message)


def main(env):
    try:
        send(build(env), env)
    except Exception as error:  # the message of a mail error can carry the address
        print(f"::error::the failure email could not be sent ({type(error).__name__})")
        return 1
    print("The failure email was sent.")
    return 0


if __name__ == "__main__":
    sys.exit(main(os.environ))
