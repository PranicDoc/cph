import io
import json
import os
import re
import smtplib
import unittest
import urllib.error
import urllib.parse
from contextlib import redirect_stdout
from unittest import mock

import release_news as news

REPO = "PranicDoc/cph"
ENV = {
    "GITHUB_REPOSITORY": REPO,
    "RELEASE_ADMIN_EMAIL": "admin@example.com", "RELEASE_ADMIN_PASSWORD": "admin-secret",
    "RELEASE_MAIL_SKIP": " Stop@example.com, other@example.com",
    "SMTP_HOST": "smtp.example.com", "SMTP_PORT": "587", "SMTP_USER": "mailer@example.com", "SMTP_PASSWORD": "mail-secret",
}


def account(name, email, role="HEALER", active=True):
    return {"fullName": name, "email": email, "role": role, "active": active, "phone": "123"}


ACCOUNTS = [account("Asha <Rao>", "asha@example.com"), account("Ravi", "ravi@example.com"),
            account("Gone", "gone@example.com", active=False), account("Boss", "admin@example.com", role="SUPADM"),
            account("Quiet", "stop@example.com"), account("Release account", "admin@example.com")]


class App:
    """The app: a sign-in that sets cookies, and the list of accounts for whoever sends them."""

    def __init__(self, refuse=None):
        self.refuse, self.requests = refuse, []

    def __call__(self, request, timeout):
        self.requests.append(request)
        if self.refuse:
            raise self.refuse
        response = mock.MagicMock()
        response.__enter__.return_value = response
        response.headers.get_all.return_value = ["accessToken=abc; Path=/; HttpOnly", "refreshToken=def; Path=/"]
        response.read.return_value = json.dumps(ACCOUNTS).encode()
        return response


def pull(*bullets, after="\n\n🤖 Generated with a tool\n"):
    return "Before: x\n\n" + news.HEADING + "\n<!-- one bullet\n- not this -->\n" + "".join(f"- {b}\n" for b in bullets) + after


def generated(*numbers):
    lines = "".join(f"* A title by @lee in https://github.com/{REPO}/pull/{n}\n" for n in numbers)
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


