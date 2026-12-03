# cph

```
gradlew.bat test              all modules' tests
gradlew.bat bootRun           run the application (set SPRING_PROFILES_ACTIVE)
gradlew.bat :server:bootJar   the runnable jar: server/build/libs/cph-<version>.jar
```

`gpr.user` and `gpr.key` (GitHub Packages) go in `%USERPROFILE%\.gradle\gradle.properties`.

## Modules

One Gradle module per feature. `server` is the only application; the others are libraries.

| Module | Holds | May depend on |
|---|---|---|
| common | shared infrastructure: errors, config, security basics, storage, tracing | none |
| domain | all entities, repositories, entity enums and the DTOs they refer to | common |
| notification | email and WhatsApp sending, outbox | common, domain |
| payments | credit and payment calls | common, domain |
| rbac | roles and permissions | common, domain |
| admin | admin screens' API | common, domain, payments |
| consent | consent types and records | common, domain, rbac |
| masterdata | catalogs and imports | common, domain, rbac, healing |
| review | case review | common, domain, admin, notification, rbac |
| patient | patients, erasure | common, domain, review |
| auth | sign-in, healers, invites, security setup | common, domain, notification, patient, payments, rbac, review |
| healing | cases, sessions, PDF jobs | common, domain, auth, notification, patient, payments, review |
| analytics | dashboards | common, domain, healing, patient, payments |
| server | main class, settings, Flyway scripts, email templates, tests that boot the app | all |

## Where new code goes

- An entity or repository goes in `domain`, whichever feature it belongs to.
- Controllers, services and other classes go in their feature's module, under `com.pranicdoc.cph.<feature>`.
- Dependencies only point as in the table. If a feature needs something from a module it may not depend on, move
  the shared type down (usually to `domain` or `common`) or invert the call with an interface or event.
- Library versions are declared only in the root `build.gradle`; a module lists what its own code uses, without
  versions.
- A test lives beside the code it tests. It lives in `server` if it boots the app or needs Flyway scripts,
  templates, application settings or other modules' sources.
