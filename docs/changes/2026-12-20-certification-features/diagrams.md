# Diagrams

Every "after" diagram shows the behaviour with the slice's flag on. With a flag off the new calls answer 404 and
the "before" diagram still holds.

## healing-case: before

```mermaid
sequenceDiagram
    participant UI as Session wizard
    participant Case as CaseService / SessionService
    participant DB as Postgres
    UI->>Case: POST /sessions/case (Idempotency-Key K)
    alt reached the server
        Case->>DB: lock case, save session (or replay K)
        Case-->>UI: 201
    else network error or 4xx
        Case--xUI: error
        Note over UI: toast; the entry is lost when the page is left
    end
```

## healing-case: after

```mermaid
sequenceDiagram
    participant UI as Session wizard
    participant Store as localStorage (per healer)
    participant Case as CaseService / SessionService
    participant DB as Postgres
    UI->>Case: PUT /cases/{id}/level {BASIC|ADVANCED|PSYCHOTHERAPY|null}
    Case->>DB: lock own unlocked case, set certification_level
    UI->>Case: POST /sessions/case (Idempotency-Key K)
    alt 2xx
        Case-->>UI: 201
    else 4xx or 5xx response
        Case-->>UI: error, shown as today, no draft
    else no response (offline)
        UI->>Store: save draft {caseId, payload, K}
        Note over UI: "Saved on this device"
        UI->>Case: on online or sign-in: POST /sessions/case (same K)
        Case->>DB: save once, or replay K
        Case-->>UI: 201
        UI->>Store: remove draft
    end
    Note over UI,Store: logout removes every draft first
```

## dashboard: before

```mermaid
sequenceDiagram
    participant UI as Dashboard
    participant Dash as DashboardServiceImpl
    participant Cache as Caffeine + Redis
    UI->>Dash: GET /dashboard/summary (and other reads)
    Dash->>Cache: dashboard.*[healerId]
    Dash-->>UI: counts, queues, charts
```

## dashboard: after

```mermaid
sequenceDiagram
    participant UI as Dashboard
    participant Dash as DashboardServiceImpl
    participant Cache as Caffeine + Redis
    participant Prog as Certification progress
    participant DB as Postgres
    UI->>Dash: GET /dashboard/summary (unchanged)
    Dash->>Cache: dashboard.*[healerId]
    Dash-->>UI: counts, queues, charts
    UI->>Prog: GET /certification/progress (no cache)
    alt no goal
        Prog-->>UI: no goal, programme list
        UI->>Prog: PUT /certification/goal {ACPH, dueDate}
    else goal set
        Prog->>DB: count closed cases with sessions and level, per level; approved; monitored
        Prog-->>UI: per level counted / required / left / approved / monitored, days left
    end
```

## auth-and-onboarding: before

```mermaid
sequenceDiagram
    participant Admin as Super admin UI
    participant Inv as AdminInviteController / InviteService
    participant DB as Postgres
    participant Mail as SMTP
    Admin->>Inv: POST /api/admin/invites {email}
    Inv->>DB: refuse if registered, else save or rotate pending invite
    Inv->>Mail: send invite (on the request)
    Inv-->>Admin: 201 {emailSent}
    Note over Inv: POST /auth/signup is refused (self-signup off)
```

## auth-and-onboarding: after

```mermaid
sequenceDiagram
    participant Admin as Super admin UI
    participant Bulk as BulkInviteService / EventSignupService
    participant Visitor as Visitor (no account)
    participant RL as RateLimitFilter
    participant DB as Postgres
    participant Q as Bulk mail queue -> SMTP
    Admin->>Bulk: POST /api/admin/invites/bulk (text or file)
    loop each row, own transaction
        Bulk->>DB: invalid / duplicate / registered, or save pending invite
        Bulk-->>Q: invite email after commit
    end
    Bulk-->>Admin: results in input order + counts
    Admin->>Bulk: POST /api/admin/event-links {name, expiry, max}
    Bulk-->>Admin: public link /join/{token}
    Visitor->>RL: POST /api/v1/public/event-links/{token}/requests {email}
    RL->>Bulk: within limit (else 429)
    Bulk->>DB: lock link; if open, store one PENDING request per email
    Bulk-->>Visitor: same 202 for every email (410 if not accepting)
    Admin->>Bulk: POST .../requests/approve [ids]
    Bulk->>DB: invite as bulk row, or ALREADY_REGISTERED; record decider
    Bulk-->>Q: invite email after commit
```

