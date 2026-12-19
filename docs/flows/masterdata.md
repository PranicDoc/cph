# Flow: Master data, protocol import and protocol sync

## Trigger

- A healer or the super admin reads or edits the chakra, colour and protocol catalogs and protocol-colour mappings
  on the healer app's Master data page (`/master-data`; `/api/v1/masterdata/...`, gated by `MASTER_DATA_CHAKRAS`,
  `MASTER_DATA_COLORS`, `MASTER_DATA_PROTOCOLS`). The admin app no longer has a Master data screen.
- The super admin uploads a protocol xlsx (`POST /api/v1/masterdata/protocols/import`) and polls
  `/protocols/import-jobs`. Both are SUPADM-only in `SecurityConfig`, whatever `MASTER_DATA_PROTOCOLS:IMPORT` a role grants.
- A protocol is edited, which queues an update of every open case that uses it. The protocol-sync sweeper runs hourly
  or from `POST /api/v1/internal/protocol-sync/sweep`.
- A super admin wipes master data (`DELETE /api/v1/masterdata/wipe?type=...`).

## Steps

Catalog reads and edits:

1. Catalog rows are either shared system rows (`healer_id` null) or a healer's own rows; reads return the shared rows
   plus the caller's own (`app/masterdata/src/main/java/com/pranicdoc/cph/masterdata/service/MasterDataService.java#getAllProtocols`).
2. New rows belong to the caller (a healer's rows carry their healer id; the super admin's are system rows), so a
   healer's edits never change the shared rows. Editing or deleting a system row is SUPADM-only. The old
   "unlock shared entries" (`POST /api/v1/masterdata/{chakras|colors|protocols}/elevation`) is SUPADM-only in
   `SecurityConfig` and no longer opens system rows to anyone else
   (`app/masterdata/src/main/java/com/pranicdoc/cph/masterdata/controller/MasterDataController.java#mayEditSystemRows`).
3. Protocol edit: `MasterDataService.updateProtocol` saves the row and calls `ProtocolSyncService.enqueue` in the same
   transaction (`app/masterdata/src/main/java/com/pranicdoc/cph/masterdata/service/MasterDataService.java#updateProtocol`).

Protocol sync to open cases:

4. `enqueue` stores a job row in `protocol_sync_outbox`; after commit `onQueued` dispatches it on the
   `protocolSyncExecutor` (`app/healing/src/main/java/com/pranicdoc/cph/healing/service/impl/ProtocolSyncService.java#enqueue`).
5. `dispatch` claims the row (only one caller wins), walks the open cases that use the protocol in id order, batches
   of 50, one short transaction per case, and rewrites each case's copied protocol name, book and page through
   `ProtocolSelectionResolver.refresh`. A case being edited at that moment is skipped and retried later; a failing
   case gets its own row (FAILED, retried up to 3 times, then DLQ)
   (`app/healing/src/main/java/com/pranicdoc/cph/healing/service/impl/ProtocolSyncService.java#dispatch`,
   `app/healing/src/main/java/com/pranicdoc/cph/healing/service/impl/ProtocolSelectionResolver.java#refresh`).
6. `ProtocolSyncSweeper.sweep` dead-letters stuck rows with no retries left, re-dispatches pending and failed rows,
   and emails every active SUPADM about protocols with newly dead-lettered rows
   (`app/healing/src/main/java/com/pranicdoc/cph/healing/service/impl/ProtocolSyncSweeper.java#sweep`), driven by
   `ProtocolSyncSweepScheduler` (hourly) or `InternalProtocolSyncController`.

Bulk import:

7. `ProtocolImportJobService.submitImport` reads the upload into memory, saves a `protocol_import_job` as QUEUED and
   returns it at once (202); after commit it hands the bytes to the async runner
   (`app/masterdata/src/main/java/com/pranicdoc/cph/masterdata/service/ProtocolImportJobService.java#submitImport`).
