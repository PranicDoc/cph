# Spec: Certification features: progress tracker, monitored cases, submission bundle, event invites, offline session draft

Run: 2026-12-20-certification-features

## Problem

Healers working towards certification must document a fixed number of cases of each level by a due date, have
some of them monitored by a facilitator, and hand the foundation one combined document. Today HealingARK gives
them none of this: they count cases by hand, monitoring is recorded nowhere, and each case report is a separate
PDF (`GET /api/v1/cases/pdfs`). Admins can invite only one email at a time (`POST /api/admin/invites`), which does
not work for a gathering of thousands of healers, and self-signup is off (`app.self-signup.enabled: false`).
Healers often record sessions where the connection drops; a session entered while offline is lost.

This card adds five features, delivered as five slices in this order: (1) certification progress tracker,
(2) monitored cases, (3) submission bundle, (4) bulk and event invites, (5) offline session draft.

## Users affected

- Healers working towards certification: pick a programme and due date, see their progress on the dashboard,
  download one bundle PDF of their cases, and keep an unsent session on their phone.
- Instructors (reviewers) assigned to a healer: mark that healer's cases monitored and undo it.
- Admins who onboard healers (holders of `HEALER_REG` permissions): invite many emails at once, and run event
  sign-up links whose requests they approve.
- People at an event who are not yet healers on HealingARK: ask to join through a public event form.
- Healers not working towards certification, and every user while the new flags are off: nothing changes.

## Acceptance criteria

Terms used below:

- **Programme**: a certification programme with a code, a name and a required number of counted cases per level.
  Only ACPH exists for now: SIMPLE 10, ADVANCED 10, PSYCHOTHERAPY 5. The numbers are stored as data, not code.
- **Level of a case**: SIMPLE, ADVANCED or PSYCHOTHERAPY, from the existing `HealingLevel` values `BASIC` (shown as
  simple), `ADVANCED` and `PSYCHOTHERAPY`. See open question 1: cases have no level today.
- **Counted case**: a case of the healer that is not deleted, has status `CLOSED`, has at least one session and has
  a level. A `CONTINUED` case is not counted.
- **Approved case**: a counted case whose latest review submission is `APPROVED`.
- **Monitored case**: a counted case that is marked monitored (slice 2).
- **Report**: the case's latest `COMPLETED` PDF job with a file.
- **Flag off**: each slice has its own feature flag, read like the existing case review flag
  (`FeatureFlags`, Harness FME, per healer where a healer is signed in), default off in every environment.

### Cross-cutting

#### AC1: Each slice is off by default

- Given a fresh environment with no flag configuration (no Harness SDK key)
- When the app starts
- Then the five new flags (tracker, monitored cases, submission bundle, bulk and event invites, offline session
  draft) all evaluate to off, and the app behaves exactly as before this card for every user
- And every new API endpoint of a slice whose flag is off answers 404, including the public event endpoints
- And the UI shows no entry point (menu item, dashboard card, button, form) of a slice whose flag is off

#### AC2: New screens are translated

- Given any new label, message or button text added by this card
- When the UI is built
- Then the text comes from the translation files under `ui/src/i18n/locales/`, with non-empty English and Tamil
  text written for it, and `ui/src/i18n/locales.test.ts` passes (every language file has every key)
- And switching the language to Tamil shows the Tamil text on each new screen

#### AC3: New screens work on a phone

- Given a viewport 360 px wide
- When each new screen is opened (tracker card and programme picker, monitored marking, bundle picker, bulk
  invite, event links and requests, public event form, offline draft notice)
- Then the page has no horizontal scroll, every control can be reached and used, and no text is cut off

#### AC4: Migrations start at V72

- Given the Flyway scripts in `app/server/src/main/resources/db/migration`
- When the card's scripts are added
- Then the first new script is `V72__...` and the numbers are consecutive with no gap, and the app starts against a
  database at V71 and migrates cleanly

### Slice 1: Certification progress tracker

#### AC5: A healer sets the level of a case

- Given a healer's own case with no level
- When the healer sets its level to simple, advanced or psychotherapy, from the case screen
- Then the case's level is saved and shown on the case, and the tracker counts it under that level once it is a
  counted case
- And the healer can change or clear the level later; clearing it removes the case from the counts
- And a value other than the three levels is refused with 400
- And setting the level of another healer's case is refused (403 or 404) and nothing changes
- And a case with no level is never counted; the tracker shows how many closed cases have no level, so the healer
  can fix them

#### AC6: A healer picks a programme and a due date

