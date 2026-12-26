package com.pranicdoc.cph.auth.service.impl;

import com.pranicdoc.cph.auth.dto.ChangePasswordRequest;
import com.pranicdoc.cph.auth.dto.FeedbackSessionResponse;
import com.pranicdoc.cph.auth.dto.HealerRequest;
import com.pranicdoc.cph.auth.dto.HealerResponse;
import com.pranicdoc.cph.auth.dto.ReleaseEmailsRequest;
import com.pranicdoc.cph.auth.dto.ReviewPreferencesRequest;
import com.pranicdoc.cph.review.service.ReviewerAssignmentService;
import com.pranicdoc.cph.auth.dto.UiVersionRequest;
import com.pranicdoc.cph.auth.dto.LinkGoogleRequest;
import com.pranicdoc.cph.auth.dto.LoginRequest;
import com.pranicdoc.cph.auth.model.Healer;
import com.pranicdoc.cph.auth.repository.HealerRepository;
import com.pranicdoc.cph.auth.service.HealerCacheService;
import com.pranicdoc.cph.common.audit.Auditable;
import com.pranicdoc.cph.common.dto.ApiResponse;
import com.pranicdoc.cph.common.enums.LinkStatus;
import com.pranicdoc.cph.common.feature.FeatureFlags;
import com.pranicdoc.cph.common.exception.InsufficientCreditsException;
import com.pranicdoc.cph.common.exception.ResourceNotFoundException;
import com.pranicdoc.cph.common.exception.TokenExpiredException;
import com.pranicdoc.cph.common.security.CookieUtil;
import com.pranicdoc.cph.common.security.GoogleTokenVerifier;
import com.pranicdoc.cph.common.security.JwtService;
import com.pranicdoc.cph.common.security.RevokedRefreshTokens;
import com.pranicdoc.cph.common.security.SecurityContextUtil;
import com.pranicdoc.cph.healing.model.HealingSession;
import com.pranicdoc.cph.healing.repository.SessionRepository;
import com.pranicdoc.cph.notification.entity.FeedbackLink;
import com.pranicdoc.cph.notification.repository.FeedbackLinkRepository;
import com.pranicdoc.cph.payments.CreditServiceClient;
import com.pranicdoc.cph.patient.model.RegistrationLink;
import com.pranicdoc.cph.patient.repository.RegistrationLinkRepository;
import io.jsonwebtoken.Claims;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import lombok.RequiredArgsConstructor;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.web.client.RestClient;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

import static com.pranicdoc.cph.common.security.JwtAuthFilter.extractTokenFromCookie;

/**
 * Authentication service — register, login, token refresh, current healer.
 * All token delivery via HttpOnly cookies (no token in response body).
 */
@Service
@RequiredArgsConstructor
@Transactional
public class AuthService {

    private final HealerRepository healerRepository;
    private final PasswordEncoder passwordEncoder;
    private final JwtService jwtService;
    private final CookieUtil cookieUtil;
    private final SecurityContextUtil securityContextUtil;
    private final RegistrationLinkRepository registrationLinkRepository;
    private final FeedbackLinkRepository feedbackLinkRepository;
    private final SessionRepository sessionRepository;
    private final GoogleTokenVerifier googleTokenVerifier;
    private final CreditServiceClient creditServiceClient;
    private final ReviewerAssignmentService reviewerAssignments;
    private final FeatureFlags flags;
    private final HealerCacheService healerCacheService;
    private final RevokedRefreshTokens revokedRefreshTokens;
    private static final String PATIENT = "PATIENT";

    /** A hash of a random password, compared against when there is no account hash; made on first use. */
    private volatile String dummyHash;

    private String dummyHash() {
        String hash = dummyHash;
        if (hash == null) {
            hash = passwordEncoder.encode(UUID.randomUUID().toString());
            dummyHash = hash;
        }
        return hash;
    }

    // ─── Login ──────────────────────────────────────────────────

    @Auditable(action = "LOGIN", auditPayload = false)
    public HealerResponse login(LoginRequest request, HttpServletResponse response) {
        Healer healer = healerRepository.findByEmail(request.email()).orElse(null);
        String hash = healer == null || healer.getPasswordHash() == null ? dummyHash() : healer.getPasswordHash();
        // The hash is always compared, so an unknown address takes as long as a wrong password, and the
        // account's state is told only to someone who knows its password.
        boolean matches = passwordEncoder.matches(request.password(), hash);
        if (healer == null || healer.getPasswordHash() == null || !matches) {
            throw new IllegalArgumentException("Invalid email or password");
        }

        if (!healer.isActive()) {
            throw new IllegalArgumentException("Account is deactivated");
        }

        setAuthCookies(response, healer);

        return toResponse(healer);
    }

