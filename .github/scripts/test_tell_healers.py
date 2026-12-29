import io
import json
import os
import re
import smtplib
import subprocess
import tempfile
import unittest
import urllib.error
from contextlib import redirect_stdout
from pathlib import Path
from unittest import mock

import tell_healers as news

REPO = "PranicDoc/cph"
ENV = {
    "GITHUB_REPOSITORY": REPO,
    "E2E_USERNAME": "e2e@example.com", "E2E_PASSWORD": "e2e-secret",
    "RELEASE_MAIL_SKIP": " Stop@example.com, other@example.com",
    "VM_HOST": "vm.example.com", "VM_USER": "deployer", "VM_SSH_KEY": "server-secret",
    "E2E_SMTP_HOST": "smtp.example.com", "E2E_SMTP_PORT": "587", "E2E_SMTP_USER": "mailer@example.com", "E2E_SMTP_PASSWORD": "mail-secret",
}


def account(name, email, role="HEALER", active=True):
    return {"fullName": name, "email": email, "role": role, "active": active, "phone": "123"}


ACCOUNTS = [account("Asha <Rao>", "asha@example.com"), account("Ravi", "ravi@example.com"),
            account("Gone", "gone@example.com", active=False), account("Boss", "admin@example.com", role="SUPADM"),
            account("Quiet", "stop@example.com"), account("Test user", "e2e@example.com")]


class App:
    """The app: a sign-in that sets cookies, and the list of accounts for whoever sends them."""

    def __init__(self, refuse=None, forbid=False):
        self.refuse, self.forbid, self.requests = refuse, forbid, []

    def __call__(self, request, timeout):
        self.requests.append(request)
        if self.refuse:
            raise self.refuse
        if self.forbid and request.full_url.endswith("/healers"):
            raise urllib.error.HTTPError("u", 403, "no", {}, None)
        response = mock.MagicMock()
        response.__enter__.return_value = response
        response.headers.get_all.return_value = ["accessToken=abc; Path=/; HttpOnly", "refreshToken=def; Path=/"]
        response.read.return_value = json.dumps(ACCOUNTS).encode()
        return response


def pull(*bullets, after="\n\n🤖 Generated with a tool\n"):
    return "Before: x\n\n" + news.HEADING + "\n<!-- one bullet\n- not this -->\n" + "".join(f"- {b}\n" for b in bullets) + after


def generated(*numbers, bots=()):
    lines = "".join(f"* A title {n} by @{'dependabot[bot]' if n in bots else 'lee'} in https://github.com/{REPO}/pull/{n}\n"
                    for n in numbers)
    return f"## What's Changed\n{lines}\n\n**Full Changelog**: https://github.com/{REPO}/compare/v0.4.9...v0.4.10"


class GitHub:
    """The releases and pull requests, as the script reads and changes them."""

    def __init__(self, releases, pulls=None):
        self.releases = {tag: {"id": i, "tag_name": tag, "draft": False, "body": body}
                         for i, (tag, body) in enumerate(releases.items())}
        self.pulls = pulls or {}

    def __call__(self, method, path, body=None):
        if method == "PATCH":
            release = next(r for r in self.releases.values() if path == f"releases/{r['id']}")
            release["body"] = body["body"]
            return release
        if path.startswith("releases?"):
            return [dict(r) for r in self.releases.values()]
        if path.startswith("releases/tags/"):
            return dict(self.releases[path.removeprefix("releases/tags/")])
        return {"body": self.pulls[path.removeprefix("pulls/")]}

    def body(self, tag):
        return self.releases[tag]["body"]


class Server:
    """The prod server behind ssh: which images run, and the notes file it is given."""

    def __init__(self, *images, refuse=None, stale=None):
        self.images, self.refuse, self.stale, self.commands, self.file = images, refuse, stale, [], None

    def __call__(self, command, input, **_):
        self.commands.append(command)
        if self.refuse:
            raise self.refuse
        if command[-1] == news.SHOW_NOTES:
            self.file = self.stale or json.loads(input)
        return mock.Mock(stdout="\n".join(self.images))


