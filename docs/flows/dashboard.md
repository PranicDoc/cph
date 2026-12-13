# Flow: Healer dashboard

## Trigger

The healer opens the dashboard; the UI calls `GET /api/v1/dashboard/{summary, session-trends, patient-growth,
top-symptoms, top-protocols, upcoming-sessions, pending-reports, pending-reports/page, cases, followups,
credit-usage}`. The endpoints carry no `@PreAuthorize`; every query is scoped to the signed-in healer.

## Steps

1. `DashboardController` takes the healer id from the security context (never from the request) and calls
   `DashboardService` (`app/analytics/src/main/java/com/pranicdoc/cph/analytics/controller/DashboardController.java#getDashboardSummary`).
2. `DashboardServiceImpl.getSummary` counts active patients, sessions this month and PDFs generated this month, and
   asks creditService for the balance; a creditService error leaves the balance empty and sets
   `creditServiceUnavailable` instead of failing
   (`app/analytics/src/main/java/com/pranicdoc/cph/analytics/service/impl/DashboardServiceImpl.java#getSummary`).
3. Trends, growth, top symptoms and protocols resolve the date range (`DateRangeResolver`) and query through the
   healing and patient services (`CaseService.getTopSymptoms`, `SessionService.getSessionTrends`,
   `PatientService.getPatientGrowth`).
4. Queues: upcoming sessions (the healer's active cases), pending reports (`CLOSED` cases with no completed PDF
   job, `CaseService.getPendingReports`), cases by status, and follow-ups (feedback links sent more
   than 24 hours ago, from `feedback_link`).
5. Most reads are `@Cacheable` with the healer id first in the key, in the two-level cache (Caffeine L1, then Redis
   L2) (`app/common/src/main/java/com/pranicdoc/cph/common/cache/TwoLevelCache.java`). A credit purchase evicts
   `dashboard.summary` for the healer and `dashboard.credit-usage`; a super admin can list and refresh caches through
   `AdminCacheController` (`app/server/src/main/java/com/pranicdoc/cph/admin/AdminCacheController.java`).

## Components

- analytics: `DashboardController`, `DashboardService`, `DashboardServiceImpl`, `DateRangeResolver`.
- healing: `CaseService`, `SessionService`, `PdfJobService`.
- patient: `PatientService`.
- payments: `CreditService.getBalance` (creditService).
- common: `TwoLevelCache`, `TwoLevelCacheManager`, `CacheConfig`, `RedisConfig`.
- ui: `ui/src/pages/Dashboard.tsx`, `ui/src/ui-new/pages/NewDashboard.tsx`, `ui/src/hooks/useDashboardSummary.ts`.

## Data

- Reads `patient`, `healing_case`, `healing_session`, `pdf_job`, `feedback_link` for the healer. Writes nothing.
- Cache entries `dashboard.*` keyed by healer id (L1 TTL 45 s by default, L2 per `redis.cache.ttl-minutes`,
  default 5 min).

## Failure paths

- creditService down: the summary shows no balance and flags it unavailable; other numbers still show.
- Redis down: cache falls back to L1 only, more database load, no error.
- Stale numbers: up to the cache TTL after a change, except where an eviction runs.

## Diagram

```mermaid
sequenceDiagram
    participant UI as Healer UI
    participant Dash as DashboardServiceImpl
    participant Cache as Caffeine + Redis
    participant DB as Postgres
    participant Credit as creditService
    UI->>Dash: GET /dashboard/summary
    Dash->>Cache: dashboard.summary[healerId]
    alt miss
        Dash->>DB: counts (patients, sessions, PDFs)
        Dash->>Credit: balance (errors -> unavailable flag)
        Dash->>Cache: store
    end
    Dash-->>UI: summary
```
