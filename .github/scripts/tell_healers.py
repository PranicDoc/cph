"""Tells healers what's new after a release: in the app's one-time popup, and by email.

Run by .github/workflows/tell-healers.yml. Standard library only, plus ssh.

  notes [TAG]   Writes the notes for healers at the top of the GitHub release, to be read and edited there.
                They come from every release since the one healers were last told about: from the bullets
                under "## What healers will notice" in each pull request, or its title if it has no such part.
  tell [TAG]    Shows the release's notes in the app and emails them to every active healer. Only for a
                release that is live and has its notes.

Without a TAG: the latest release. The app only shows whats-new.json, which this script puts next to its
pages on the server; the next deploy of the pages clears it. This repository and its workflow logs are public,
so no name, address or error text of a mail, sign-in or server is ever printed, only counts.
"""
import html
import json
import os
import re
import smtplib
import ssl
import string
import subprocess
import sys
import tempfile
import urllib.request
from email.message import EmailMessage
from pathlib import Path

HEADING = "## What healers will notice"
TOLD = "<!-- healers: told -->"
NEEDED = ("RELEASE_ADMIN_EMAIL", "RELEASE_ADMIN_PASSWORD", "VM_HOST", "VM_USER",
          "SMTP_HOST", "SMTP_PORT", "SMTP_USER", "SMTP_PASSWORD")

APP = "https://app.healingark.in"
REPLY_TO = "hello@healingark.in"
MAIL_HTML = Path(__file__).with_name("tell_healers_mail.html")

# The server's folder and service names are those of PranicDoc/infra (ansible/inventory/group_vars/prod.yml).
LIVE_IMAGES = "cd /opt/pranicdoc && docker inspect -f '{{.Config.Image}}' $(docker compose ps -q cph ui)"
SHOW_NOTES = ("cd /opt/pranicdoc && docker compose exec -T ui sh -c "
              "'cd /usr/share/nginx/html && cat > whats-new.tmp && chmod 644 whats-new.tmp && mv whats-new.tmp whats-new.json'")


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
        headers={"Content-Type": "application/json", "User-Agent": "healingark-tell-healers", **({"Cookie": cookie} if cookie else {})})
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


def release_for(tag):
    return next((r for r in releases() if not tag or r["tag_name"] == tag), None) or sys.exit(f"::error::There is no release {tag}")


def set_body(release, body):
    github("PATCH", f"releases/{release['id']}", {"body": body})


def pull_request_notes(release):
    """What each pull request of a release says to healers, from the list GitHub put on the release."""
    pull = rf"^\* (.+) by @(\S+) in \S+/{re.escape(os.environ['GITHUB_REPOSITORY'])}/pull/(\d+)\s*$"
    for title, author, number in re.findall(pull, (release["body"] or "").replace("\r\n", "\n"), flags=re.M):
        text = github("GET", f"pulls/{number}")["body"] or ""
        if HEADING in text:
            yield from notes_in(text)
        elif not author.endswith("[bot]"):
            yield title


def notes(tag):
    release = release_for(tag)
    tag, body = release["tag_name"], release["body"] or ""
    if HEADING in body:
        print(f"{tag} already has its notes for healers. Edit them on the release, or remove that part and run this again.")
        return
    earlier = [r for r in releases() if version(r["tag_name"]) < version(tag)]
    told = next((i for i, r in enumerate(earlier) if TOLD in (r["body"] or "")), 0)  # never told: this release only
    found = [n for r in [release, *earlier[:told]]
             for n in (notes_in(r["body"]) if HEADING in (r["body"] or "") else pull_request_notes(r))]
    lines = "\n".join(f"- {n}" for n in dict.fromkeys(found)) or "- None"
    set_body(release, f"{HEADING}\n{lines}\n\n{body}")
    print(f"Notes for healers on {tag}:\n{lines}\n\nEdit them on the release, then run this again with the box ticked.")