- Given a healer with the tracker flag on and no programme chosen
- When the healer opens the dashboard
- Then a tracker card invites them to pick a programme; the programme list contains ACPH
- When the healer picks ACPH and a due date
- Then the choice is saved for that healer and the card shows their progress (AC7)
- And the healer can later change the due date or the programme, or stop tracking; stopping hides the progress
  and keeps their cases unchanged
- And a missing programme, an unknown programme code or a missing due date is refused with 400 and nothing is saved
- And a healer can only read and change their own choice; there is no request parameter that names another healer

#### AC7: The dashboard shows counts against the programme and what is left

- Given a healer tracking ACPH with, for example, 4 counted simple, 10 counted advanced, 6 counted psychotherapy
  cases, of which 2 simple are approved
- When the healer opens the dashboard
- Then the tracker shows, per level: counted cases, required cases, cases left (required minus counted, never below
  0), and approved cases as a separate number: simple 4 of 10 (6 left, 2 approved), advanced 10 of 10 (0 left),
  psychotherapy 6 of 5 (0 left)
- And it shows the due date and the days left until it, or that the due date has passed
- And a level whose requirement is met is shown as complete
- And when every level is complete the tracker says the case requirement is met

#### AC8: Only qualifying cases count

- Given a healer's cases of one level in these states: closed with two sessions; closed with no session; `ACTIVE`;
  `CONTINUED`; `DRAFT`; closed and then deleted; closed with no level
- When the tracker is read
- Then only the closed case with sessions is counted
- And a case of another healer is never counted, whatever its state
- And after a counted case is deleted, reopened by a new session, or has its level changed, the next read of the
  tracker reflects it (no stale count after the change)

#### AC9: Programme requirements are data

- Given the ACPH programme stored with its requirement per level
- When an extra programme with other numbers is added to the stored data (no code change)
- Then it appears in the programme list and a healer tracking it sees counts against its numbers

### Slice 2: Monitored cases

#### AC10: The assigned reviewer marks a case monitored

- Given an instructor who is currently the assigned reviewer of healer H (`reviewer_assignment`)
- When the instructor marks one of H's cases monitored with a date and an optional note
- Then the case is saved as monitored with that date, the note, who marked it and when
- And H sees on the case that it is monitored, the date and the note
- And a date in the future, or a note longer than the allowed length, is refused with 400 and nothing is saved
- And marking an already monitored case again replaces its date and note

#### AC11: The assigned reviewer undoes the mark

- Given a case of H marked monitored
- When H's currently assigned reviewer undoes the mark
- Then the case is no longer monitored and the tracker's monitored count drops by one on the next read
- And the change is recorded in the audit log, as marking is

#### AC12: Nobody else can mark or undo

- Given a case of healer H
- When the mark or the undo is asked by H themself, by an instructor who is not H's assigned reviewer now (including
  a former reviewer of H), or by any other healer
- Then it is refused with 403 (or 404) and the case's monitored state is unchanged
- And H can never mark their own case, even if they hold `CASE:REVIEW` or are a reviewer of other healers
- And a super admin may mark and undo, following the review inbox's existing super admin rule, but not on their own
  cases (open question 4)
- And a deleted case cannot be marked (404)

#### AC13: The tracker shows monitored counts per level

- Given a healer tracking ACPH with, per level, some counted cases marked monitored
- When the tracker is read
- Then each level shows monitored counted cases against the required monitored number, and how many are left
- And the required monitored number per level comes from configuration, default 2 for each level
- And a monitored case that is not a counted case (for example still `ACTIVE`) is not included in the monitored
  count

### Slice 3: Submission bundle

#### AC14: The healer picks cases that have a report

- Given a healer with some cases that have a report and some that do not
- When the healer opens the bundle screen
- Then it lists only the healer's own, not deleted cases that have a report, with their level, closure date and
  review status, and lets the healer select some of them and set their order

#### AC15: The healer downloads one PDF

- Given a healer who selected three of their cases with reports
- When they ask for the bundle
- Then they receive one PDF whose pages are, in order: a cover page; an index; then each selected case's report in
  the chosen order, each report complete and unchanged
- And the cover page shows the healer's current name, the programme they track (when they track one), the number
  of cases and the date the bundle was made
- And the index lists each case with its position, level, closure date and the page number where its report starts,
  and each page number is correct in the produced file
- And the text on the cover and index uses the layout and branding of HealingARK, not of any foundation

#### AC16: A bundle can never include another healer's case

- Given a selection that contains a case of another healer (by id), or a deleted case
- When the bundle is asked for
- Then the whole request is refused with 403 or 404 and no file is produced; no part of the other healer's report is
  returned, and the refusal does not say whether the case exists
