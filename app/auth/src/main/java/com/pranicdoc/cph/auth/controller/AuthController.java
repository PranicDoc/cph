package com.pranicdoc.cph.auth.controller;

import com.pranicdoc.cph.common.feature.RequiresCaseReview;
import com.pranicdoc.cph.auth.dto.AcceptInviteRequest;
import com.pranicdoc.cph.auth.dto.ChangePasswordRequest;
import com.pranicdoc.cph.auth.dto.EraseAccountRequest;
import com.pranicdoc.cph.auth.dto.EraseAccountResponse;
import com.pranicdoc.cph.auth.service.HealerEraseService;
import com.pranicdoc.cph.auth.dto.FeedbackSessionResponse;
import com.pranicdoc.cph.auth.dto.ForgotPasswordRequest;
import com.pranicdoc.cph.auth.dto.HealerRequest;
import com.pranicdoc.cph.auth.dto.ResetPasswordRequest;
import com.pranicdoc.cph.auth.service.impl.PasswordResetService;
import com.pranicdoc.cph.auth.dto.HealerResponse;
import com.pranicdoc.cph.auth.dto.InitFeedbackSessionRequest;
import com.pranicdoc.cph.auth.dto.InitSessionRequest;
import com.pranicdoc.cph.auth.dto.LinkGoogleRequest;
import com.pranicdoc.cph.auth.dto.LoginRequest;
import com.pranicdoc.cph.auth.dto.MeResponse;
import com.pranicdoc.cph.auth.dto.SignupRequest;
import com.pranicdoc.cph.auth.dto.ReleaseEmailsRequest;
import com.pranicdoc.cph.auth.dto.ReviewPreferencesRequest;
import com.pranicdoc.cph.auth.dto.UiVersionRequest;
import com.pranicdoc.cph.auth.service.impl.AuthService;
import com.pranicdoc.cph.auth.service.impl.InviteService;
import com.pranicdoc.cph.common.dto.ApiResponse;
import com.pranicdoc.cph.rbac.dto.MyPermissionsResponse;
import com.pranicdoc.cph.rbac.service.MyPermissionsService;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/auth")
@RequiredArgsConstructor
public class AuthController {

    private final AuthService authService;
    private final HealerEraseService healerEraseService;
    private final InviteService inviteService;
    private final PasswordResetService passwordResetService;
    private final MyPermissionsService myPermissionsService;

    /**
     * Activate an invited healer's account: sets full name + password, marks the
     * invite ACCEPTED, and logs the healer in via HttpOnly auth cookies (D-08).
     * Public, token-authenticated — not JWT/session-authenticated.
     * POST /api/v1/auth/accept-invite?token=...
     */
    @PostMapping("/accept-invite")
    public ResponseEntity<HealerResponse> acceptInvite(
            @RequestParam("token") String token,
            @Valid @RequestBody AcceptInviteRequest request,
            HttpServletResponse response) {
        return ResponseEntity.status(HttpStatus.CREATED).body(inviteService.acceptInvite(token, request, response));
    }

    /**
     * Request self-signup verification (SELFREG-01, D-01). Public, unauthenticated.
     * Deliberately returns a fixed generic body regardless of outcome (D-08) — whether
     * the email has an active account, a pending admin invite, a pending self-signup
     * token, or is brand new, the response is identical (no enumeration leak). No healer
     * or clinic is created here; that happens when the emailed token is accepted on the
     * existing /accept-invite endpoint.
     * POST /api/v1/auth/signup
     */
    @PostMapping("/signup")
    public ResponseEntity<ApiResponse<String>> signup(@Valid @RequestBody SignupRequest request) {
        return ResponseEntity.ok(inviteService.requestSelfSignup(request.email()));
    }

    /**
     * Forgot password: emails a one-time reset link. Public; the response is the same whether or not
     * the address has an account (no enumeration).
     * POST /api/v1/auth/forgot-password
     */
    @PostMapping("/forgot-password")
    public ResponseEntity<ApiResponse<String>> forgotPassword(@Valid @RequestBody ForgotPasswordRequest request) {
        return ResponseEntity.ok(passwordResetService.requestReset(request.email()));
    }

    /**
     * Sets a new password with the token from the forgot-password email. Public, token-authenticated;
     * does not sign the caller in.
     * POST /api/v1/auth/reset-password
     */
    @PostMapping("/reset-password")
    public ResponseEntity<ApiResponse<String>> resetPassword(@Valid @RequestBody ResetPasswordRequest request) {
        return ResponseEntity.ok(passwordResetService.resetPassword(request));
    }

    /**
     * Login with email + password. Sets HttpOnly auth cookies.
     * POST /api/v1/auth/login
     */
    @PostMapping("/login")
    public ResponseEntity<HealerResponse> login(
            @Valid @RequestBody LoginRequest request,
            HttpServletResponse response) {
        return ResponseEntity.ok(authService.login(request, response));
    }

    /**
     * Refresh tokens. Reads refreshToken from cookie, sets new cookies.
     * POST /api/v1/auth/refresh
     */
    @PostMapping("/refresh")
    public ResponseEntity<ApiResponse<String>> refresh(
            HttpServletRequest request,
            HttpServletResponse response) {
        authService.refresh(request, response);
        return ResponseEntity.ok(new ApiResponse<>(true, "Token refreshed", null));
    }