def tell(tag):
    missing = [name for name in NEEDED if not os.environ.get(name)]
    if not (os.environ.get("VM_SSH_KEY") or os.environ.get("VM_PASSWORD")):
        missing.append("VM_SSH_KEY")
    if missing:
        sys.exit(f"::error::Nobody was told. These secrets are not set: {', '.join(missing)}")
    release = release_for(tag)
    tag, body = release["tag_name"], release["body"] or ""
    items = notes_in(body)
    if not items:
        sys.exit(f"::error::Nobody was told: {tag} has no notes for healers. Run this without the tick first, and read them.")

    # Everything that can fail is tried before anyone is told.
    live = attempt("The server could not be reached", server, LIVE_IMAGES)
    if not any(image.endswith(f":{tag}") for image in live.split()):
        sys.exit(f"::error::Nobody was told: {tag} is not live. Deploy it first.")
    told = TOLD in body
    if not told:
        recipients = attempt("The healers could not be read from the app", healers)
        mailbox = attempt("The mail server refused the sign-in", mail_server)

    news = {"version": tag, "notes": items}
    attempt("The notes could not be put in the app", server, SHOW_NOTES, json.dumps(news))
    if attempt("The app could not be read back", shown) != news:
        sys.exit("::error::The app doesn't show the notes, so nobody was mailed")
    print(f"What's new shows the notes of {tag}")
    if told:
        print("Healers were already mailed about this release, so no email was sent")
        return
    # Marked before the first email: if this run is cut off, some emails may be missing, but none goes twice.
    set_body(release, body + "\n" + TOLD)
    send(mailbox, recipients, items)


def server(command, text=""):
    """Runs a command on the prod server, with the key when there is one, otherwise the password."""
    with tempfile.TemporaryDirectory() as folder:
        ssh = ["ssh", "-o", "StrictHostKeyChecking=accept-new", "-o", "ConnectTimeout=20"]
        env = dict(os.environ)
        if env.get("VM_SSH_KEY"):
            key = Path(folder, "key")
            key.touch(mode=0o600)
            key.write_text(env["VM_SSH_KEY"].replace("\r\n", "\n").strip() + "\n", encoding="utf-8")
            ssh += ["-o", "BatchMode=yes", "-i", str(key)]
        else:
            ssh = ["sshpass", "-e", *ssh]
            env["SSHPASS"] = env["VM_PASSWORD"]
        done = subprocess.run([*ssh, f"{env['VM_USER']}@{env['VM_HOST']}", command], input=text, env=env,
                              capture_output=True, text=True, timeout=120, check=True)
        return done.stdout


def shown():
    request = urllib.request.Request(f"{APP}/whats-new.json", headers={"User-Agent": "healingark-tell-healers"})
    with urllib.request.urlopen(request, timeout=30) as response:
        return json.load(response)


def send(mailbox, recipients, items):
    sent = 0
    with mailbox:
        for healer in recipients:
            try:
                mailbox.send_message(mail_to(healer, items))  # one each: nobody sees another healer's address
                sent += 1
            except Exception as error:
                print(f"::warning::An email was not accepted ({failure(error)})")
    print(f"Mailed {sent} of {len(recipients)} healers")
    if sent < len(recipients):
        sys.exit("::error::Some healers were not mailed, and running this again won't mail them")


def attempt(problem, step, *args):
    try:
        return step(*args)
    except Exception as error:  # its text can carry an account or the server's address
        sys.exit(f"::error::{problem} ({failure(error)}), so nobody was mailed")


def failure(error):
    """What went wrong, without the error's text."""
    code = next((getattr(error, a) for a in ("code", "smtp_code", "returncode") if hasattr(error, a)), "")
    return f"{type(error).__name__} {code}".strip()


if __name__ == "__main__":
    {"notes": notes, "tell": tell}[sys.argv[1]](sys.argv[2].strip())