class ReleaseNewsTest(unittest.TestCase):

    def run_with(self, github, command, tag, app=None, server=None):
        """Runs one command. Without an app or a server, reaching for one fails the test."""
        out = io.StringIO()
        smtp = mock.Mock(side_effect=None if server else AssertionError("mailed"), return_value=server)
        with mock.patch.dict(os.environ, ENV), mock.patch.object(news, "github", github), \
                mock.patch.object(news.urllib.request, "urlopen", app or mock.Mock(side_effect=AssertionError("read"))), \
                mock.patch.object(news.smtplib, "SMTP", smtp), redirect_stdout(out):
            getattr(news, command)(tag)
        return out.getvalue()

    def test_reads_only_the_bullets_under_the_heading(self):
        self.assertEqual(news.notes_in(pull("Track your certification", "Diet has Vegan")),
                         ["Track your certification", "Diet has Vegan"])
        self.assertEqual(news.notes_in(pull("One", after="\n## Checked\n- tests\n")), ["One"])
        self.assertEqual(news.notes_in(pull("One").replace("\n", "\r\n")), ["One"])
        for nothing in (pull("None"), pull("none."), pull(), "- a bullet elsewhere", "", None):
            self.assertEqual(news.notes_in(nothing), [])

    def test_collect_puts_the_pull_requests_notes_on_the_release_once(self):
        github = GitHub({"v0.4.10": generated(286, 281)}, {"286": pull("Track your certification"), "281": "Bumps x"})
        self.run_with(github, "collect", "v0.4.10")
        body = github.body("v0.4.10")
        self.assertTrue(body.startswith(news.HEADING + "\n- Track your certification\n\n## What's Changed"))
        self.assertEqual(news.notes_in(body), ["Track your certification"])
        self.run_with(github, "collect", "v0.4.10")
        self.assertEqual(github.body("v0.4.10"), body)

    def test_collect_leaves_a_release_without_healer_notes_alone(self):
        github = GitHub({"v0.4.10": generated(281)}, {"281": None})
        self.run_with(github, "collect", "v0.4.10")
        self.assertEqual(github.body("v0.4.10"), generated(281))

    def test_popup_covers_releases_that_were_never_deployed(self):
        github = GitHub({
            "v0.4.11": pull("not yet"),
            "v0.4.10": pull('Track "it", 100%'),
            "v0.4.9": pull("Share the link"),
            "v0.4.8": pull("Already seen") + news.LIVE,
        })
        printed = self.run_with(github, "popup", "v0.4.10").strip()
        self.assertNotRegex(printed, r'[",#\s]')
        self.assertEqual(json.loads(urllib.parse.unquote(printed)), ['Track "it", 100%', "Share the link"])

    def test_popup_is_the_same_when_a_live_release_is_deployed_again(self):
        github = GitHub({"v0.4.10": pull("Track it"), "v0.4.9": pull("Old") + news.LIVE})
        first = self.run_with(github, "popup", "v0.4.10")
        self.run_with(github, "live", "v0.4.10")
        self.run_with(github, "live", "v0.4.10")
        self.assertEqual(github.body("v0.4.10").count(news.LIVE), 1)
        self.assertEqual(self.run_with(github, "popup", "v0.4.10"), first)

    def test_mail_covers_everything_since_the_last_mail_and_goes_once(self):
        github = GitHub({
            "v0.4.10": pull("Three & more"), "v0.4.9": pull("Two") + news.LIVE,
            "v0.4.8": pull("One") + news.LIVE + news.MAILED})
        app, server = App(), mock.MagicMock()
        printed = self.run_with(github, "mail", "v0.4.10", app, server)

        login, listing = app.requests
        self.assertEqual(login.full_url, "https://app.healingark.in/cph/api/v1/auth/login")
        self.assertEqual(json.loads(login.data), {"email": "admin@example.com", "password": "admin-secret"})
        self.assertEqual(listing.full_url, "https://app.healingark.in/cph/api/v1/healers")
        self.assertEqual(listing.get_header("Cookie"), "accessToken=abc; refreshToken=def")

        server.starttls.assert_called_once()
        server.login.assert_called_once_with("mailer@example.com", "mail-secret")
        mails = [call.args[0] for call in server.send_message.call_args_list]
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
        self.assertNotRegex(printed, r"@|Asha|Ravi|secret")

        self.run_with(github, "mail", "v0.4.10")

    def test_mail_says_so_when_there_is_nothing_to_tell(self):
        github = GitHub({"v0.4.10": generated(281)})
        self.assertIn("nothing was sent", self.run_with(github, "mail", "v0.4.10"))
        self.assertNotIn(news.MAILED, github.body("v0.4.10"))

    def test_a_refused_sign_in_can_be_tried_again(self):
        github = GitHub({"v0.4.10": pull("Three")})
        refused = App(urllib.error.HTTPError("u", 401, "no admin@example.com", {}, None))
        with self.assertRaises(SystemExit) as stopped:
            self.run_with(github, "mail", "v0.4.10", refused, mock.MagicMock())
        self.assertIn("(HTTPError 401), so nobody was mailed", str(stopped.exception))

        server = mock.MagicMock()
        server.login.side_effect = smtplib.SMTPAuthenticationError(535, b"mailer@example.com")
        with self.assertRaises(SystemExit) as stopped:
            self.run_with(github, "mail", "v0.4.10", App(), server)
        self.assertIn("(SMTPAuthenticationError 535), so nobody was mailed", str(stopped.exception))
        self.assertNotIn(news.MAILED, github.body("v0.4.10"))

    def test_one_refused_address_does_not_stop_the_others_or_cause_a_second_mail(self):
        github, server = GitHub({"v0.4.10": pull("Three")}), mock.MagicMock()
        server.send_message.side_effect = [smtplib.SMTPRecipientsRefused({"asha@example.com": (550, b"no")}), {}]
        with self.assertRaisesRegex(SystemExit, "Some healers were not mailed"):
            self.run_with(github, "mail", "v0.4.10", App(), server)
        self.assertEqual(server.send_message.call_count, 2)
        self.assertIn(news.MAILED, github.body("v0.4.10"))
        self.run_with(github, "mail", "v0.4.10")


if __name__ == "__main__":
    unittest.main()
