import io
import json
import smtplib
import tempfile
import unittest
from contextlib import redirect_stdout
from pathlib import Path
from unittest import mock

import e2e_failure_mail as mail

ENV = {
    "E2E_BASE_URL": "https://app.healingark.in",
    "E2E_VERSION": "v0.3.40",
    "E2E_RUN_URL": "https://github.com/PranicDoc/cph/actions/runs/9",
    "E2E_USERNAME": "healer@example.com",
    "E2E_PASSWORD": "pw-secret",
    "E2E_MAIL_TO": "owner@example.com",
    "E2E_SMTP_HOST": "smtp.example.com",
    "E2E_SMTP_PORT": "587",
    "E2E_SMTP_USER": "mailer@example.com",
    "E2E_SMTP_PASSWORD": "mail-secret",
}

REPORT = {"suites": [{"file": "register-patient.spec.ts", "specs": [{
    "title": "healer registers a patient and sees them in the list",
    "tests": [{"status": "unexpected", "results": [{
        "steps": [{"title": "sign in"}, {"title": "submit registration", "error": {}}],
        "error": {"message": "\u001b[31mError: registration was refused\u001b[0m\nfor healer@example.com"},
    }]}],
}]}]}


class FailureMailTest(unittest.TestCase):

    def setUp(self):
        self.root = Path(tempfile.mkdtemp())

    def build(self, report=None, state=None, steps=None, screenshot=False, **env):
        if report is not None:
            (self.root / "results.json").write_text(json.dumps(report))
        if state is not None:
            (self.root / "state.json").write_text(json.dumps(state))
        if screenshot:
            (self.root / "shots" / "t").mkdir(parents=True)
            (self.root / "shots" / "t" / "failure.png").write_bytes(b"\x89PNG-data")
        return mail.build({**ENV, **env,
                           "E2E_REPORT": str(self.root / "results.json"),
                           "E2E_STATE_FILE": str(self.root / "state.json"),
                           "E2E_SCREENSHOTS": str(self.root / "shots"),
                           "E2E_STEPS": json.dumps(steps or {"tests": {"outcome": "failure"}})})

    @staticmethod
    def body(message):
        return message.get_body(("plain",)).get_content()

    def test_a_failed_journey_step_with_its_screenshot(self):
        message = self.build(REPORT, {"patients": [{"name": "E2E Patient-9-1", "id": "abc"}], "cleanup": "kept"},
                             screenshot=True)

        self.assertEqual(message["Subject"],
                         "HealingARK end-to-end tests failed: https://app.healingark.in v0.3.40")
        self.assertEqual(message["To"], "owner@example.com")
        self.assertEqual(message["From"], "mailer@example.com")
        body = self.body(message)
        for expected in ["healer registers a patient and sees them in the list", "Failed step: submit registration",
                         "Error: registration was refused", "Kept for investigation: E2E Patient-9-1 (abc)",
                         ENV["E2E_RUN_URL"]]:
            self.assertIn(expected, body)
        attachments = list(message.iter_attachments())
        self.assertEqual([a.get_filename() for a in attachments], ["failure.png"])
        self.assertEqual(attachments[0].get_content(), b"\x89PNG-data")

    def test_a_failure_before_any_test_names_the_step_and_sends_no_screenshot(self):
        message = self.build(steps={"check": {"outcome": "success"}, "npm": {"outcome": "failure"},
                                    "tests": {"outcome": "skipped"}}, E2E_VERSION="")

        self.assertTrue(message["Subject"].endswith("run by hand"))
        self.assertIn("Failed step: install the end-to-end dependencies", self.body(message))
        self.assertEqual(list(message.iter_attachments()), [])

    def test_a_failed_cleanup_after_a_pass(self):
        passed = {"suites": [{"specs": [{"title": "t", "tests": [{"status": "expected", "results": [{}]}]}]}]}
        message = self.build(passed, {"patients": [{"name": "E2E Patient-9-1", "id": "abc"}], "cleanup": "failed",
                                      "detail": "delete: 404"})

        body = self.body(message)
        self.assertIn("Failed step: cleanup after a passing run", body)
        self.assertIn("The tests passed", body)
        self.assertIn("delete: 404", body)
        self.assertIn("Left behind: E2E Patient-9-1 (abc)", body)

    def test_a_timeout_with_no_results_file(self):
        self.assertIn("Failed step: run the end-to-end tests", self.body(self.build()))

    def test_credentials_and_mail_settings_are_scrubbed_from_the_body(self):
        report = json.loads(json.dumps(REPORT))
        report["suites"][0]["specs"][0]["tests"][0]["results"][0]["error"]["message"] = (
            "healer@example.com pw-secret owner@example.com smtp.example.com mailer@example.com mail-secret")

        body = self.body(self.build(report))

        for secret in ["healer@example.com", "pw-secret", "owner@example.com", "smtp.example.com",
                       "mailer@example.com", "mail-secret"]:
            self.assertNotIn(secret, body)
        self.assertIn("***", body)

    def test_port_465_uses_implicit_tls_and_others_use_starttls(self):
        message = self.build()
        with mock.patch.object(smtplib, "SMTP_SSL") as implicit, mock.patch.object(smtplib, "SMTP") as plain:
            mail.send(message, {**ENV, "E2E_SMTP_PORT": "465"})
            implicit.return_value.__enter__.return_value.send_message.assert_called_once_with(message)
            plain.assert_not_called()

            mail.send(message, ENV)
            server = plain.return_value.__enter__.return_value
            server.starttls.assert_called_once()
            server.login.assert_called_once_with("mailer@example.com", "mail-secret")
            server.send_message.assert_called_once_with(message)

    def test_a_send_error_prints_only_its_class(self):
        out = io.StringIO()
        with mock.patch.object(smtplib, "SMTP", side_effect=OSError("refused by smtp.example.com for owner@example.com")), \
                redirect_stdout(out):
            code = mail.main({**ENV, "E2E_STEPS": "{}"})

        self.assertEqual(code, 1)
        self.assertEqual(out.getvalue().strip(), "::error::the failure email could not be sent (OSError)")


if __name__ == "__main__":
    unittest.main()
