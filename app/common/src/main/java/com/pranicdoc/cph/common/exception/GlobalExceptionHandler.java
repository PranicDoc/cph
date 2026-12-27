package com.pranicdoc.cph.common.exception;

import com.fasterxml.jackson.databind.exc.MismatchedInputException;
import lombok.extern.slf4j.Slf4j;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.http.ProblemDetail;
import org.springframework.orm.ObjectOptimisticLockingFailureException;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.validation.FieldError;
import org.springframework.web.HttpMediaTypeNotSupportedException;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.MissingServletRequestParameterException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.context.request.async.AsyncRequestNotUsableException;
import org.springframework.web.context.request.async.AsyncRequestTimeoutException;
import org.springframework.web.multipart.MaxUploadSizeExceededException;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.web.servlet.NoHandlerFoundException;

import java.net.URI;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

/**
 * Global exception handler → RFC 7807 ProblemDetail responses.
 */
@RestControllerAdvice
@Slf4j
public class GlobalExceptionHandler {

    @ExceptionHandler(ResourceNotFoundException.class)
    public ProblemDetail handleNotFound(ResourceNotFoundException ex) {
        ProblemDetail pd = ProblemDetail.forStatusAndDetail(HttpStatus.NOT_FOUND, ex.getMessage());
        pd.setTitle("Resource Not Found");
        pd.setType(URI.create("https://healingark.in/errors/not-found"));
        pd.setProperty("timestamp", Instant.now());
        return pd;
    }

    @ExceptionHandler(ConsentRequiredException.class)
    public ProblemDetail handleConsentRequired(ConsentRequiredException ex) {
        ProblemDetail pd = ProblemDetail.forStatusAndDetail(HttpStatus.FORBIDDEN, ex.getMessage());
        pd.setTitle("Consent Required");
        pd.setType(URI.create("https://healingark.in/errors/consent-required"));
        pd.setProperty("timestamp", Instant.now());
        return pd;
    }

    @ExceptionHandler(CaseLockedException.class)
    public ProblemDetail handleCaseLocked(CaseLockedException ex) {
        ProblemDetail pd = ProblemDetail.forStatusAndDetail(HttpStatus.LOCKED, ex.getMessage());
        pd.setTitle("Case Locked");
        pd.setType(URI.create("https://healingark.in/errors/case-locked"));
        pd.setProperty("timestamp", Instant.now());
        return pd;
    }

    @ExceptionHandler(PdfAlreadyInProgressException.class)
    public ProblemDetail handlePdfAlreadyInProgress(PdfAlreadyInProgressException ex) {
        ProblemDetail pd = ProblemDetail.forStatusAndDetail(HttpStatus.CONFLICT, ex.getMessage());
        pd.setTitle("PDF In Progress");
        pd.setType(URI.create("https://healingark.in/errors/pdf-in-progress"));
        pd.setProperty("timestamp", Instant.now());
        return pd;
    }

    @ExceptionHandler(SessionIncompleteException.class)
    public ProblemDetail handleSessionIncomplete(SessionIncompleteException ex) {
        ProblemDetail pd = ProblemDetail.forStatusAndDetail(HttpStatus.UNPROCESSABLE_ENTITY, ex.getMessage());
        pd.setTitle("Session Incomplete");
        pd.setType(URI.create("https://healingark.in/errors/session-incomplete"));
        pd.setProperty("timestamp", Instant.now());
        return pd;
    }

    @ExceptionHandler(MethodArgumentNotValidException.class)
    public ProblemDetail handleValidation(MethodArgumentNotValidException ex) {
        // Each field keeps its first problem, in the order the request listed them.
        Map<String, String> fieldErrors = new LinkedHashMap<>();
        for (FieldError error : ex.getBindingResult().getFieldErrors()) {
            fieldErrors.putIfAbsent(error.getField(), ValidationMessages.forField(error));
        }
        List<String> messages = new ArrayList<>(fieldErrors.values());
        ex.getBindingResult().getGlobalErrors().forEach(error -> messages.add(ValidationMessages.forObject(error)));
        ProblemDetail pd = ProblemDetail.forStatusAndDetail(HttpStatus.BAD_REQUEST, ValidationMessages.summary(messages));
        pd.setTitle("Validation Error");
        pd.setType(URI.create("https://healingark.in/errors/validation"));
        pd.setProperty("timestamp", Instant.now());
        pd.setProperty("errors", fieldErrors);
        return pd;
    }