8. `ProtocolImportAsyncRunner.run` marks the job PROCESSING, calls `ProtocolImportService.importFile` and records
   COMPLETED with row counts and row errors, or FAILED with the message
   (`app/masterdata/src/main/java/com/pranicdoc/cph/masterdata/service/ProtocolImportAsyncRunner.java#run`).
9. `ProtocolImportService` reads the `Protocols` sheet (columns Protocol/Technique Name, Book, Page, Category,
   Description, Chapter, Type) and upserts protocols for the importer; when the file has `Chakras Used`,
   `Cleansing Color` and `Energizing Color` columns it also links chakras and colours to the protocol, resolving
   them by name and creating missing catalog rows
   (`app/masterdata/src/main/java/com/pranicdoc/cph/masterdata/service/ProtocolImportService.java#importFile`).

Wipe:

10. `MasterDataService.wipeMasterData` refuses anyone but SUPADM and hard-deletes the chosen catalogs in foreign-key
    order; only the `WIPE_MASTER_DATA` audit entry records it
    (`app/masterdata/src/main/java/com/pranicdoc/cph/masterdata/service/MasterDataService.java#wipeMasterData`).

## Components

- masterdata: `MasterDataController`, `MasterDataService`, `ProtocolImportJobService`, `ProtocolImportAsyncRunner`,
  `ProtocolImportService`, `ColorOrder`.
- rbac: `MasterDataElevationService`, `RbacAuthz`.
- healing: `ProtocolSyncService`, `ProtocolSyncSweeper`, `ProtocolSyncSweepScheduler`,
  `InternalProtocolSyncController`, `ProtocolSelectionResolver`.
- notification: `NotificationSender` (dead-letter alert email).
- ui: `ui/src/pages/admin/MasterDataPage.tsx` (classic) and `ui/src/ui-new/screens/admin/MasterDataScreen.tsx`,
  served at `/master-data` in the healer app; `ui/src/hooks/admin/useMasterData.ts`.

## Data

- Writes `chakra_catalog`, `prana_color_catalog`, `protocol_catalog`, `protocol_color_mapping`, `protocol_chakra`,
  `protocol_chakra_color`, `protocol_color`.
- Writes `protocol_import_job` (QUEUED → PROCESSING → COMPLETED / FAILED, counts, `errors_json`).
- Writes `protocol_sync_outbox` (job rows and per-case rows; PENDING / PROCESSING / PROCESSED / FAILED / DLQ,
  `last_case_id` progress) and the open cases' `healing_details` protocol fields.
- Writes `master_data_elevation` (unlock window).

## Failure paths

- Editing a system row without SUPADM: 403 "Unlock shared entries to edit a system protocol". Deleting one
  without SUPADM: 403.
- Unreadable upload: 400 before a job is created. A parse or database error during import: job FAILED with the
  message; bad rows are listed in the job's errors and skipped.
- Instance restart during import: the job stays QUEUED/PROCESSING **[inferred: no sweeper re-runs import jobs]**.
- Protocol sync failure for a case: retried by the sweeper up to 3 times, then DLQ and an email to super admins.
- Wipe by a non-SUPADM: 403 "Master data can only be wiped by SUPADM".

## Diagram

```mermaid
sequenceDiagram
    participant Admin as Admin UI
    participant MD as MasterDataService
    participant Out as protocol_sync_outbox
    participant Sync as ProtocolSyncService
    participant Cases as healing_case / healing_details
    participant Sweep as ProtocolSyncSweeper
    Admin->>MD: PUT /masterdata/protocols/{id}
    MD->>Out: insert job row (same transaction)
    MD-->>Sync: Queued (after commit, async)
    Sync->>Out: claim job
    loop batches of 50 open cases
        Sync->>Cases: refresh copied name/book/page (one transaction each)
    end
    Sync->>Out: PROCESSED (busy/failed cases get own rows)
    Sweep->>Out: hourly: retry FAILED/PENDING, DLQ + email SUPADM
```
