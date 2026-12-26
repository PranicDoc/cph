"""What healers read about a release: in the app's popup, on the GitHub release and in the release email.

Standard library only. The app knows nothing about the email: this script signs in to it with a dedicated
admin account, reads the healers, and mails them itself.

Each pull request says it once, as bullets under "## What healers will notice" in its description.

  collect TAG   Release workflow: copies those bullets from the pull requests of this release (the ones
                GitHub listed against the release before it) to the top of the GitHub release. Edit them
                there before deploying to change what healers read.
  popup TAG     Deploy, before the UI is built: prints the notes since the last live release, encoded for
                the VITE_WHATS_NEW build argument.
  live TAG      Deploy, afterwards: remembers on the GitHub release that it is live.
  mail TAG      Deploy, afterwards, when "mail healers" is ticked: emails every active healer the notes since
                the last release that was mailed, and remembers that on the GitHub release.

Nothing is stored outside the GitHub releases. This repository and its workflow logs are public, so no name,
address or error text of a mail or sign-in is ever printed, only counts.
"""
import html
import json
import os
import re
import smtplib
import ssl
import string
import sys
import urllib.parse
import urllib.request
from email.message import EmailMessage
from pathlib import Path

HEADING = "## What healers will notice"
LIVE = "<!-- healers: live -->"
MAILED = "<!-- healers: mailed -->"

APP = "https://app.healingark.in"
REPLY_TO = "hello@healingark.in"
MAIL_HTML = Path(__file__).with_name("release_mail.html")


def github(method, path, body=None):
    request = urllib.request.Request(
        f"https://api.github.com/repos/{os.environ['GITHUB_REPOSITORY']}/{path}", method=method,
        data=None if body is None else json.dumps(body).encode(),
        headers={"Authorization": f"Bearer {os.environ['GH_TOKEN']}", "Accept": "application/vnd.github+json",
                 "Content-Type": "application/json"})
    with urllib.request.urlopen(request, timeout=30) as response:
        return json.load(response)


def app(path, body=None, cookie=None):
    request = urllib.request.Request(
        f"{APP}/cph/api/v1/{path}", data=None if body is None else json.dumps(body).encode(),
        headers={"Content-Type": "application/json", "User-Agent": "healingark-deploy", **({"Cookie": cookie} if cookie else {})})
    return urllib.request.urlopen(request, timeout=30)


def healers():
    """The active healers, read with the dedicated admin account, without those who asked for no more emails."""
    credentials = {"email": os.environ["RELEASE_ADMIN_EMAIL"], "password": os.environ["RELEASE_ADMIN_PASSWORD"]}
    with app("auth/login", credentials) as response:
        cookies = [c.split(";")[0] for c in response.headers.get_all("Set-Cookie") or []]
    with app("healers", cookie="; ".join(cookies)) as response:
        accounts = json.load(response)
    skip = {address.strip().lower() for address in os.environ.get("RELEASE_MAIL_SKIP", "").split(",")}
    skip.add(credentials["email"].strip().lower())
    return [a for a in accounts if a["role"] == "HEALER" and a["active"] and a["email"].lower() not in skip]


def mail_to(healer, notes):
    message = EmailMessage()
    message["Subject"] = "What's new in HealingARK"
    message["From"] = f"HealingARK <{os.environ.get('RELEASE_MAIL_FROM') or os.environ['SMTP_USER']}>"
    message["Reply-To"] = REPLY_TO
    message["To"] = healer["email"]
    message.set_content(
        f"Hello {healer['fullName']},\n\nHere's what's new in HealingARK:\n\n" + "".join(f"- {n}\n" for n in notes)
        + f"\nOpen HealingARK: {APP}\n\nWith care,\nTeam HealingARK\n\n"
        "Don't want these emails? Reply with \"stop\" and we won't send you any more.\n")
    items = "".join(f'<li style="margin:0 0 8px 0;">{html.escape(n)}</li>' for n in notes)
    page = string.Template(MAIL_HTML.read_text(encoding="utf-8"))
    message.add_alternative(page.substitute(name=html.escape(healer["fullName"]), notes=items), subtype="html")
    return message


def mail_server():
    host, port = os.environ["SMTP_HOST"], int(os.environ["SMTP_PORT"])
    context = ssl.create_default_context()
    if port == 465:
        server = smtplib.SMTP_SSL(host, port, timeout=30, context=context)
    else:
        server = smtplib.SMTP(host, port, timeout=30)
        server.starttls(context=context)
    server.login(os.environ["SMTP_USER"], os.environ["SMTP_PASSWORD"])
    return server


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
    try:
        recipients = healers()
    except Exception as error:  # its text can carry the account
        sys.exit(f"::error::The healers could not be read from the app ({failure(error)}), so nobody was mailed")
    try:
        server = mail_server()
    except Exception as error:
        sys.exit(f"::error::The mail server refused the sign-in ({failure(error)}), so nobody was mailed")
    # Marked before the first email: if this run is cut off, some emails may be missing, but none goes twice.
    set_body(release, body + "\n" + MAILED)
    sent = 0
    with server:
        for healer in recipients:
            try:
                server.send_message(mail_to(healer, notes))  # one each: nobody sees another healer's address
                sent += 1
            except Exception as error:
                print(f"::warning::An email was not accepted ({failure(error)})")
    print(f"Mailed {sent} of {len(recipients)} healers")
    if sent < len(recipients):
        sys.exit("::error::Some healers were not mailed, and running this again won't mail them")


def failure(error):
    """What went wrong, without the error's text."""
    return f"{type(error).__name__} {getattr(error, 'code', getattr(error, 'smtp_code', ''))}".strip()


if __name__ == "__main__":
    {"collect": collect, "popup": popup, "live": live, "mail": mail}[sys.argv[1]](sys.argv[2])
