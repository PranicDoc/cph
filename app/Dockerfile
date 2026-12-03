# ---- Stage 1: Build ----
FROM eclipse-temurin:17-jdk-alpine AS builder
WORKDIR /app

ARG GPR_USER
ARG GPR_KEY

# Dependency layer — cached unless build files change
COPY gradlew settings.gradle build.gradle ./
COPY gradle/ gradle/
COPY common/build.gradle common/
COPY domain/build.gradle domain/
COPY notification/build.gradle notification/
COPY payments/build.gradle payments/
COPY rbac/build.gradle rbac/
COPY admin/build.gradle admin/
COPY consent/build.gradle consent/
COPY masterdata/build.gradle masterdata/
COPY review/build.gradle review/
COPY patient/build.gradle patient/
COPY auth/build.gradle auth/
COPY healing/build.gradle healing/
COPY analytics/build.gradle analytics/
COPY server/build.gradle server/
RUN sh gradlew :server:dependencies --no-daemon \
      -Pgpr.user=${GPR_USER} -Pgpr.key=${GPR_KEY} \
      --quiet > /dev/null 2>&1 || true

# Source layer
COPY common/src/ common/src/
COPY domain/src/ domain/src/
COPY notification/src/ notification/src/
COPY payments/src/ payments/src/
COPY rbac/src/ rbac/src/
COPY admin/src/ admin/src/
COPY consent/src/ consent/src/
COPY masterdata/src/ masterdata/src/
COPY review/src/ review/src/
COPY patient/src/ patient/src/
COPY auth/src/ auth/src/
COPY healing/src/ healing/src/
COPY analytics/src/ analytics/src/
COPY server/src/ server/src/
RUN sh gradlew :server:bootJar --no-daemon --quiet \
      -Pgpr.user=${GPR_USER} -Pgpr.key=${GPR_KEY} && \
    mv server/build/libs/cph-*.jar server/build/libs/app.jar

# ---- Stage 2: Runtime ----
FROM eclipse-temurin:17-jre-alpine AS runtime
WORKDIR /app

RUN apk add --no-cache curl

RUN addgroup -S spring && adduser -S spring -G spring
USER spring:spring

COPY --from=builder /app/server/build/libs/app.jar ./app.jar

EXPOSE 9918

# JVM tuning is injected at runtime via JAVA_TOOL_OPTIONS in docker-compose / K8s deployment
ENTRYPOINT ["java", "-jar", "/app/app.jar"]