LIVE = ("ghcr.io/pranicdoc/cph:v0.4.10", "ghcr.io/pranicdoc/cph-ui:v0.4.10")


class TellHealersTest(unittest.TestCase):

    def run_with(self, github, command, tag, app=None, mailbox=None, server=None, env=None, **inputs):
        """One run of the workflow. Without an app, a mailbox or a server, reaching for one fails the test."""
        event = Path(self.enterContext(tempfile.TemporaryDirectory()), "event.json")
        event.write_text(json.dumps({"inputs": {
            "version": tag, "send_mail": str(command == "tell").lower(), "dry_run": "false", "test_emails": "", **inputs}}))
        out = io.StringIO()
        smtp = mock.Mock(side_effect=None if mailbox else AssertionError("mailed"), return_value=mailbox)
        with mock.patch.dict(os.environ, {**ENV, "GITHUB_EVENT_PATH": str(event), **(env or {})}), mock.patch.object(news, "github", github), \
                mock.patch.object(news.urllib.request, "urlopen", app or mock.Mock(side_effect=AssertionError("read"))), \
                mock.patch.object(news.subprocess, "run", server or mock.Mock(side_effect=AssertionError("server"))), \
                mock.patch.object(news, "shown", lambda: server.file), \
                mock.patch.object(news.smtplib, "SMTP", smtp), redirect_stdout(out):
            try:
                news.main([command, tag] if command == "show" else [])
            finally:
                self.printed = out.getvalue()
        return out.getvalue()

    def stopped(self, *args, **kwargs):
        with self.assertRaises(SystemExit) as stop:
            self.run_with(*args, **kwargs)
        return str(stop.exception)

    def test_reads_only_the_bullets_under_the_heading(self):
        self.assertEqual(news.notes_in(pull("Track your certification", "Diet has Vegan")),
                         ["Track your certification", "Diet has Vegan"])
        self.assertEqual(news.notes_in(pull("One", after="\n## Checked\n- tests\n")), ["One"])
        self.assertEqual(news.notes_in(pull("One").replace("\n", "\r\n")), ["One"])
        for nothing in (pull("None"), pull("none."), pull(), "- a bullet elsewhere", "", None):
            self.assertEqual(news.notes_in(nothing), [])

    def test_a_run_with_nothing_ticked_updates_the_popup_and_mails_nobody(self):
        pulls = {"286": pull("Track your certification"), "285": pull("None"), "284": None, "281": "Bumps x"}
        for unset in ({}, {"send_mail": "false"}, {"send_mail": None}, {"send_mail": ""}):
            github, server = GitHub({"v0.4.10": generated(286, 285, 284, 281, bots=(281,))}, pulls), Server(*LIVE)
            self.run_with(github, "popup", "", server=server, **unset)  # no app and no mailbox: neither is touched
            self.assertEqual(server.file, {"version": "v0.4.10", "notes": ["Track your certification"]})
            self.assertIn(news.SHOWN, github.body("v0.4.10"))
            self.assertNotIn(news.TOLD, github.body("v0.4.10"))

    def test_notes_reach_back_to_the_release_healers_were_last_mailed_about(self):
        github = GitHub({"v0.4.11": generated(5), "v0.4.10": generated(4), "v0.4.9": pull("Edited") + generated(3) + news.SHOWN,
                         "v0.4.8": pull("Old") + news.TOLD, "v0.4.7": generated(1)},
                        {"4": pull("Four"), "5": pull("Not asked for")})
        server = Server(*LIVE)
        self.run_with(github, "tell", "v0.4.10", App(), mock.MagicMock(), server)
        self.assertEqual(server.file["notes"], ["Four", "Edited"])

    def test_a_first_time_covers_that_release_only(self):
        github, server = GitHub({"v0.4.10": generated(4), "v0.4.9": generated(3)}, {"4": pull("Four")}), Server(*LIVE)
        self.run_with(github, "popup", "", server=server)
        self.assertEqual(server.file["notes"], ["Four"])

    def test_a_deploy_shows_the_notes_and_mails_nobody(self):
        github = GitHub({"v0.4.11": pull("Not live"), "v0.4.10": generated(4, 3), "v0.4.9": pull("Edited") + generated(2),
                         "v0.4.8": pull("Old") + news.SHOWN},
                        {"4": pull("Four"), "3": "A pull request without that part"})
        server = Server(*LIVE)
        self.run_with(github, "show", "v0.4.10", server=server)  # no app and no mailbox: neither is touched
        self.assertEqual(server.file, {"version": "v0.4.10", "notes": ["Four", "Edited"]})
        self.assertEqual(github.body("v0.4.10"), generated(4, 3) + "\n" + news.SHOWN)

        # Deploying it again shows the same, and leaves it to be mailed.
        again = Server(*LIVE)
        self.run_with(github, "show", "v0.4.10", server=again)
        self.assertEqual(again.file, server.file)
        self.assertEqual(github.body("v0.4.10").count(news.SHOWN), 1)
        self.assertNotIn(news.TOLD, github.body("v0.4.10"))

    def test_a_deploy_shows_the_notes_edited_on_the_release(self):
        github, server = GitHub({"v0.4.10": pull("Edited") + generated(4)}, {"4": pull("Four")}), Server(*LIVE)
        self.run_with(github, "show", "v0.4.10", server=server)
        self.assertEqual(server.file["notes"], ["Edited"])

    def test_a_deploy_without_notes_shows_nothing(self):
        for body in (generated(4), pull("None") + generated(4)):
            github = GitHub({"v0.4.10": body}, {"4": None})
            self.assertIn("no popup", self.run_with(github, "show", "v0.4.10"))  # no server either
            self.assertEqual(github.body("v0.4.10"), body)

    def test_tells_every_active_healer_in_the_app_and_by_email_once(self):
        github = GitHub({"v0.4.10": pull("Three & more", "Two"), "v0.4.9": pull("One") + news.TOLD})
        app, mailbox, server = App(), mock.MagicMock(), Server(*LIVE)
        printed = self.run_with(github, "tell", "", app, mailbox, server)

        self.assertEqual(server.file, {"version": "v0.4.10", "notes": ["Three & more", "Two"]})
        self.assertEqual(server.commands[0][-2], "deployer@vm.example.com")

        login, listing = app.requests
        self.assertEqual(login.full_url, "https://app.healingark.in/cph/api/v1/auth/login")
        self.assertEqual(json.loads(login.data), {"email": "e2e@example.com", "password": "e2e-secret"})
        self.assertEqual(listing.full_url, "https://app.healingark.in/cph/api/v1/healers")
        self.assertEqual(listing.get_header("Cookie"), "accessToken=abc; refreshToken=def")

        mailbox.starttls.assert_called_once()
        mailbox.login.assert_called_once_with("mailer@example.com", "mail-secret")
        mails = [call.args[0] for call in mailbox.send_message.call_args_list]
        self.assertEqual([m["To"] for m in mails], ["asha@example.com", "ravi@example.com"])
        self.assertEqual(mails[0]["From"], "HealingARK <mailer@example.com>")
        self.assertEqual(mails[0]["Reply-To"], "hello@healingark.in")
        text, page = (mails[0].get_body((kind,)).get_content() for kind in ("plain", "html"))
        self.assertIn("Hello Asha <Rao>,", text)
        self.assertIn("- Three & more\n- Two\n", text)
        self.assertIn("Hello Asha &lt;Rao&gt;,", page)
        self.assertEqual(re.findall(r"<li[^>]*>(.*?)</li>", page), ["Three &amp; more", "Two"])

        # The workflow's log is public.
        self.assertIn("Mailed 2 of 2 healers", printed)
        self.assertNotRegex(printed, r"@|Asha|Ravi|secret|example")

        # A later deploy clears the app's notes: running it again puts them back, without a second email.
        again = Server(*LIVE)
        self.assertIn("no email was sent", self.run_with(github, "tell", "v0.4.10", server=again))
        self.assertEqual(again.file, server.file)

    def test_telling_needs_no_earlier_run_when_the_pull_requests_say_it(self):
        github, mailbox, server = GitHub({"v0.4.10": generated(4, 3)}, {"4": pull("Four"), "3": None}), mock.MagicMock(), Server(*LIVE)
        self.run_with(github, "tell", "", App(), mailbox, server)
        self.assertEqual(server.file["notes"], ["Four"])
        self.assertEqual(mailbox.send_message.call_count, 2)
        self.assertIn(news.TOLD, github.body("v0.4.10"))

    def test_tells_nobody_unless_everything_is_ready(self):
        ready = {"v0.4.10": pull("Three")}
        login = App(urllib.error.HTTPError("u", 401, "no e2e@example.com", {}, None))
        refused = mock.MagicMock()
        refused.login.side_effect = smtplib.SMTPAuthenticationError(535, b"mailer@example.com")
        unreachable = Server(refuse=subprocess.CalledProcessError(255, ["ssh", "deployer@vm.example.com"]))
        cases = [
            (GitHub(ready), {"env": {"VM_USER": "", "VM_SSH_KEY": ""}}, "secrets: VM_USER, VM_SSH_KEY"),
            (GitHub(ready), {"server": Server(*LIVE), "env": {"E2E_USERNAME": ""}}, "secrets: E2E_USERNAME"),
            (GitHub({"v0.4.10": generated(1)}, {"1": None}), {}, "say what healers will notice"),
            (GitHub({"v0.4.10": pull("None")}), {}, "say what healers will notice"),
            (GitHub(ready), {"server": unreachable}, "(CalledProcessError 255), so nobody was mailed"),
            (GitHub(ready), {"server": Server("ghcr.io/pranicdoc/cph-ui:v0.4.9")}, "v0.4.10 is not live"),
            (GitHub(ready), {"server": Server(*LIVE), "app": login}, "refused the sign-in of the end-to-end test user (HTTPError 401), so nobody was mailed"),
            (GitHub(ready), {"server": Server(*LIVE), "app": App(forbid=True)}, 'takes a role with "Healer Accounts: Read" (HTTPError 403)'),
            (GitHub(ready), {"server": Server(*LIVE), "app": App(), "mailbox": refused}, "(SMTPAuthenticationError 535)"),
        ]
        for github, parts, reason in cases:
            with self.subTest(reason):
                message = self.stopped(github, "tell", "", **parts)
                self.assertIn(reason, message)
                self.assertNotIn("example", message)
                self.assertIsNone(getattr(parts.get("server"), "file", None))
                self.assertNotIn(news.TOLD, github.body("v0.4.10"))

    def test_mails_nobody_when_the_app_does_not_show_the_notes(self):
        github, mailbox = GitHub({"v0.4.10": pull("Three")}), mock.MagicMock()
        server = Server(*LIVE, stale={"version": "v0.4.9", "notes": ["One"]})
        self.assertIn("doesn't show the notes", self.stopped(github, "tell", "", App(), mailbox, server))
        mailbox.send_message.assert_not_called()
        self.assertNotIn(news.TOLD, github.body("v0.4.10"))

    def test_one_refused_address_does_not_stop_the_others_or_cause_a_second_mail(self):
        github, mailbox = GitHub({"v0.4.10": pull("Three")}), mock.MagicMock()
        mailbox.send_message.side_effect = [smtplib.SMTPRecipientsRefused({"asha@example.com": (550, b"no")}), {}]
        self.assertIn("running this again won't send them", self.stopped(github, "tell", "", App(), mailbox, Server(*LIVE)))
        self.assertEqual(mailbox.send_message.call_count, 2)
        self.assertIn(news.TOLD, github.body("v0.4.10"))
        self.run_with(github, "tell", "", server=Server(*LIVE))

    def test_a_dry_run_tries_everything_and_changes_nothing(self):
        github, mailbox, server = GitHub({"v0.4.10": generated(4)}, {"4": pull("Four")}), mock.MagicMock(), Server(*LIVE)
        printed = self.run_with(github, "tell", "", App(), mailbox, server, dry_run="true")
        self.assertIn("- Four\n", printed)
        self.assertIn("2 healers would be mailed", printed)
        self.assertNotRegex(printed, r"@|Asha|Ravi|secret|example")
        mailbox.login.assert_called_once()
        mailbox.send_message.assert_not_called()
        self.assertEqual([c[-1] for c in server.commands], [news.LIVE_IMAGES])
        self.assertEqual(github.body("v0.4.10"), generated(4))

    def test_a_dry_run_without_send_mail_tries_the_popup_only(self):
        github, server = GitHub({"v0.4.10": generated(4)}, {"4": pull("Four")}), Server(*LIVE)
        printed = self.run_with(github, "popup", "", server=server, dry_run="true")  # no app and no mailbox
        self.assertIn("- Four\n", printed)
        self.assertIn("No healer would be mailed", printed)
        self.assertEqual([c[-1] for c in server.commands], [news.LIVE_IMAGES])
        self.assertEqual(github.body("v0.4.10"), generated(4))

    def test_a_dry_run_lists_every_problem_at_once(self):
        message = self.stopped(GitHub({"v0.4.10": pull("None")}), "tell", "", mailbox=mock.MagicMock(),
                               server=Server("ghcr.io/pranicdoc/cph-ui:v0.4.9"), env={"E2E_USERNAME": ""}, dry_run="true")
        self.assertEqual(len(message.splitlines()), 3)
        for problem in ("no notes for healers", "not live", "E2E_USERNAME"):
            self.assertIn(problem, message)

    def test_test_emails_go_to_those_addresses_only(self):
        for command in ("popup", "tell"):
            github, mailbox = GitHub({"v0.4.10": pull("Three")}), mock.MagicMock()
            printed = self.run_with(github, command, "", mailbox=mailbox,  # no app and no server: neither is touched
                                    test_emails=" lee@example.org, two@example.org,,lee@example.org ")
            mails = [call.args[0] for call in mailbox.send_message.call_args_list]
            self.assertEqual([m["To"] for m in mails], ["lee@example.org", "two@example.org"])
            self.assertEqual(mails[0]["Subject"], "What's new in HealingARK")
            self.assertIn("- Three\n", mails[0].get_body(("plain",)).get_content())
            self.assertIn("Mailed 2 of 2 test addresses", printed)
            self.assertNotIn("@", printed)
            self.assertNotIn(news.TOLD, github.body("v0.4.10"))

    def test_a_dry_run_with_test_emails_does_both(self):
        github, mailbox = GitHub({"v0.4.10": pull("Three")}), mock.MagicMock()
        printed = self.run_with(github, "tell", "", App(), mailbox, Server(*LIVE), dry_run="true", test_emails="lee@example.org")
        self.assertIn("2 healers would be mailed", printed)
        self.assertEqual([c.args[0]["To"] for c in mailbox.send_message.call_args_list], ["lee@example.org"])

    def test_a_release_that_does_not_exist_names_the_latest(self):
        self.assertIn("no release v0.4.11. The latest is v0.4.10",
                      self.stopped(GitHub({"v0.4.10": pull("Three")}), "popup", "v0.4.11"))

    def test_a_wrong_test_address_stops_the_run_unprinted(self):
        for wrong in (",", "lee@example", "lee@example.org two@example.org", "Lee <lee@example.org>"):
            message = self.stopped(GitHub({"v0.4.10": pull("Three")}), "tell", "", test_emails=wrong)
            self.assertIn("nothing was sent", message)
            self.assertNotIn("lee", message.lower())


if __name__ == "__main__":
    unittest.main()