    @ExceptionHandler(AccessDeniedException.class)
    public ProblemDetail handleAccessDenied(AccessDeniedException ex) {
        ProblemDetail pd = ProblemDetail.forStatusAndDetail(HttpStatus.FORBIDDEN, "Access denied");
        pd.setTitle("Forbidden");
        pd.setType(URI.create("https://healingark.in/errors/forbidden"));
        pd.setProperty("timestamp", Instant.now());
        return pd;
    }

    /**
     * A missing required @RequestParam (e.g. publish()'s consentType) must surface
     * as a clean 400, not fall through to the catch-all 500 — Spring throws this
     * before the handler body ever runs, so it is functionally identical to a
     * validation failure from the caller's perspective.
     */
    @ExceptionHandler(MissingServletRequestParameterException.class)
    public ProblemDetail handleMissingServletRequestParameter(MissingServletRequestParameterException ex) {
        ProblemDetail pd = ProblemDetail.forStatusAndDetail(HttpStatus.BAD_REQUEST, ex.getMessage());
        pd.setTitle("Bad Request");
        pd.setType(URI.create("https://healingark.in/errors/bad-request"));
        pd.setProperty("timestamp", Instant.now());
        return pd;
    }

    /**
     * A request body Jackson cannot bind (an enum value that does not exist, a wrong
     * type, malformed JSON) is the caller's mistake, so it is a 400 — previously it
     * fell through to the catch-all and was reported as a 500 with a full stack trace.
     * Detail text names only the offending field path and never uses ex.getMessage(),
     * which embeds fully-qualified class names.
     */
    @ExceptionHandler(HttpMessageNotReadableException.class)
    public ProblemDetail handleNotReadable(HttpMessageNotReadableException ex) {
        String detail = "Malformed request body";
        if (ex.getCause() instanceof MismatchedInputException mie && !mie.getPath().isEmpty()) {
            String field = mie.getPath().stream()
                    .map(ref -> ref.getFieldName() != null ? ref.getFieldName() : "[" + ref.getIndex() + "]")
                    .collect(Collectors.joining(".")).replace(".[", "[");
            detail = "Invalid value for field '" + field + "'";
        }
        ProblemDetail pd = ProblemDetail.forStatusAndDetail(HttpStatus.BAD_REQUEST, detail);
        pd.setTitle("Bad Request");
        pd.setType(URI.create("https://healingark.in/errors/bad-request"));
        pd.setProperty("timestamp", Instant.now());
        return pd;
    }

    /** A content type the endpoint doesn't take, such as JSON sent to a file upload. */
    @ExceptionHandler(HttpMediaTypeNotSupportedException.class)
    public ProblemDetail handleUnsupportedMediaType(HttpMediaTypeNotSupportedException ex) {
        ProblemDetail pd = ProblemDetail.forStatusAndDetail(HttpStatus.UNSUPPORTED_MEDIA_TYPE,
                "This request was sent in a format that isn't supported here");
        pd.setTitle("Unsupported Media Type");
        pd.setType(URI.create("https://healingark.in/errors/unsupported-media-type"));
        pd.setProperty("timestamp", Instant.now());
        return pd;
    }

    @ExceptionHandler(IllegalArgumentException.class)
    public ProblemDetail handleIllegalArgument(IllegalArgumentException ex) {
        ProblemDetail pd = ProblemDetail.forStatusAndDetail(HttpStatus.BAD_REQUEST, ex.getMessage());
        pd.setTitle("Bad Request");
        pd.setType(URI.create("https://healingark.in/errors/bad-request"));
        pd.setProperty("timestamp", Instant.now());
        return pd;
    }

    @ExceptionHandler(TokenExpiredException.class)
    public ProblemDetail handleTokenExpired(TokenExpiredException ex) {
        ProblemDetail pd = ProblemDetail.forStatusAndDetail(HttpStatus.UNAUTHORIZED, ex.getMessage());
        pd.setTitle("Token Used or Expired");
        pd.setType(URI.create("https://healingark.in/errors/token-expired"));
        pd.setProperty("timestamp", Instant.now());
        return pd;
    }

    @ExceptionHandler(FeedbackAlreadySubmittedException.class)
    public ProblemDetail handleFeedbackAlreadySubmitted(FeedbackAlreadySubmittedException ex) {
        ProblemDetail pd = ProblemDetail.forStatusAndDetail(HttpStatus.CONFLICT, ex.getMessage());
        pd.setTitle("Feedback Already Submitted");
        pd.setType(URI.create("https://healingark.in/errors/feedback-already-submitted"));
        pd.setProperty("timestamp", Instant.now());
        return pd;
    }

