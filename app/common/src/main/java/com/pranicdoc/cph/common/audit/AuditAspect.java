package com.pranicdoc.cph.common.audit;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.pranicdoc.cph.common.security.SecurityContextUtil;
import com.pranicdoc.cph.common.tracing.RequestContext;
import jakarta.servlet.http.HttpServletRequest;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.aspectj.lang.ProceedingJoinPoint;
import org.aspectj.lang.annotation.Around;
import org.aspectj.lang.annotation.Aspect;
import org.springframework.stereotype.Component;

import java.time.Instant;
import java.util.Arrays;
import java.util.List;
import java.util.UUID;

@Aspect
@Component
@RequiredArgsConstructor
@Slf4j
public class AuditAspect {

    /** Request attribute set once a failure has been audited here; see RequestFailureAuditResolver. */
    public static final String AUDITED_ATTRIBUTE = AuditAspect.class.getName() + ".AUDITED";

    private static final int PAYLOAD_MAX_LENGTH = 4000;
    private static final int MESSAGE_MAX_LENGTH = 10_000;

    private final AuditLogWriter auditLogWriter;
    private final SecurityContextUtil securityContextUtil;
    private final HttpServletRequest httpServletRequest;
    private final ObjectMapper objectMapper;

    /**
     * Records one audit_log row per invocation regardless of outcome. Previously
     * the write only happened after joinPoint.proceed() returned successfully, so
     * any exception out of an audited method (including what surfaces to the
     * caller as a 500) left no audit trail at all — the exception just propagated
     * past the write and was logged, at best, to the application log by
     * GlobalExceptionHandler. Both branches below write a row before returning
     * or rethrowing, so success and failure are equally represented.
     */
    @Around("@annotation(auditable)")
    public Object audit(ProceedingJoinPoint joinPoint, Auditable auditable) throws Throwable {
        Object[] args = joinPoint.getArgs();
        try {
            Object result = joinPoint.proceed();
            recordAuditLog(joinPoint, auditable, args, result, AuditStatus.SUCCESS, null);
            return result;
        } catch (Throwable ex) {
            recordAuditLog(joinPoint, auditable, args, null, AuditStatus.FAILURE, ex);
            flagRequestAudited();
            throw ex;
        }
    }

    /**
     * Tells RequestFailureAuditResolver this request's failure already has a row, so
     * the exception propagating on to the web layer is not audited a second time.
     * Swallowed because @Auditable methods can also run off the request thread.
     */
    private void flagRequestAudited() {
        try {
            httpServletRequest.setAttribute(AUDITED_ATTRIBUTE, Boolean.TRUE);
        } catch (Exception ignored) {}
    }

    private void recordAuditLog(ProceedingJoinPoint joinPoint, Auditable auditable, Object[] args,
                                 Object result, AuditStatus status, Throwable failure) {
        try {
            AuditLog auditLog = new AuditLog();
            auditLog.setAction(auditable.action());
            auditLog.setPerformedAt(Instant.now());
            auditLog.setRequestId(RequestContext.requestId());
            auditLog.setCorrelationId(RequestContext.correlationId());
            auditLog.setIpAddress(httpServletRequest.getRemoteAddr());
            auditLog.setEntityType(joinPoint.getTarget().getClass().getSimpleName());
            auditLog.setStatus(status);
            auditLog.setMessage(resolveMessage(status, failure));

            try {
                auditLog.setHealerId(securityContextUtil.getCurrentHealerId());
            } catch (IllegalStateException ignored) {}

            // entityId: first UUID arg, then return value getId()/id() fallback.
            // Every DTO in the consent module (ConsentResponse, PolicyVersionResponse)
            // is a Java record, whose component accessor is id() rather than getId() —
            // AUDIT-03 depends on AuditLog.entityId pointing at the saved policy_version
            // row so the audit trail can be joined back to the version number and
            // effective date (D-05). Both reflective lookups stay inside this
            // swallow-and-return-null guard so audit reflection can never fail an
            // audited method, and the instanceof UUID narrowing still guards against a
            // non-UUID id accessor. On failure `result` is null, so this always falls
            // back to null rather than throwing.
            UUID entityId = Arrays.stream(args)
                    .filter(a -> a instanceof UUID)
                    .map(a -> (UUID) a)
                    .findFirst()
                    .orElseGet(() -> resolveEntityIdFromResult(result));
            auditLog.setEntityId(entityId);
            logOutcome(auditable.action(), entityId, status, failure);

            // payload: serialize all method args as JSON, capped at 4000 chars.
            // Captured on both outcomes so a failed call's incoming request is
            // still visible in the trail, not just successful ones.
            if (auditable.auditPayload() && args.length > 0) {
                try {
                    String json = objectMapper.writeValueAsString(args[0]);
                    auditLog.setPayload(truncate(json, PAYLOAD_MAX_LENGTH));
                } catch (Exception payloadFailure) {
                    log.warn("Could not serialize the audit payload of action {}: {}", auditable.action(),
                            payloadFailure.getClass().getSimpleName());
                }
            }

            // Queued, not saved here: this thread may already hold a pooled connection, and a
            // second one for the audit row deadlocks the pool under load (see AuditLogWriter).
            auditLogWriter.enqueue(auditLog);
        } catch (Exception ex) {
            log.error("Failed to write audit log for action: {}", auditable.action(), ex);
        }
    }

    /** One line per audited action, so the logs tell the same story as the audit trail. IDs only: never the payload. */
    private static void logOutcome(String action, UUID entityId, AuditStatus status, Throwable failure) {
        if (status == AuditStatus.SUCCESS) {
            log.info("{} succeeded entityId={}", action, entityId);
        } else {
            log.warn("{} failed entityId={} error={}", action, entityId, failure.getClass().getSimpleName());
        }
    }

    private static String resolveMessage(AuditStatus status, Throwable failure) {
        if (status == AuditStatus.SUCCESS) {
            return "Success";
        }
        String detail = failure.getMessage() != null ? failure.getMessage() : failure.getClass().getSimpleName();
        return truncate(detail, MESSAGE_MAX_LENGTH);
    }

    /** patientId() is for a registration, whose answer names the patient and the case but has no id of its own. */
    private static UUID resolveEntityIdFromResult(Object result) {
        if (result == null) return null;
        for (String accessor : List.of("getId", "id", "patientId")) {
            try {
                return result.getClass().getMethod(accessor).invoke(result) instanceof UUID uid ? uid : null;
            } catch (NoSuchMethodException tryTheNext) {
                // the result has no such accessor
            } catch (Exception unreadable) {
                return null;
            }
        }
        return null;
    }

    private static String truncate(String s, int max) {
        return s.length() > max ? s.substring(0, max) + "…" : s;
    }
}