## case-review: before

```mermaid
sequenceDiagram
    participant Inst as Instructor UI
    participant Inbox as ReviewInboxService
    participant DB as Postgres
    Inst->>Inbox: approve / request changes on a submission
    Inbox->>DB: assigned to caller and reviewer-now (or super admin)
    Inbox-->>Inst: status saved
```

## case-review: after

```mermaid
sequenceDiagram
    participant Inst as Instructor UI
    participant Inbox as ReviewInboxService
    participant Mon as CaseMonitoringService
    participant DB as Postgres
    Inst->>Inbox: approve / request changes (unchanged)
    Inst->>Mon: GET /monitoring/healers, /monitoring/healers/{id}/cases
    Inst->>Mon: PUT /monitoring/cases/{caseId} {monitoredOn, note}
    Mon->>DB: case by id, not deleted (else 404)
    Mon->>DB: caller != case healer AND (reviewer_assignment now OR super admin)
    alt allowed
        Mon->>DB: upsert case_monitoring (audited)
        Mon-->>Inst: 200
    else
        Mon-->>Inst: 403
    end
    Inst->>Mon: DELETE /monitoring/cases/{caseId} (same rule, audited)
```

## pdf-generation: before

```mermaid
sequenceDiagram
    participant UI as Healer UI
    participant Case as CaseService
    participant R2 as R2
    UI->>Case: GET /cases/pdfs
    Case-->>UI: completed jobs (one per case)
    UI->>Case: GET /cases/download?fileUrl=...
    Case->>R2: read one report (owner checked)
    Case-->>UI: one PDF
```

## pdf-generation: after

```mermaid
sequenceDiagram
    participant UI as Healer UI
    participant Bundle as SubmissionBundleService
    participant R2 as R2
    UI->>Bundle: GET /certification/bundle/cases
    Bundle-->>UI: own cases with a completed report
    UI->>Bundle: POST /certification/bundle {caseIds in order}
    Bundle->>Bundle: every id own and not deleted (else one 404), limits (else 400)
    loop each case
        Bundle->>R2: read latest completed report (missing -> error, nothing sent)
    end
    Bundle->>Bundle: cover + index with start pages, merge (PDFBox)
    Bundle-->>UI: one PDF
    Note over UI,R2: generate, webhook and single download are unchanged
```

## rbac: before

```mermaid
sequenceDiagram
    participant UI as UI
    participant Me as MyPermissionsService
    participant Flags as FeatureFlags
    UI->>Me: GET /auth/me/permissions
    Me->>Flags: caseReview, razorpayCheckout, autoRenew
    Me-->>UI: grants + 3 flags
```

## rbac: after

```mermaid
sequenceDiagram
    participant UI as UI
    participant Me as MyPermissionsService
    participant Flags as FeatureFlags
    UI->>Me: GET /auth/me/permissions
    Me->>Flags: caseReview, razorpayCheckout, autoRenew, tracker, monitoring, bundle, eventInvites, offlineDraft
    Me-->>UI: grants + 8 flags
    Note over UI: each new entry point shows only with its flag on
```

## patient-registration: before

```mermaid
sequenceDiagram
    participant Job as Trash purge / account erase
    participant Purger as RecordPurger
    participant DB as Postgres
    Job->>Purger: purgePatient(id)
    Purger->>DB: case children (closure, symptoms, sessions, pdf_job, reviews)
    Purger->>DB: healing_case
```

## patient-registration: after

```mermaid
sequenceDiagram
    participant Job as Trash purge / account erase
    participant Purger as RecordPurger
    participant DB as Postgres
    Job->>Purger: purgePatient(id)
    Purger->>DB: case children (closure, symptoms, sessions, pdf_job, reviews)
    Purger->>DB: case_monitoring and case_monitoring_aud
    Purger->>DB: healing_case
```
