# Flow: Roles and permissions

## Trigger

- Every gated API call: `@PreAuthorize("@rbacAuthz.hasPermission('<RESOURCE>','<VERB>')")` on the controller method.
- The UI asks what the signed-in user may do (`GET /api/v1/auth/me/permissions`) to show only usable screens.
- An admin manages roles and assignments (`/api/admin/roles`, `/api/admin/roles/{id}/users`,
  `/api/admin/roles/catalog`, `POST /api/admin/roles/practitioner/backfill`), gated by `ROLES:*`.
- A new healer is activated (baseline role assignment, see `docs/flows/auth-and-onboarding.md`).

## Steps

Permission check:

1. `RbacAuthz.hasPermission` returns true at once for role SUPADM (the only SUPADM bypass in the code). It fails
   closed when there is no role on the context, the resource or verb literal is unknown, or there is no healer id
   (`app/rbac/src/main/java/com/pranicdoc/cph/rbac/RbacAuthz.java#hasPermission`).
2. Otherwise `RolePermissionLookupService.hasPermission` loads the healer's `user_role` rows and the
   `role_permission` grants of those roles, and allows only an exact (resource, operation) match
   (`app/rbac/src/main/java/com/pranicdoc/cph/rbac/service/RolePermissionLookupService.java#hasPermission`).
3. A false answer makes Spring Security refuse with 403. Some endpoints are deliberately ungated because they run on
   patient tokens or are self-service (patient self-registration, feedback submission, consent endpoints,
   registration-link generation); they are scoped inside the service instead.
4. Row ownership is separate from permissions: `TenantInterceptor` scopes queries to the healer and services call
   `RecordAccess.requireOwner` (`app/common/src/main/java/com/pranicdoc/cph/common/security/RecordAccess.java`).

Role management:

5. `RbacRoleService` creates, updates, lists and deletes roles with their grants; only grants allowed by the
   resource's verb list are accepted (`app/rbac/src/main/java/com/pranicdoc/cph/rbac/service/RbacRoleService.java#create`).
6. `RoleAssignmentService.assign` requires the role and the healer to exist and refuses a duplicate assignment;
   `unassign` deletes the row (Envers keeps the history)
   (`app/rbac/src/main/java/com/pranicdoc/cph/rbac/service/RoleAssignmentService.java#assign`).
7. `RoleManagerGuard` refuses a role edit, role delete or unassignment that would leave nobody able to manage roles
   (`app/rbac/src/main/java/com/pranicdoc/cph/rbac/service/RoleManagerGuard.java`).
8. `BaselineRoleSeeder` makes sure the baseline Practitioner role exists at startup; `BaselineRoleAssigner` gives it
   to new healers (fail-soft); the backfill endpoint gives it to existing healers who lack it
   (`app/rbac/src/main/java/com/pranicdoc/cph/rbac/baseline/BaselineRoleAssigner.java#assignTo`).
9. `MyPermissionsService` returns the SUPADM flag or the union of the user's grants for the UI; it decides nothing on
   the server.

## Components

- rbac: `RbacAuthz`, `RolePermissionLookupService`, `RbacRoleService`, `RoleAssignmentService`,
  `RoleAssignmentQueryService`, `RoleManagerGuard`, `RbacCatalogService`, `MyPermissionsService`, the `baseline`
  package, `RbacRoleController`, `RoleUserAssignmentController`, `RbacCatalogController`,
  `BaselineRoleBackfillController`.
- domain: `Resource` and `Operation` enums, `rbac_role`, `role_permission`, `user_role` entities.
- common: `SecurityContextUtil`, `TenantInterceptor`, `RecordAccess`.
- auth: `BootstrapController` (`POST /api/v1/bootstrap` creates the first admin healer and locks once any healer
  exists; `/assign-role` is SUPADM-only).
- ui: `ui/src/pages/admin/RolesPage.tsx`, `ui/src/pages/admin/RoleFormPage.tsx`, `ui/src/lib/adminAccess.ts`.

## Data

- Reads `user_role`, `role_permission` on each gated call. Writes `rbac_role`, `role_permission`, `user_role`
  and their `_aud` history.
- `healer.role` holds the coarse role (SUPADM, HEALER) carried in the JWT.

## Failure paths

- No grant: 403. Unknown resource or verb literal in an annotation: always false (403), a code bug.
- Change that would leave no role manager: refused with a message, nothing written.
- Baseline assignment failure at activation: logged; the healer may lack grants until the backfill runs.

## Diagram

```mermaid
sequenceDiagram
    participant UI as Browser
    participant Sec as Spring Security (@PreAuthorize)
    participant Authz as RbacAuthz
    participant Lookup as RolePermissionLookupService
    participant DB as Postgres
    UI->>Sec: request with accessToken cookie
    Sec->>Authz: hasPermission(RESOURCE, VERB)
    alt role SUPADM
        Authz-->>Sec: true
    else
        Authz->>Lookup: hasPermission(healerId, resource, op)
        Lookup->>DB: user_role, role_permission
        Lookup-->>Authz: exact match?
        Authz-->>Sec: true / false
    end
    Sec-->>UI: controller result or 403
```