    /**
     * PD-37-01 (RBAC-05): a role/assignment mutation that would leave nobody able to
     * manage roles is refused. 409 CONFLICT rather than 400 BAD_REQUEST because the
     * request is well-formed and its literals are valid — what fails is a required
     * system invariant that persisting it would violate, the same category as
     * handleFeedbackAlreadySubmitted and handleOptimisticLockingFailure. A blanket
     * IllegalStateException handler is deliberately NOT added: it would silently
     * reclassify unrelated pre-existing IllegalStateException throw sites (e.g.
     * SecurityContextUtil's tenant-context checks) from 500 to 409. Using
     * ex.getMessage() is safe here because the message is a fixed compile-time
     * constant in this codebase, not driver-generated text.
     */
    @ExceptionHandler(SelfLockoutException.class)
    public ProblemDetail handleSelfLockout(SelfLockoutException ex) {
        ProblemDetail pd = ProblemDetail.forStatusAndDetail(HttpStatus.CONFLICT, ex.getMessage());
        pd.setTitle("Role Management Lockout Prevented");
        pd.setType(URI.create("https://healingark.in/errors/self-lockout"));
        pd.setProperty("timestamp", Instant.now());
        return pd;
    }

    /**
     * A business refusal of a case-review action (no instructor linked, no PDF yet, a stale or
     * already-decided version). 409 because the request is well-formed; the state of the review
     * forbids it. The message is a fixed, user-facing constant and the UI shows it verbatim.
     */
    @ExceptionHandler(ReviewRefusedException.class)
    public ProblemDetail handleReviewRefused(ReviewRefusedException ex) {
        ProblemDetail pd = ProblemDetail.forStatusAndDetail(HttpStatus.CONFLICT, ex.getMessage());
        pd.setTitle("Review Action Refused");
        pd.setType(URI.create("https://healingark.in/errors/review-refused"));
        pd.setProperty("timestamp", Instant.now());
        return pd;
    }

    @ExceptionHandler(InsufficientCreditsException.class)
    public ProblemDetail handleInsufficientCredits(InsufficientCreditsException ex) {
        ProblemDetail pd = ProblemDetail.forStatusAndDetail(HttpStatus.PAYMENT_REQUIRED, ex.getMessage());
        pd.setTitle("Insufficient Credits");
        pd.setType(URI.create("https://healingark.in/errors/insufficient-credits"));
        pd.setProperty("timestamp", Instant.now());
        return pd;
    }

    @ExceptionHandler(ServiceUnavailableException.class)
    public ProblemDetail handleServiceUnavailable(ServiceUnavailableException ex) {
        ProblemDetail pd = ProblemDetail.forStatusAndDetail(HttpStatus.SERVICE_UNAVAILABLE, ex.getMessage());
        pd.setTitle("Service Unavailable");
        pd.setType(URI.create("https://healingark.in/errors/service-unavailable"));
        pd.setProperty("timestamp", Instant.now());
        return pd;
    }

    @ExceptionHandler(RateLimitExceededException.class)
    public ProblemDetail handleRateLimitExceeded(RateLimitExceededException ex) {
        ProblemDetail pd = ProblemDetail.forStatusAndDetail(HttpStatus.TOO_MANY_REQUESTS, ex.getMessage());
        pd.setTitle("Rate Limit Exceeded");
        pd.setType(URI.create("https://healingark.in/errors/rate-limit-exceeded"));
        pd.setProperty("timestamp", Instant.now());
        return pd;
    }

    /**
     * The end of a long-lived response (the review SSE stream timing out, or the client having
     * gone away). Not an error: the response is already a committed text/event-stream, so nothing
     * is written and nothing is logged; without this the catch-all would log an ERROR per tab.
     */
    @ExceptionHandler({AsyncRequestTimeoutException.class, AsyncRequestNotUsableException.class})
    public void handleAsyncRequestEnded(Exception ex) {
        // Intentionally empty.
    }

    @ExceptionHandler(NoHandlerFoundException.class)
    public ProblemDetail handleNoHandlerFound(NoHandlerFoundException ex) {
        ProblemDetail pd = ProblemDetail.forStatusAndDetail(HttpStatus.NOT_FOUND,
                "No endpoint " + ex.getHttpMethod() + " " + ex.getRequestURL());
        pd.setTitle("Not Found");
        pd.setType(URI.create("https://healingark.in/errors/not-found"));
        pd.setProperty("timestamp", Instant.now());
        return pd;
    }