    /**
     * Logout — clears auth cookies.
     * POST /api/v1/auth/logout
     */
    @PostMapping("/logout")
    public ResponseEntity<ApiResponse<String>> logout(HttpServletRequest request, HttpServletResponse response) {
        authService.logout(request, response);
        return ResponseEntity.ok(new ApiResponse<>(true, "Logged out", null));
    }

    /**
     * Who is signed in, and whether they may open the admin app ({@code adminAccess}: SUPADM only).
     * GET /api/v1/auth/me
     */
    @GetMapping("/me")
    public ResponseEntity<MeResponse> getCurrentUser(Authentication authentication) {
        if (authentication == null || !authentication.isAuthenticated()) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).build();
        }
        String role = authentication.getAuthorities().stream()
                .map(GrantedAuthority::getAuthority)
                .findFirst()
                .map(a -> a.startsWith("ROLE_") ? a.substring(5) : a)
                .orElse(null);
        return ResponseEntity.ok(MeResponse.of(authentication.getName(), role));
    }

    /**
     * What the signed-in user may do (SUPADM flag, or their grants), so the UI can show
     * only the admin screens they can use. Every request is still checked on the server.
     * GET /api/v1/auth/me/permissions
     */
    @GetMapping("/me/permissions")
    public ResponseEntity<MyPermissionsResponse> getMyPermissions() {
        return ResponseEntity.ok(myPermissionsService.current());
    }

    @GetMapping("/profile")
    public ResponseEntity<HealerResponse> getCurrentHealer() {
        return ResponseEntity.ok(authService.getCurrentHealer());
    }

    @PutMapping("/profile")
    public ResponseEntity<HealerResponse> updateProfile(@Valid @RequestBody HealerRequest request) {
        return ResponseEntity.ok(authService.updateProfile(request));
    }

    /**
     * Choose between the classic UI and the new view. Stored on the account so the
     * choice follows the user to any device.
     * PUT /api/v1/auth/ui-version
     */
    @PutMapping("/ui-version")
    public ResponseEntity<HealerResponse> updateUiVersion(@Valid @RequestBody UiVersionRequest request) {
        return ResponseEntity.ok(authService.updateUiVersion(request));
    }

    /** Case-review preferences of the signed-in healer (opt-in auto-submit). PUT /api/v1/auth/me/review-preferences */
    @PutMapping("/me/review-preferences")
    @RequiresCaseReview
    public ResponseEntity<HealerResponse> updateReviewPreferences(
            @Valid @RequestBody ReviewPreferencesRequest request) {
        return ResponseEntity.ok(authService.updateReviewPreferences(request));
    }

    /** Whether the signed-in healer gets the release emails. PUT /api/v1/auth/me/release-emails */
    @PutMapping("/me/release-emails")
    public ResponseEntity<HealerResponse> updateReleaseEmails(@Valid @RequestBody ReleaseEmailsRequest request) {
        return ResponseEntity.ok(authService.updateReleaseEmails(request));
    }

    /** Permanently erases the signed-in healer's own account and data (type-to-confirm: their e-mail). */
    @PostMapping("/erase-account")
    public ResponseEntity<EraseAccountResponse> eraseAccount(@Valid @RequestBody EraseAccountRequest request) {
        return ResponseEntity.ok(healerEraseService.eraseOwn(request.confirmation()));
    }

    @PostMapping("/change-password")
    public ResponseEntity<ApiResponse<String>> changePassword(
            @Valid @RequestBody ChangePasswordRequest request,
            HttpServletResponse response) {
        authService.changePassword(request, response);
        return ResponseEntity.ok(new ApiResponse<>(true, "Password changed", null));
    }

    /**
     * Link the authenticated healer's account to a verified Google identity.
     * POST /api/v1/auth/link-google
     */
    @PostMapping("/link-google")
    public ResponseEntity<ApiResponse<String>> linkGoogle(@Valid @RequestBody LinkGoogleRequest request) {
        authService.linkGoogleAccount(request);
        return ResponseEntity.ok(new ApiResponse<>(true, "Google account linked", null));
    }

    /**
     * Unlink the authenticated healer's Google identity.
     * POST /api/v1/auth/unlink-google
     */
    @PostMapping("/unlink-google")
    public ResponseEntity<ApiResponse<String>> unlinkGoogle() {
        authService.unlinkGoogleAccount();
        return ResponseEntity.ok(new ApiResponse<>(true, "Google account unlinked", null));
    }

    @PostMapping("/init-session")
    public ResponseEntity<ApiResponse<?>> initSession(@RequestBody InitSessionRequest request,
                                         HttpServletResponse response) {
        return ResponseEntity.ok(
                authService.initSessionForSelfReg(request.uuid(), request.healerId(), response));
    }

    @PostMapping("/init-feedback-session")
    public ResponseEntity<FeedbackSessionResponse> initFeedbackSession(
            @Valid @RequestBody InitFeedbackSessionRequest request,
            HttpServletResponse response) {
        return ResponseEntity.ok(authService.initSessionForFeedback(request.token(), response));
    }

    @PostMapping("/clear-patient-session")
    public ResponseEntity<Void> clearPatientSession(HttpServletResponse response) {
        authService.clearPatientSession(response);
        return ResponseEntity.ok().build();
    }
}
