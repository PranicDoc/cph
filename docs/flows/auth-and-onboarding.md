# Flow: Sign-in and healer onboarding

## Trigger

- A healer signs in with email and password (`POST /api/v1/auth/login`) or with Google (Spring `oauth2Login`).
- The browser refreshes its tokens (`POST /api/v1/auth/refresh`) or signs out (`POST /api/v1/auth/logout`).
- An admin invites a healer (`POST /api/admin/invites`), or a visitor asks to sign up (`POST /api/v1/auth/signup`);
  the emailed token is accepted with `POST /api/v1/auth/accept-invite?token=...`.

## Steps

Password sign-in:

1. `AuthController.login` passes the request to `AuthService.login`
   (`app/auth/src/main/java/com/pranicdoc/cph/auth/controller/AuthController.java#login`).
2. The healer is looked up by email; the password hash is always compared (a dummy hash for unknown emails) so
   timing does not reveal whether the account exists. A wrong password or unknown email gives "Invalid email or
   password"; an inactive account gives "Account is deactivated"
   (`app/auth/src/main/java/com/pranicdoc/cph/auth/service/impl/AuthService.java#login`).
3. Access and refresh JWTs are set as HttpOnly cookies (`accessToken`, `refreshToken`); no token is in the body.
4. On every later request `JwtAuthFilter` reads the `accessToken` cookie (or the patient's `selfRegToken`),
   validates it and puts the healer id and role on the security context
   (`app/auth/src/main/java/com/pranicdoc/cph/common/security/JwtAuthFilter.java#doFilterInternal`).
   `TenantInterceptor` then turns on the tenant filter for that healer
   (`app/common/src/main/java/com/pranicdoc/cph/common/tenant/TenantInterceptor.java#preHandle`).

Refresh:

5. `AuthService.refresh` reads the refresh cookie, checks it is a valid refresh token for an active healer and was
   issued after the healer's last credential change, then sets new cookies
   (`app/auth/src/main/java/com/pranicdoc/cph/auth/service/impl/AuthService.java#refresh`).

Google sign-in:

6. After Google authenticates the user, `OAuth2AuthenticationSuccessHandler` finds the healer by email and
   requires the Google `sub` to equal the healer's linked `providerUserId`; otherwise it redirects to
   `/login` or `/login?error=not_linked`. On success it sets the JWT cookies, clears the HTTP-session identity and
   redirects to `/oauth2/success`
   (`app/auth/src/main/java/com/pranicdoc/cph/common/security/OAuth2AuthenticationSuccessHandler.java#onAuthenticationSuccess`).
   Linking and unlinking are `POST /api/v1/auth/link-google` and `/unlink-google`.

Invite or self-signup, then activation:

7. An admin with `HEALER_REG:CREATE` creates an invite; `InviteService.createInvite` stores a pending token and
   emails the link (`app/auth/src/main/java/com/pranicdoc/cph/auth/service/impl/InviteService.java#createInvite`).
   Self-signup always answers with the same generic body, whatever the email's state
   (`app/auth/src/main/java/com/pranicdoc/cph/auth/service/impl/InviteService.java#requestSelfSignup`).
8. `InviteService.acceptInvite` finds the pending, unexpired token, marks it accepted with a conditional update
   (a concurrent accept loses), refuses if the email already has an account, and creates the healer (role HEALER
   for self-signup) (`app/auth/src/main/java/com/pranicdoc/cph/auth/service/impl/InviteService.java#acceptInvite`).
9. It then provisions a credit account in creditService (failure is logged, not fatal), assigns the baseline
   Practitioner role (`BaselineRoleAssigner`, fail-soft), sets the auth cookies and queues a welcome email for after
   commit.

End-to-end cleanup token (machine only, not used by the UI):

10. `POST /api/v1/internal/e2e/token`, with the `accessToken` cookie of the one configured test healer, returns a
    JWT of type `E2E_CLEANUP` that lives 5 minutes. It is sent as `Authorization: Bearer` to the end-to-end delete
    and opens nothing else (`JwtAuthFilter` reads cookies only and ignores the type). Its own filter chain on
    `/api/v1/internal/e2e/**` admits only these two calls and answers everything else, including every call when
    `app.e2e.test-healer-id` is empty, with an empty 404
    (`app/auth/src/main/java/com/pranicdoc/cph/common/security/E2eCleanupAuthFilter.java#doFilterInternal`).

Release emails:

11. `PUT /api/v1/auth/me/release-emails` turns the signed-in healer's release emails on or off (Profile, "What's
    new emails"; `healer.release_emails`, on by default)
    (`app/auth/src/main/java/com/pranicdoc/cph/auth/service/impl/AuthService.java#updateReleaseEmails`).
12. `POST /api/v1/internal/release-news`, with the Deploy workflow's own key, emails the release's notes to every
    active healer who has them on
    (`app/auth/src/main/java/com/pranicdoc/cph/auth/service/impl/ReleaseNewsMailer.java#send`).

## Components

- auth: `AuthController`, `AuthService`, `InviteService`, `PasswordResetService`, `SecurityConfig`,
  `JwtAuthFilter`, `OAuth2AuthenticationSuccessHandler`, `E2eCleanupSecurityConfig`, `E2eCleanupAuthFilter`.
- common: `JwtService`, `CookieUtil`, `TenantInterceptor`, `RateLimitFilter` (in front of `JwtAuthFilter` for
  public endpoints).
- payments: `CreditService.createAccount` (account provisioning).
- rbac: `BaselineRoleAssigner`.
- notification: `NotificationSender.sendAfterCommit` for invite, welcome and reset emails.
- ui: `ui/src/pages/Login.tsx`, `ui/src/pages/AcceptInvite.tsx`, `ui/src/pages/Signup.tsx`,
  `ui/src/pages/admin/HealerRegistrationPage.tsx`.

## Data

- Reads `healer` (by email, by id); writes `healer` on activation, profile change and password change.
- Reads and updates `healer_invite_links` (status PENDING to ACCEPTED, revoked, resent).
- Writes `user_role` through the baseline role assignment.
- Writes `audit_log` (`LOGIN` without payload, `ACCEPT_INVITE`).

## Failure paths

- Wrong email or password: 400-family error "Invalid email or password" (same text for unknown email).
- Deactivated account: refused at login and at refresh.
- Expired, used or revoked invite token, or an email that already has an account: "This invite link is invalid,
  expired, or already used."
- creditService down at activation: the account is still activated; `CREDIT_ACCOUNT_PROVISION_FAILED` is logged
  and the account needs manual provisioning.
- Google account not linked: redirect to `/login?error=not_linked`; no cookies set.
- Too many requests to public endpoints: refused by the rate limiter.

## Diagram

```mermaid
sequenceDiagram
    participant UI as Browser (ui)
    participant Auth as AuthController / InviteService
    participant DB as Postgres
    participant Credit as creditService
    participant Mail as SMTP
    UI->>Auth: POST /auth/accept-invite?token=...
    Auth->>DB: find pending invite, mark accepted (conditional)
    Auth->>DB: insert healer
    Auth->>Credit: create credit account (fail-soft)
    Auth->>DB: assign baseline role (fail-soft)
    Auth-->>UI: 201 + accessToken/refreshToken cookies
    Auth->>Mail: welcome email (after commit)
    UI->>Auth: POST /auth/login
    Auth->>DB: find healer by email, compare hash
    Auth-->>UI: 200 + cookies
```