- And the same holds when every selected case belongs to another healer

#### AC17: Bad selections are refused clearly

- Given a selection that is empty, has more cases than the allowed maximum, repeats a case, or contains one of the
  healer's cases that has no report
- When the bundle is asked for
- Then it is refused with 400 and a message naming the problem (for a case without a report, which case), and no
  file is produced
- And if a report file is missing from storage at build time, the request fails with a clear error and no partial
  bundle is returned

### Slice 4: Bulk and event invites

#### AC18: An admin invites a list of emails

- Given an admin with `HEALER_REG:CREATE`
- When they paste a list of emails (one per line or separated by commas) or upload a CSV or text file of emails
- Then every row gets one result, shown in a table in input order: **invited** (a normal invite was created and
  emailed, as `POST /api/admin/invites` does today, including re-sending an existing pending invite), **already
  registered** (a healer with that email exists; nothing sent), **invalid** (not a valid email; nothing sent), or
  **duplicate** (the same email, ignoring case and spaces, appeared earlier in the list; nothing sent for it)
- And the counts per result are shown
- And one bad row never stops the other rows
- And a list with more rows than the allowed maximum, or a file that is not CSV or text, is refused with 400 and no
  invite is sent
- And a caller without `HEALER_REG:CREATE` is refused with 403 and no invite is sent

#### AC19: An admin creates an event sign-up link

- Given an admin with `HEALER_REG:CREATE`
- When they create an event link with a name, an expiry date and time, and a maximum number of requests
- Then they get a public link that cannot be guessed, and see the link listed with its name, expiry, maximum,
  number of requests so far and pending requests
- And an expiry in the past or a maximum below 1 is refused with 400
- And the admin can close a link early; a closed link accepts no more requests
- And a caller without the permission is refused with 403

#### AC20: A visitor asks to join through an event link

- Given an open event link (not expired, not closed, maximum not reached)
- When a visitor submits the public form with an email
- Then a pending request is stored for that link and the visitor sees one generic confirmation, for example "If
  this email can join, you will receive an invite once the organisers approve it."
- And the response (status, body and timing, as far as a test can observe) is the same whether the email is new,
  already registered, already invited, or already requested on this link; an email already requested on this link
  creates no second request and does not count again towards the maximum
- And no account and no invite is created at this point
- And an invalid email is refused with 400 and nothing is stored
- And self-signup stays off: `POST /api/v1/auth/signup` behaves exactly as before

#### AC21: Closed, expired or full links take no requests

- Given an event link that is expired, closed, or has reached its maximum number of requests, or a token that names
  no link
- When the visitor opens the form or submits it
- Then they see that the link is not accepting requests, and nothing is stored
- And the answer is the same for an unknown token as for an expired one

#### AC22: The public form is rate limited

- Given the public event endpoints
- When one client sends more requests than the allowed limit in a minute (the limit is configuration, defaulting
  to the existing self-signup limit of 5 per minute)
- Then the extra requests are refused with 429 and nothing is stored for them, as the existing `RateLimitFilter`
  does for `/api/v1/auth/signup`

#### AC23: An admin approves or rejects requests

- Given pending requests on an event link
- When an admin with `HEALER_REG:CREATE` approves one or several
- Then each approved request gets the normal invite (as AC18 "invited"), unless the email is now registered, in
  which case no invite is sent and the request shows "already registered" to the admin
- And when an admin rejects a request, no invite is sent and the visitor is not emailed
- And each request shows its state (pending, approved, rejected, already registered) and who decided it and when
- And deciding a request that is already decided changes nothing and sends nothing again
- And a caller without the permission is refused with 403

### Slice 5: Offline session draft

#### AC24: The app can be installed on a phone

- Given the app opened in a phone browser that supports installing web apps (Chrome on Android)
- When the browser checks the app
- Then the app is installable: it serves a web app manifest with the HealingARK name, icons and a start URL, and a
  service worker is registered
- And opening the installed app shows the sign-in page or the signed-in app as the browser does

#### AC25: An unsent session is kept on the device

- Given a healer with the offline draft flag on, filling in a session for one of their cases
- When they submit it while the device is offline, or the submit fails because the network is unreachable
- Then the entry is kept on the device as a draft for that case, and the screen says it is saved on this device and
  will be sent when the connection returns
- And reloading the page or reopening the app while still offline shows the draft is still pending
- And a submit refused by the server (a 4xx answer such as a validation error) is not treated as offline: the
  healer sees the error as today and no draft is kept

#### AC26: The draft is sent once when the connection returns

