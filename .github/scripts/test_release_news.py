import io
import json
import os
import unittest
import urllib.error
import urllib.parse
from contextlib import redirect_stdout
from unittest import mock

import release_news as news

REPO = "PranicDoc/cph"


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

    def run_with(self, github, command, tag, app=None):
        out = io.StringIO()
        with mock.patch.dict(os.environ, {"GITHUB_REPOSITORY": REPO}), mock.patch.object(news, "github", github), \
                mock.patch.object(news, "post_news", app or mock.Mock(side_effect=AssertionError("mailed"))), \
                redirect_stdout(out):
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
            "v0.4.10": pull("Three"), "v0.4.9": pull("Two") + news.LIVE, "v0.4.8": pull("One") + news.LIVE + news.MAILED})
        app = mock.Mock(return_value=42)
        self.assertIn("42 healers", self.run_with(github, "mail", "v0.4.10", app))
        app.assert_called_once_with(["Three", "Two"])
        self.run_with(github, "mail", "v0.4.10")
        app.assert_called_once()

    def test_mail_says_so_when_there_is_nothing_to_tell(self):
        github = GitHub({"v0.4.10": generated(281)})
        self.assertIn("nothing was sent", self.run_with(github, "mail", "v0.4.10"))
        self.assertNotIn(news.MAILED, github.body("v0.4.10"))

    def test_a_refused_mail_can_be_tried_again(self):
        github = GitHub({"v0.4.10": pull("Three")})
        refused = mock.Mock(side_effect=urllib.error.HTTPError("u", 401, "no", {}, None))
        with self.assertRaisesRegex(SystemExit, "nobody was mailed"):
            self.run_with(github, "mail", "v0.4.10", refused)
        self.assertNotIn(news.MAILED, github.body("v0.4.10"))

    def test_no_answer_never_leads_to_a_second_mail(self):
        for error in (TimeoutError("slow"), urllib.error.HTTPError("u", 524, "timeout", {}, None)):
            github = GitHub({"v0.4.10": pull("Three")})
            with self.assertRaisesRegex(SystemExit, "No answer"):
                self.run_with(github, "mail", "v0.4.10", mock.Mock(side_effect=error))
            self.assertIn(news.MAILED, github.body("v0.4.10"))
            self.run_with(github, "mail", "v0.4.10")


if __name__ == "__main__":
    unittest.main()
