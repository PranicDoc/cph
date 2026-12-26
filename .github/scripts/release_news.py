"""What healers read about a release: in the app's popup, on the GitHub release and in the release email.

Each pull request says it once, as bullets under "## What healers will notice" in its description.

  collect TAG   Release workflow: copies those bullets from the pull requests of this release (the ones
                GitHub listed against the release before it) to the top of the GitHub release. Edit them
                there before deploying to change what healers read.
  popup TAG     Deploy, before the UI is built: prints the notes since the last live release, encoded for
                the VITE_WHATS_NEW build argument.
  live TAG      Deploy, afterwards: remembers on the GitHub release that it is live.
  mail TAG      Deploy, afterwards, when "mail healers" is ticked: has the app email the notes since the
                last release that was mailed, and remembers that on the GitHub release.

Nothing is stored outside the GitHub releases. The app picks the recipients itself and answers with a
count, because this repository and its workflow logs are public.
"""
import json
import os
import re
import sys
import urllib.error
import urllib.parse
import urllib.request

HEADING = "## What healers will notice"
LIVE = "<!-- healers: live -->"
MAILED = "<!-- healers: mailed -->"


def github(method, path, body=None):
    request = urllib.request.Request(
        f"https://api.github.com/repos/{os.environ['GITHUB_REPOSITORY']}/{path}", method=method,
        data=None if body is None else json.dumps(body).encode(),
        headers={"Authorization": f"Bearer {os.environ['GH_TOKEN']}", "Accept": "application/vnd.github+json",
                 "Content-Type": "application/json"})
    with urllib.request.urlopen(request, timeout=30) as response:
        return json.load(response)


def post_news(notes):
    """How many healers the app is mailing."""
    request = urllib.request.Request(
        os.environ["RELEASE_NEWS_URL"], method="POST", data=json.dumps({"notes": notes}).encode(),
        headers={"X-Internal-Key": os.environ["RELEASE_NEWS_KEY"], "Content-Type": "application/json",
                 "User-Agent": "healingark-deploy"})
    with urllib.request.urlopen(request, timeout=30) as response:
        return json.load(response)["recipients"]


def notes_in(text):
    """The bullets under the heading, up to the next heading. Comments, "None" and other lines are left out."""
    text = re.sub(r"<!--.*?-->", "", (text or "").replace("\r\n", "\n"), flags=re.S)
    section = re.search(rf"^{re.escape(HEADING)}[ \t]*$(.*?)(?=^#|\Z)", text, flags=re.S | re.M | re.I)
    bullets = re.findall(r"^[-*][ \t]+(.*\S)", section[1], flags=re.M) if section else []
    return [b for b in bullets if b.rstrip(".").lower() not in ("none", "n/a", "nothing")]


def version(tag):
    return tuple(int(part) for part in tag[1:].split("."))


def releases():
    """The published releases by version, newest first."""
    found = [r for r in github("GET", "releases?per_page=100")
             if not r["draft"] and re.fullmatch(r"v\d+\.\d+\.\d+", r["tag_name"])]
    return sorted(found, key=lambda r: version(r["tag_name"]), reverse=True)


def notes_since(marker, tag):
    """The notes of this release and of those before it, back to the last one carrying the marker."""
    notes = []
    for release in releases():
        if version(release["tag_name"]) > version(tag):
            continue
        if release["tag_name"] != tag and marker in (release["body"] or ""):
            break
        notes += [n for n in notes_in(release["body"]) if n not in notes]
    return notes


def release_of(tag):
    return github("GET", f"releases/tags/{tag}")


def set_body(release, body):
    github("PATCH", f"releases/{release['id']}", {"body": body})


def collect(tag):
    release = release_of(tag)
    body = release["body"] or ""
    if HEADING in body:
        print("The release already has its notes for healers")
        return
    pulls = dict.fromkeys(re.findall(rf"/{re.escape(os.environ['GITHUB_REPOSITORY'])}/pull/(\d+)", body))
    notes = [note for number in pulls for note in notes_in(github("GET", f"pulls/{number}")["body"])]
    if not notes:
        print("Nothing for healers in this release")
        return
    set_body(release, HEADING + "\n" + "\n".join(f"- {n}" for n in dict.fromkeys(notes)) + "\n\n" + body)
    print(f"{len(notes)} notes for healers added to {tag}")


def popup(tag):
    # Percent-encoded, so no quote, comma or # in a note can break the build arguments.
    print(urllib.parse.quote(json.dumps(notes_since(LIVE, tag)), safe=""))


def live(tag):
    release = release_of(tag)
    if LIVE not in (release["body"] or ""):
        set_body(release, (release["body"] or "") + "\n" + LIVE)


def mail(tag):
    release = release_of(tag)
    body = release["body"] or ""
    if MAILED in body:
        print(f"Healers were already mailed about {tag}")
        return
    notes = notes_since(MAILED, tag)
    if not notes:
        print("::warning::No notes for healers since the last mail, so nothing was sent")
        return
    # Marked first: if this run is cut off, the worst case is a missing mail, never a second one.
    set_body(release, body + "\n" + MAILED)
    try:
        count = post_news(notes)
    except OSError as error:
        if isinstance(error, urllib.error.HTTPError) and error.code < 500:
            set_body(release, body)
            sys.exit(f"::error::The app refused the release email ({error.code}); nobody was mailed. 404 means "
                     "RELEASE_NEWS_KEY is not set on the server, 401 that it differs from the repository secret.")
        sys.exit(f"::error::No answer from the app ({error}). Check its log for 'Release news emailed' before mailing again; "
                 f"to retry, remove the line {MAILED} from the GitHub release first.")
    print(f"The app is mailing {count} healers")


if __name__ == "__main__":
    {"collect": collect, "popup": popup, "live": live, "mail": mail}[sys.argv[1]](sys.argv[2])