    /**
     * Opens the patient's feedback session for a WhatsApp link and returns the healing date the
     * form shows: the date of the case's latest session, which the submitted feedback is
     * attached to and dated with.
     */
    @Auditable(action = "FEEDBACK_SESSION")
    public FeedbackSessionResponse initSessionForFeedback(String token, HttpServletResponse response) {
        FeedbackLink link = feedbackLinkRepository
                .findByTokenAndStatusAndExpiresAtAfter(token, LinkStatus.ACTIVE, Instant.now())
                .orElseThrow(() -> new TokenExpiredException("Feedback link is expired or already used"));
        // 42-15/CR-02: caseId is taken from the persisted FeedbackLink row, so a caller
        // cannot influence which case the resulting session is bound to.
        String selfRegToken = jwtService.generateFeedbackSessionToken(
                link.getHealerId().toString(), link.getCaseId());
        cookieUtil.setSelfRegSessionCookie(response, selfRegToken);
        List<HealingSession> sessions = sessionRepository.findByHealingCaseIdOrderBySessionNumberAsc(link.getCaseId());
        return new FeedbackSessionResponse(sessions.isEmpty() ? null : sessions.get(sessions.size() - 1).getSessionDate());
    }

    @Auditable(action = "SELF_REG_SESSION")
    public ApiResponse<String> initSessionForSelfReg(String uuid, String healerId, HttpServletResponse response) {
        if (uuid == null || uuid.isBlank()) {
            throw new IllegalArgumentException("Invalid UUID");
        }
        // The healer is the one who made the link, never the one the caller names.
        RegistrationLink link = registrationLinkRepository.findById(uuid)
                .orElseThrow(() -> new TokenExpiredException("Invalid or expired link"));
        UUID owner = linkOwner(link, healerId);
        Instant now = Instant.now();
        int activated = registrationLinkRepository.consume(uuid, now);
        if (activated == 0) {
            // Returning patient — link already IN_PROGRESS; allow re-auth if not expired
            registrationLinkRepository.findInProgress(uuid, now)
                    .orElseThrow(() -> new TokenExpiredException("Invalid or expired link"));
        }
        // Embed reg UUID in token so CaseService can identify and consume the link on case creation
        String selfRegToken = jwtService.generateSelfRegToken(owner.toString(), uuid);
        cookieUtil.setSelfRegSessionCookie(response, selfRegToken);
        return ApiResponse.of(PATIENT);
    }

    /**
     * The healer a registration link belongs to. A link made before the healer was recorded has none and falls
     * back to the id in its URL; those links expire within 48 hours of this release, after which the fallback
     * can go.
     */
    private UUID linkOwner(RegistrationLink link, String requested) {
        UUID asked = null;
        if (requested != null && !requested.isBlank()) {
            try {
                asked = UUID.fromString(requested);
            } catch (IllegalArgumentException e) {
                throw new TokenExpiredException("Invalid or expired link");
            }
        }
        UUID owner = link.getHealerId() != null ? link.getHealerId() : asked;
        if (owner == null || (asked != null && !asked.equals(owner))) {
            throw new TokenExpiredException("Invalid or expired link");
        }
        return owner;
    }

    public void clearPatientSession(HttpServletResponse response) {
        cookieUtil.clearPatientCaseCookie(response);
    }

    // ─── Refresh ────────────────────────────────────────────────

    public void refresh(HttpServletRequest request, HttpServletResponse response) {
        String token = extractTokenFromCookie(request, "refreshToken");

        if (token == null || !jwtService.isTokenValid(token)) {
            throw new IllegalArgumentException("Invalid or expired refresh token");
        }

        String tokenType = jwtService.extractTokenType(token);
        if (!"REFRESH".equals(tokenType)) {
            throw new IllegalArgumentException("Not a refresh token");
        }
        if (revokedRefreshTokens.isRevoked(jwtService.parseToken(token).getId())) {
            throw new IllegalArgumentException("Invalid or expired refresh token");
        }

        UUID healerId = jwtService.extractHealerId(token);
        Healer healer = findOrThrow(healerId);

        if (!healer.isActive()) {
            throw new IllegalArgumentException("Account is deactivated");
        }
        Instant changed = healer.getCredentialsChangedAt();
        if (changed != null && JwtService.issuedBeforeCredentialsChange(
                jwtService.parseToken(token), changed.getEpochSecond())) {
            throw new IllegalArgumentException("Invalid or expired refresh token");
        }

        setAuthCookies(response, healer);
    }