- Given a pending draft and the healer still signed in
- When the connection returns (or the app is reopened online)
- Then the draft is sent with the same `Idempotency-Key` it was first submitted with, so the server holds exactly one
  session for it, even if an earlier attempt reached the server before the connection dropped, and even if the
  send is retried several times
- And after the server accepts it the draft is removed from the device and the healer is told it was sent
- And if the server refuses it (4xx), the draft stays, the healer sees the error and can open it to correct it or
  discard it

#### AC27: Drafts are cleared on logout and belong to one healer

- Given a pending draft on the device
- When the healer logs out
- Then the draft is removed from the device and is never sent
- And a draft is never sent under another healer's sign-in on the same device

#### AC28: No other patient data is kept offline

- Given the app installed and used online
- When the device goes offline
- Then no API response (patients, cases, sessions, PDFs, reports) is served from a device cache; only the app's own
  static files may be cached
- And the only patient data stored on the device by this card is the pending session draft
- And there is no offline browsing of patients or cases and no background sync of other data

## Non-goals

- No helper, assistant or proxy login.
- No foundation submission format: the bundle uses our own layout until a format is given.
- No programmes other than ACPH in the seeded data, and no admin screen to edit programmes.
- No changes to how review submissions, approvals or dismissals work.
- No change to self-signup; it stays off.
- No offline browsing of patients or cases, no offline case creation, no sync of anything except the one session
  draft; no native mobile app.
- No charge in credits for making a bundle.
- No reminders or emails about the due date.
- No change to pdfWorker or `common-dtos`.

## Risk class

high: adds a public unauthenticated endpoint and a new path to send invites (onboarding and abuse surface),
cross-healer authorization rules on monitoring and on a PDF bundle of patient reports, device storage of patient
session data with a service worker, and several schema migrations.

## Migration needed

yes: new tables or columns (from V72) for programmes with their per-level requirements (seeded with ACPH 10/10/5),
the healer's chosen programme and due date, the level of a case (open question 1), the monitored mark of a case
(date, note, who, when), event sign-up links and their requests. Existing rows need no backfill: existing cases
start with no level and not monitored.

## Open questions for the owner

1. **Cases have no level today.** The card says the level "comes from the case's existing HealingLevel", but
   `HealingLevel` is stored only on the healer (`healer.healing_level`), not on `healing_case`. Assumption: add a
   level to each case that the healer sets (AC5); existing cases start with none and are not counted until the
   healer sets it. Alternatives the owner may prefer: take the level from the healer's profile (then all of a
   healer's cases would share one level), or derive it from the case's book page fields (`basic_book_pg`,
   `advanced_book_pg`, `psychotherapy_pg`).
2. **Which closed cases count.** Assumption: every qualifying case of the healer counts, whenever it was closed; no
   start date. A `CONTINUED` case does not count.
3. **One flag per slice.** Assumption: five flags, each default off and evaluated per healer like the case review
   flag. The public event form has no signed-in healer, so its flag is read without a healer (global value).
4. **Super admin and monitoring.** Assumption: a super admin may mark and undo on any healer's case except their
   own, matching the review inbox's super admin bypass. Say if only the assigned reviewer should be allowed.
5. **Monitored count.** Assumption: only counted cases (closed, with a session, with a level) count as monitored in
   the tracker; the required monitored number (default 2 per level) is one configuration value per level, the same
   for every programme.
6. **Bundle limits and index content.** Assumptions: at most 30 cases per bundle (configurable); the cover and
   index show no patient names, only position, level, closure date and start page; the latest completed report is
   used even if the case changed after it was generated; no credits are charged.
7. **Bulk invite limits.** Assumptions: at most 500 rows per list (configurable); an email with a pending invite
   is reported as "invited" and its invite is re-sent with a new link, as the single invite does today.
8. **Event form fields and rejection.** Assumptions: the public form asks only for an email (like self-signup);
   admins can reject a request as well as approve it, and a rejected visitor gets no email.
9. **Installability and the flag.** Assumption: the manifest and service worker are served to everyone because
   they cache no data (AC28), while the offline draft behaviour itself is behind its flag. If installability must
   also be behind the flag, it can only be known after sign-in.
10. **Draft when the sign-in expires.** Assumption: an expired sign-in is not a logout; the draft stays on the
    device and is sent after the same healer signs in again. An explicit logout removes it (AC27). One draft per
    case is kept; a newer offline submit for the same case replaces the older draft only if the older was never
    sent.
11. **Translations.** The card asks for English and Tamil at least, but `locales.test.ts` fails unless every
    language file has every key. Assumption: Hindi, Telugu, Kannada and Malayalam files get the keys too, with
    English text as a placeholder where no translation is written.