    /**
     * T-31-03: a concurrent publish for the same consentType races on the V25 unique
     * constraint uq_policy_version_type_ver. Rather than falling through to the
     * catch-all 500, surface this loudly and cleanly as a 409 so the client knows
     * to reload and retry instead of assuming the request silently corrupted state.
     * Detail text is fixed (never ex.getMessage()) — Hibernate/Postgres constraint
     * violation messages leak table/column/constraint names (T-31-09).
     */
    @ExceptionHandler(DataIntegrityViolationException.class)
    public ProblemDetail handleDataIntegrityViolation(DataIntegrityViolationException ex) {
        ProblemDetail pd = ProblemDetail.forStatusAndDetail(HttpStatus.CONFLICT,
                "The requested change conflicts with existing data. It may have been modified concurrently — reload and retry.");
        pd.setTitle("Conflict");
        pd.setType(URI.create("https://healingark.in/errors/conflict"));
        pd.setProperty("timestamp", Instant.now());
        return pd;
    }

    /**
     * PD-36-07 (36-RESEARCH.md Pitfall 3): every entity extending BaseEntity
     * carries a version column, so two concurrent edits of the same row (a
     * role, or anything else) raise this exception on the losing write.
     * Before this handler existed it fell through to the catch-all Exception
     * handler and surfaced as an opaque 500. Detail text is fixed (never
     * ex.getMessage()) so no entity/table internals leak to the client —
     * mirrors handleDataIntegrityViolation's existing non-leaking wording.
     */
    @ExceptionHandler(ObjectOptimisticLockingFailureException.class)
    public ProblemDetail handleOptimisticLockingFailure(ObjectOptimisticLockingFailureException ex) {
        ProblemDetail pd = ProblemDetail.forStatusAndDetail(HttpStatus.CONFLICT,
                "This record was changed by someone else. Reload it and try again.");
        pd.setTitle("Concurrent Modification");
        pd.setType(URI.create("https://healingark.in/errors/concurrent-modification"));
        pd.setProperty("timestamp", Instant.now());
        return pd;
    }

    /**
     * T-31-05: an oversized policy upload to the publish endpoint must not return a
     * raw 500 or leak a stack trace. Detail text is fixed (never ex.getMessage()) —
     * this project deliberately does not raise Spring Boot's default multipart
     * limits here, it only makes the resulting exception legible (T-31-09).
     */
    @ExceptionHandler(MaxUploadSizeExceededException.class)
    public ProblemDetail handleMaxUploadSizeExceeded(MaxUploadSizeExceededException ex) {
        ProblemDetail pd = ProblemDetail.forStatusAndDetail(HttpStatus.PAYLOAD_TOO_LARGE,
                "The uploaded file is too large.");
        pd.setTitle("Payload Too Large");
        pd.setType(URI.create("https://healingark.in/errors/payload-too-large"));
        pd.setProperty("timestamp", Instant.now());
        return pd;
    }

    /**
     * CreditServiceClient (WR-02) forwards upstream 4xx/5xx as a ResponseStatusException so the
     * caller sees the real status (e.g. 409 "Already on the PRO plan"). Without this handler the
     * catch-all below would swallow it and answer 500 for every upstream error.
     */
    @ExceptionHandler(ResponseStatusException.class)
    public ProblemDetail handleResponseStatus(ResponseStatusException ex) {
        HttpStatus status = HttpStatus.resolve(ex.getStatusCode().value());
        String title = status != null ? status.getReasonPhrase() : "Error";
        if (ex.getStatusCode().is5xxServerError()) {
            log.warn("Upstream/5xx ResponseStatusException {}: {}", ex.getStatusCode(), ex.getReason());
        }
        ProblemDetail pd = ProblemDetail.forStatusAndDetail(ex.getStatusCode(),
                ex.getReason() != null ? ex.getReason() : title);
        pd.setTitle(title);
        pd.setType(URI.create("https://healingark.in/errors/upstream"));
        pd.setProperty("timestamp", Instant.now());
        return pd;
    }

    @ExceptionHandler(Exception.class)
    public ProblemDetail handleGeneral(Exception ex) {
        log.error("Unhandled exception reached the catch-all handler", ex);
        ProblemDetail pd = ProblemDetail.forStatusAndDetail(
                HttpStatus.INTERNAL_SERVER_ERROR, "An unexpected error occurred");
        pd.setTitle("Internal Server Error");
        pd.setType(URI.create("https://healingark.in/errors/internal"));
        pd.setProperty("timestamp", Instant.now());
        return pd;
    }
}