    // ─── Logout ─────────────────────────────────────────────────

    /**
     * Clears the sign-in cookies and revokes this browser's refresh token on the server, so a copy of it can't
     * mint new sessions after logout. Other devices of the same healer stay signed in.
     */
    public void logout(HttpServletRequest request, HttpServletResponse response) {
        String token = extractTokenFromCookie(request, "refreshToken");
        if (token != null && jwtService.isTokenValid(token)) {
            Claims claims = jwtService.parseToken(token);
            if ("REFRESH".equals(claims.get("type", String.class)) && claims.getExpiration() != null) {
                revokedRefreshTokens.revoke(claims.getId(), claims.getExpiration().toInstant());
            }
        }
        cookieUtil.clearAuthCookies(response);
    }

    // ─── Get current healer (/me) ───────────────────────────────

    @Auditable(action = "GET_PROFILE")
    @Transactional(readOnly = true)
    public HealerResponse getCurrentHealer() {
        UUID healerId = securityContextUtil.getCurrentHealerId();
        Healer healer = findOrThrow(healerId);
        return toResponse(healer).withReviewerLinked(reviewerLinked(healerId));
    }

    // ─── Update current healer profile ─────────────────────────

    @Auditable(action = "UPDATE_PROFILE")
    public HealerResponse updateProfile(HealerRequest request) {
        UUID healerId = securityContextUtil.getCurrentHealerId();
        Healer healer = findOrThrow(healerId);
        String fullName = request.fullName().trim();
        boolean emailChanged = !request.email().equalsIgnoreCase(healer.getEmail());
        // The sign-in address is changed only by someone who knows the password. Checked before the name
        // change is charged.
        if (emailChanged) {
            if (healer.getPasswordHash() == null) {
                throw new IllegalArgumentException(
                        "You sign in with Google. Set a password first, then you can change your email.");
            }
            if (request.currentPassword() == null || request.currentPassword().isBlank()) {
                throw new IllegalArgumentException("Enter your current password to change your email");
            }
            if (!passwordEncoder.matches(request.currentPassword(), healer.getPasswordHash())) {
                throw new IllegalArgumentException("Current password is incorrect");
            }
        }
        // Refused up front: failing on the unique email after a paid name change would waste the credits.
        if (emailChanged && healerRepository.existsByEmail(request.email())) {
            throw new IllegalArgumentException("A healer with this email already exists");
        }
        if (!fullName.equals(healer.getFullName().trim())) {
            // Charge before saving; the key makes a retry of the same change a no-op on the credit side.
            int n = healer.getNameChangeCount() + 1;
            int cost = Healer.nameChangeCost(n);
            if (cost > 0 && "INSUFFICIENT".equals(
                    creditServiceClient.deduct(healerId, "name-change:" + healerId + ":" + n, cost).result())) {
                throw new InsufficientCreditsException(
                        "You need " + cost + " credits to change your name. Buy credits to continue.");
            }
            healer.setNameChangeCount(n);
        }
        healer.setFullName(fullName);
        healer.setEmail(request.email());
        healer.setPhone(request.phone());
        Healer saved = healerRepository.save(healer);
        refreshCachedProfileAfterCommit(saved.getId(), saved.getEmail());
        return toResponse(saved);
    }

    /** After commit, so a rolled-back update leaves the caches alone and no reader re-caches old values. */
    private void refreshCachedProfileAfterCommit(UUID healerId, String email) {
        afterCommit(() -> healerCacheService.onProfileChanged(healerId, email));
    }

    private static void afterCommit(Runnable action) {
        if (!TransactionSynchronizationManager.isSynchronizationActive()) {
            action.run();
            return;
        }
        TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
            @Override
            public void afterCommit() {
                action.run();
            }
        });
    }

    // ─── Choose the web UI (classic / new view) ──────────────────

    @Auditable(action = "UPDATE_UI_VERSION")
    public HealerResponse updateUiVersion(UiVersionRequest request) {
        UUID healerId = securityContextUtil.getCurrentHealerId();
        Healer healer = findOrThrow(healerId);
        healer.setUiVersion(request.uiVersion());
        return toResponse(healerRepository.save(healer));
    }

    @Auditable(action = "UPDATE_REVIEW_PREFERENCES")
    public HealerResponse updateReviewPreferences(ReviewPreferencesRequest request) {
        UUID healerId = securityContextUtil.getCurrentHealerId();
        Healer healer = findOrThrow(healerId);
        healer.setAutoSubmitForReview(request.autoSubmitForReview());
        return toResponse(healerRepository.save(healer))
                .withReviewerLinked(reviewerLinked(healerId));
    }

    @Auditable(action = "UPDATE_RELEASE_EMAILS")
    public HealerResponse updateReleaseEmails(ReleaseEmailsRequest request) {
        UUID healerId = securityContextUtil.getCurrentHealerId();
        Healer healer = findOrThrow(healerId);
        healer.setReleaseEmails(request.enabled());
        return toResponse(healerRepository.save(healer))
                .withReviewerLinked(reviewerLinked(healerId));
    }

    // ─── Change current healer password ─────────────────────────

    /**
     * Changes the password and ends the account's other sessions; the session that made the change gets new
     * cookies and stays signed in.
     */
    @Auditable(action = "CHANGE_PASSWORD", auditPayload = false)
    public void changePassword(ChangePasswordRequest request, HttpServletResponse response) {
        UUID healerId = securityContextUtil.getCurrentHealerId();
        Healer healer = findOrThrow(healerId);

        boolean hasPassword = healer.getPasswordHash() != null;

        if (hasPassword) {
            if (request.currentPassword() == null || request.currentPassword().isBlank()) {
                throw new IllegalArgumentException("Current password is required");
            }
            if (!passwordEncoder.matches(request.currentPassword(), healer.getPasswordHash())) {
                throw new IllegalArgumentException("Current password is incorrect");
            }
        }

        if (request.newPassword().length() < 8) {
            throw new IllegalArgumentException("Password must be at least 8 characters");
        }
        if (!request.newPassword().equals(request.confirmPassword())) {
            throw new IllegalArgumentException("Passwords do not match");
        }
        if (hasPassword && request.newPassword().equals(request.currentPassword())) {
            throw new IllegalArgumentException("New password must differ from current password");
        }

        healer.setPasswordHash(passwordEncoder.encode(request.newPassword()));
        healer.setCredentialsChangedAt(Instant.now());
        healerRepository.save(healer);
        afterCommit(() -> healerCacheService.onCredentialsChanged(healerId));
        setAuthCookies(response, healer);
    }

    // ─── Link / unlink Google account ───────────────────────────

    @Auditable(action = "LINK_GOOGLE", auditPayload = false)
    public void linkGoogleAccount(LinkGoogleRequest request) {
        UUID healerId = securityContextUtil.getCurrentHealerId();
        Healer healer = findOrThrow(healerId);

        GoogleTokenVerifier.VerifiedGoogleUser verified = googleTokenVerifier.verify(request.idToken());

        if (!verified.email().equalsIgnoreCase(healer.getEmail())) {
            throw new IllegalArgumentException("That Google account's email doesn't match your profile email.");
        }

        if (healerRepository.existsByProviderUserId(verified.sub())) {
            throw new IllegalArgumentException("This Google account is already linked to another HealingARK account.");
        }

        healer.setProviderUserId(verified.sub());
        try {
            healerRepository.save(healer);
        } catch (DataIntegrityViolationException ex) {
            // Race: two concurrent link requests both passed the pre-check; the DB UNIQUE
            // constraint (uk_healer_provider_user_id) is the suspenders here.
            throw new IllegalArgumentException("This Google account is already linked to another HealingARK account.");
        }
    }

    @Auditable(action = "UNLINK_GOOGLE", auditPayload = false)
    public void unlinkGoogleAccount() {
        UUID healerId = securityContextUtil.getCurrentHealerId();
        Healer healer = findOrThrow(healerId);

        if (healer.getPasswordHash() == null) {
            throw new IllegalArgumentException("Set a password first");
        }

        healer.setProviderUserId(null);
        healerRepository.save(healer);
    }

    // ─── Get healer by ID ───────────────────────────────────────

    @Transactional(readOnly = true)
    public HealerResponse getHealerById(UUID id) {
        Healer healer = findOrThrow(id);
        return toResponse(healer);
    }

    // ─── Internal helpers ───────────────────────────────────────

    private void setAuthCookies(HttpServletResponse response, Healer healer) {
        String accessToken = jwtService.generateAccessToken(healer.getId(), healer.getRole().name());
        String refreshToken = jwtService.generateRefreshToken(healer.getId(), healer.getRole().name());
        cookieUtil.setAuthCookies(response, accessToken, refreshToken);
    }

    private Healer findOrThrow(UUID id) {
        return healerRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Healer", id));
    }

    /** False without a lookup while case review is off, so the profile stays what it was before review existed. */
    private boolean reviewerLinked(UUID healerId) {
        return flags.caseReviewEnabled() && reviewerAssignments.reviewerFor(healerId).isPresent();
    }

    private HealerResponse toResponse(Healer h) {
        return HealerResponse.from(h);
    }
}
