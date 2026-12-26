package com.pranicdoc.cph.auth.service;

import com.pranicdoc.cph.auth.dto.ChangePasswordRequest;
import com.pranicdoc.cph.auth.dto.HealerRequest;
import com.pranicdoc.cph.auth.dto.LoginRequest;
import com.pranicdoc.cph.auth.dto.HealerResponse;
import com.pranicdoc.cph.auth.dto.ReleaseEmailsRequest;
import com.pranicdoc.cph.auth.dto.ReviewPreferencesRequest;
import com.pranicdoc.cph.auth.dto.UiVersionRequest;
import com.pranicdoc.cph.auth.model.Healer;
import com.pranicdoc.cph.common.feature.FeatureFlags;
import com.pranicdoc.cph.auth.repository.HealerRepository;
import com.pranicdoc.cph.auth.service.impl.AuthService;
import com.pranicdoc.cph.common.enums.LinkStatus;
import com.pranicdoc.cph.common.enums.Role;
import com.pranicdoc.cph.common.enums.UiVersion;
import com.pranicdoc.cph.common.exception.InsufficientCreditsException;
import com.pranicdoc.cph.common.security.CookieUtil;
import com.pranicdoc.cph.common.security.JwtService;
import com.pranicdoc.cph.common.security.SecurityContextUtil;
import com.pranicdoc.cph.healing.model.HealingSession;
import com.pranicdoc.cph.healing.repository.SessionRepository;
import com.pranicdoc.cph.notification.entity.FeedbackLink;
import com.pranicdoc.cph.notification.repository.FeedbackLinkRepository;
import com.pranicdoc.cph.payments.CreditServiceClient;
import com.pranicdoc.cph.payments.dto.DeductResponse;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import com.pranicdoc.cph.review.service.ReviewerAssignmentService;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class AuthServiceTest {

    @Mock
    private HealerRepository healerRepository;

    @Mock
    private PasswordEncoder passwordEncoder;

    @Mock
    private SecurityContextUtil securityContextUtil;

    @Mock
    private JwtService jwtService;

    @Mock
    private CookieUtil cookieUtil;

    @Mock
    private FeedbackLinkRepository feedbackLinkRepository;

    @Mock
    private SessionRepository sessionRepository;

    @Mock
    private CreditServiceClient creditServiceClient;

    @Mock
    private ReviewerAssignmentService reviewerAssignments;

    @Mock
    private FeatureFlags flags;

    @Mock
    private HealerCacheService healerCacheService;

    @InjectMocks
    private AuthService authService;

    @Test
    void changePassword_wrongCurrentPassword_throwsIAE() {
        UUID healerId = UUID.randomUUID();
        Healer healer = Healer.builder().passwordHash("hashedOld").build();
        healer.setId(healerId);

        when(securityContextUtil.getCurrentHealerId()).thenReturn(healerId);
        when(healerRepository.findById(healerId)).thenReturn(Optional.of(healer));
        when(passwordEncoder.matches("wrongPwd", "hashedOld")).thenReturn(false);

        ChangePasswordRequest request = new ChangePasswordRequest("wrongPwd", "newPass123", "newPass123");

        IllegalArgumentException ex = assertThrows(IllegalArgumentException.class,
                () -> authService.changePassword(request, new MockHttpServletResponse()));
        assertEquals("Current password is incorrect", ex.getMessage());
    }

    @Test
    void changePassword_googleOnly_skipsCurrentPasswordCheck() {
        UUID healerId = UUID.randomUUID();
        Healer healer = Healer.builder().passwordHash(null).role(Role.HEALER).build();
        healer.setId(healerId);

        when(securityContextUtil.getCurrentHealerId()).thenReturn(healerId);
        when(healerRepository.findById(healerId)).thenReturn(Optional.of(healer));
        when(passwordEncoder.encode("newPass123")).thenReturn("hashedNew");

        ChangePasswordRequest request = new ChangePasswordRequest(null, "newPass123", "newPass123");

        assertDoesNotThrow(() -> authService.changePassword(request, new MockHttpServletResponse()));

        verify(passwordEncoder, never()).matches(any(), any());
        verify(healerRepository, times(1)).save(any(Healer.class));
    }

    @Test
    void changePassword_confirmMismatch_throwsIAE() {
        UUID healerId = UUID.randomUUID();
        Healer healer = Healer.builder().passwordHash("hashedOld").build();
        healer.setId(healerId);

        when(securityContextUtil.getCurrentHealerId()).thenReturn(healerId);
        when(healerRepository.findById(healerId)).thenReturn(Optional.of(healer));
        when(passwordEncoder.matches("oldPass1", "hashedOld")).thenReturn(true);

        ChangePasswordRequest request = new ChangePasswordRequest("oldPass1", "newPass123", "different");

        IllegalArgumentException ex = assertThrows(IllegalArgumentException.class,
                () -> authService.changePassword(request, new MockHttpServletResponse()));
        assertEquals("Passwords do not match", ex.getMessage());
    }

    @Test
    void changePassword_tooShort_throwsIAE() {
        UUID healerId = UUID.randomUUID();
        Healer healer = Healer.builder().passwordHash("hashedOld").build();
        healer.setId(healerId);

        when(securityContextUtil.getCurrentHealerId()).thenReturn(healerId);
        when(healerRepository.findById(healerId)).thenReturn(Optional.of(healer));
        when(passwordEncoder.matches("oldPass1", "hashedOld")).thenReturn(true);

        ChangePasswordRequest request = new ChangePasswordRequest("oldPass1", "short", "short");

        IllegalArgumentException ex = assertThrows(IllegalArgumentException.class,
                () -> authService.changePassword(request, new MockHttpServletResponse()));
        assertEquals("Password must be at least 8 characters", ex.getMessage());
    }

    @Test
    void changePassword_happyPath_savesHealer() {
        UUID healerId = UUID.randomUUID();
        Healer healer = Healer.builder().passwordHash("hashedOld").role(Role.HEALER).build();
        healer.setId(healerId);

        when(securityContextUtil.getCurrentHealerId()).thenReturn(healerId);
        when(healerRepository.findById(healerId)).thenReturn(Optional.of(healer));
        when(passwordEncoder.matches("oldPass1", "hashedOld")).thenReturn(true);
        when(passwordEncoder.encode("newPass123")).thenReturn("hashedNew");

        ChangePasswordRequest request = new ChangePasswordRequest("oldPass1", "newPass123", "newPass123");

        assertDoesNotThrow(() -> authService.changePassword(request, new MockHttpServletResponse()));

        verify(healerRepository, times(1)).save(any(Healer.class));
    }

    // The change ends the account's other sessions; the session that made it gets new cookies.
    @Test
    void changePassword_recordsTheChangeAndRenewsThisSessionsCookies() {
        UUID healerId = UUID.randomUUID();
        Healer healer = Healer.builder().passwordHash("hashedOld").role(Role.HEALER).build();
        healer.setId(healerId);
        when(securityContextUtil.getCurrentHealerId()).thenReturn(healerId);
        when(healerRepository.findById(healerId)).thenReturn(Optional.of(healer));
        when(passwordEncoder.matches("oldPass1", "hashedOld")).thenReturn(true);
        when(passwordEncoder.encode("newPass123")).thenReturn("hashedNew");
        when(jwtService.generateAccessToken(healerId, "HEALER")).thenReturn("access");
        when(jwtService.generateRefreshToken(healerId, "HEALER")).thenReturn("refresh");
        MockHttpServletResponse response = new MockHttpServletResponse();
        Instant before = Instant.now();

        TransactionSynchronizationManager.initSynchronization();
        try {
            authService.changePassword(new ChangePasswordRequest("oldPass1", "newPass123", "newPass123"), response);

            assertFalse(healer.getCredentialsChangedAt().isBefore(before));
            verify(cookieUtil).setAuthCookies(response, "access", "refresh");
            verifyNoInteractions(healerCacheService);
            TransactionSynchronizationManager.getSynchronizations().forEach(TransactionSynchronization::afterCommit);
            verify(healerCacheService).onCredentialsChanged(healerId);
        } finally {
            TransactionSynchronizationManager.clearSynchronization();
        }
    }

    @Test
    void changePassword_wrongCurrentPasswordChangesNothing() {
        UUID healerId = UUID.randomUUID();
        Healer healer = Healer.builder().passwordHash("hashedOld").role(Role.HEALER).build();
        healer.setId(healerId);
        when(securityContextUtil.getCurrentHealerId()).thenReturn(healerId);
        when(healerRepository.findById(healerId)).thenReturn(Optional.of(healer));

        assertThrows(IllegalArgumentException.class, () -> authService.changePassword(
                new ChangePasswordRequest("wrong", "newPass123", "newPass123"), new MockHttpServletResponse()));

        assertEquals(null, healer.getCredentialsChangedAt());
        verifyNoInteractions(cookieUtil, healerCacheService);
    }

    // ─── login: nothing about the account is told before its password is checked ───

    @Test
    void login_unknownEmailStillComparesAHash() {
        when(healerRepository.findByEmail("nobody@example.com")).thenReturn(Optional.empty());
        when(passwordEncoder.encode(anyString())).thenReturn("dummy-hash");

        IllegalArgumentException ex = assertThrows(IllegalArgumentException.class, () -> authService.login(
                new LoginRequest("nobody@example.com", "whatever1"), new MockHttpServletResponse()));

        assertEquals("Invalid email or password", ex.getMessage());
        verify(passwordEncoder).matches("whatever1", "dummy-hash");
    }

    @Test
    void login_googleOnlyAccountComparesAHashAndGivesTheSameAnswer() {
        Healer healer = Healer.builder().email("g@example.com").passwordHash(null).role(Role.HEALER).build();
        when(healerRepository.findByEmail("g@example.com")).thenReturn(Optional.of(healer));
        when(passwordEncoder.encode(anyString())).thenReturn("dummy-hash");

        IllegalArgumentException ex = assertThrows(IllegalArgumentException.class, () -> authService.login(
                new LoginRequest("g@example.com", "whatever1"), new MockHttpServletResponse()));

        assertEquals("Invalid email or password", ex.getMessage());
        verify(passwordEncoder).matches("whatever1", "dummy-hash");
    }

    @Test
    void login_deactivatedAccountWithAWrongPasswordGetsTheGenericAnswer() {
        Healer healer = Healer.builder().email("d@example.com").passwordHash("hashed").active(false)
                .role(Role.HEALER).build();
        when(healerRepository.findByEmail("d@example.com")).thenReturn(Optional.of(healer));
        when(passwordEncoder.matches("wrong", "hashed")).thenReturn(false);

        IllegalArgumentException ex = assertThrows(IllegalArgumentException.class, () -> authService.login(
                new LoginRequest("d@example.com", "wrong"), new MockHttpServletResponse()));

        assertEquals("Invalid email or password", ex.getMessage());
    }

    @Test
    void login_deactivatedAccountIsToldOnlyAfterTheRightPassword() {
        Healer healer = Healer.builder().email("d@example.com").passwordHash("hashed").active(false)
                .role(Role.HEALER).build();
        when(healerRepository.findByEmail("d@example.com")).thenReturn(Optional.of(healer));
        when(passwordEncoder.matches("right", "hashed")).thenReturn(true);

        IllegalArgumentException ex = assertThrows(IllegalArgumentException.class, () -> authService.login(
                new LoginRequest("d@example.com", "right"), new MockHttpServletResponse()));

        assertEquals("Account is deactivated", ex.getMessage());
        verifyNoInteractions(cookieUtil);
    }

    @Test
    void login_rightPasswordSignsIn() {
        UUID healerId = UUID.randomUUID();
        Healer healer = Healer.builder().email("a@example.com").fullName("A").passwordHash("hashed")
                .role(Role.HEALER).build();
        healer.setId(healerId);
        when(healerRepository.findByEmail("a@example.com")).thenReturn(Optional.of(healer));
        when(passwordEncoder.matches("right", "hashed")).thenReturn(true);
        when(jwtService.generateAccessToken(healerId, "HEALER")).thenReturn("access");
        when(jwtService.generateRefreshToken(healerId, "HEALER")).thenReturn("refresh");
        MockHttpServletResponse response = new MockHttpServletResponse();

        authService.login(new LoginRequest("a@example.com", "right"), response);

        verify(cookieUtil).setAuthCookies(response, "access", "refresh");
        verify(passwordEncoder, never()).encode(anyString());
    }

    @Test
    void changePassword_newEqualsCurrent_throwsIAE() {
        UUID healerId = UUID.randomUUID();
        Healer healer = Healer.builder().passwordHash("hashedOld").build();
        healer.setId(healerId);

        when(securityContextUtil.getCurrentHealerId()).thenReturn(healerId);
        when(healerRepository.findById(healerId)).thenReturn(Optional.of(healer));
        when(passwordEncoder.matches("samePass1", "hashedOld")).thenReturn(true);

        ChangePasswordRequest request = new ChangePasswordRequest("samePass1", "samePass1", "samePass1");

        IllegalArgumentException ex = assertThrows(IllegalArgumentException.class,
                () -> authService.changePassword(request, new MockHttpServletResponse()));
        assertEquals("New password must differ from current password", ex.getMessage());
    }

    @Test
    void initSessionForFeedback_mintsATokenBoundToTheLinksCase() {
        UUID caseId = UUID.randomUUID();
        UUID healerId = UUID.randomUUID();
        FeedbackLink link = FeedbackLink.builder()
                .token("tok")
                .caseId(caseId)
                .healerId(healerId)
                .status(LinkStatus.ACTIVE)
                .expiresAt(Instant.now().plusSeconds(3600))
                .build();

        when(feedbackLinkRepository.findByTokenAndStatusAndExpiresAtAfter(
                eq("tok"), eq(LinkStatus.ACTIVE), any(Instant.class)))
                .thenReturn(Optional.of(link));
        String sentinel = "sentinel-token";
        when(jwtService.generateFeedbackSessionToken(anyString(), any())).thenReturn(sentinel);

        authService.initSessionForFeedback("tok", new MockHttpServletResponse());

        verify(jwtService).generateFeedbackSessionToken(healerId.toString(), caseId);
        verify(cookieUtil).setSelfRegSessionCookie(any(), eq(sentinel));
        verify(jwtService, never()).generateSelfRegToken(anyString());
    }

    @Test
    void initSessionForFeedback_returnsTheLatestSessionDateAsTheHealingDate() {
        UUID caseId = UUID.randomUUID();
        FeedbackLink link = FeedbackLink.builder()
                .token("tok")
                .caseId(caseId)
                .healerId(UUID.randomUUID())
                .status(LinkStatus.ACTIVE)
                .expiresAt(Instant.now().plusSeconds(3600))
                .build();
        when(feedbackLinkRepository.findByTokenAndStatusAndExpiresAtAfter(
                eq("tok"), eq(LinkStatus.ACTIVE), any(Instant.class)))
                .thenReturn(Optional.of(link));
        when(sessionRepository.findByHealingCaseIdOrderBySessionNumberAsc(caseId)).thenReturn(List.of(
                HealingSession.builder().sessionNumber(1).sessionDate(LocalDate.of(2026, 10, 1)).build(),
                HealingSession.builder().sessionNumber(2).sessionDate(LocalDate.of(2026, 10, 8)).build()));

        assertEquals(LocalDate.of(2026, 10, 8),
                authService.initSessionForFeedback("tok", new MockHttpServletResponse()).healingDate());
    }

    @Test
    void newHealer_defaultsToTheClassicView() {
        assertEquals(UiVersion.CLASSIC, Healer.builder().build().getUiVersion());
    }

    @Test
    void updateUiVersion_savesTheChoiceOnTheCurrentHealerAndReturnsIt() {
        UUID healerId = UUID.randomUUID();
        Healer healer = Healer.builder().fullName("Asha Rao").email("asha@example.com").role(Role.HEALER).build();
        healer.setId(healerId);

        when(securityContextUtil.getCurrentHealerId()).thenReturn(healerId);
        when(healerRepository.findById(healerId)).thenReturn(Optional.of(healer));
        when(healerRepository.save(healer)).thenReturn(healer);

        HealerResponse response = authService.updateUiVersion(new UiVersionRequest(UiVersion.NEW));

        assertEquals(UiVersion.NEW, healer.getUiVersion());
        assertEquals(UiVersion.NEW, response.uiVersion());
        verify(healerRepository).save(healer);
    }

    @Test
    void reviewPreferences_defaultFalse_andUpdates() {
        UUID healerId = UUID.randomUUID();
        Healer healer = Healer.builder().fullName("Asha Rao").email("asha@example.com").role(Role.HEALER).build();
        healer.setId(healerId);
        assertFalse(healer.isAutoSubmitForReview());

        when(securityContextUtil.getCurrentHealerId()).thenReturn(healerId);
        when(healerRepository.findById(healerId)).thenReturn(Optional.of(healer));
        when(healerRepository.save(healer)).thenReturn(healer);

        HealerResponse response = authService.updateReviewPreferences(new ReviewPreferencesRequest(true));

        assertTrue(healer.isAutoSubmitForReview());
        assertTrue(response.autoSubmitForReview());
        verify(healerRepository).save(healer);
    }

    @Test
    void releaseEmails_onByDefault_andCanBeTurnedOff() {
        UUID healerId = UUID.randomUUID();
        Healer healer = Healer.builder().fullName("Asha Rao").email("asha@example.com").role(Role.HEALER).build();
        healer.setId(healerId);
        assertTrue(healer.isReleaseEmails());

        when(securityContextUtil.getCurrentHealerId()).thenReturn(healerId);
        when(healerRepository.findById(healerId)).thenReturn(Optional.of(healer));
        when(healerRepository.save(healer)).thenReturn(healer);

        HealerResponse response = authService.updateReleaseEmails(new ReleaseEmailsRequest(false));

        assertFalse(healer.isReleaseEmails());
        assertFalse(response.releaseEmails());
    }

    @Test
    void getCurrentHealer_reportsWhetherAnInstructorIsLinked() {
        UUID healerId = UUID.randomUUID();
        Healer healer = Healer.builder().fullName("Asha Rao").email("asha@example.com").role(Role.HEALER).build();
        healer.setId(healerId);
        when(securityContextUtil.getCurrentHealerId()).thenReturn(healerId);
        when(healerRepository.findById(healerId)).thenReturn(Optional.of(healer));

        when(flags.caseReviewEnabled()).thenReturn(true);
        when(reviewerAssignments.reviewerFor(healerId)).thenReturn(Optional.of(UUID.randomUUID()));
        assertTrue(authService.getCurrentHealer().reviewerLinked());

        when(reviewerAssignments.reviewerFor(healerId)).thenReturn(Optional.empty());
        assertFalse(authService.getCurrentHealer().reviewerLinked());
    }

    @Test
    void profileSkipsTheReviewerLookupWhenOff() {
        UUID healerId = UUID.randomUUID();
        Healer healer = Healer.builder().fullName("Asha Rao").email("asha@example.com").role(Role.HEALER).build();
        healer.setId(healerId);
        when(securityContextUtil.getCurrentHealerId()).thenReturn(healerId);
        when(healerRepository.findById(healerId)).thenReturn(Optional.of(healer));
        when(flags.caseReviewEnabled()).thenReturn(false);

        assertFalse(authService.getCurrentHealer().reviewerLinked());

        verify(reviewerAssignments, never()).reviewerFor(any());
    }

    // ─── Name change credits ─────────────────────────────────────

    private static final String PASSWORD = "secret-1";

    private void knowsPassword() {
        when(passwordEncoder.matches(PASSWORD, "hashed")).thenReturn(true);
    }

    private Healer currentHealer(String name, int nameChangeCount) {
        Healer healer = Healer.builder().fullName(name).email("asha@example.com").role(Role.HEALER)
                .passwordHash("hashed").nameChangeCount(nameChangeCount).build();
        healer.setId(UUID.randomUUID());
        when(securityContextUtil.getCurrentHealerId()).thenReturn(healer.getId());
        when(healerRepository.findById(healer.getId())).thenReturn(Optional.of(healer));
        return healer;
    }

    @Test
    void nameChangeCost_isFreeFirstThenDoublesFrom25AndNeverOverflows() {
        assertEquals(0, Healer.nameChangeCost(1));
        assertEquals(25, Healer.nameChangeCost(2));
        assertEquals(50, Healer.nameChangeCost(3));
        assertEquals(200, Healer.nameChangeCost(5));
        assertEquals(1_677_721_600, Healer.nameChangeCost(28));
        assertEquals(Integer.MAX_VALUE, Healer.nameChangeCost(29));
        assertEquals(Integer.MAX_VALUE, Healer.nameChangeCost(Integer.MAX_VALUE));
    }

    @Test
    void updateProfile_firstNameChangeIsFreeAndNeverCallsTheCreditService() {
        Healer healer = currentHealer("Asha Rao", 0);
        when(healerRepository.save(healer)).thenReturn(healer);

        HealerResponse response = authService.updateProfile(new HealerRequest("Asha R. Rao", "asha@example.com", null, null));

        assertEquals("Asha R. Rao", healer.getFullName());
        assertEquals(1, healer.getNameChangeCount());
        assertEquals(25, response.nextNameChangeCost());
        verifyNoInteractions(creditServiceClient);
    }

    @ParameterizedTest
    @CsvSource({"1, 2, 25, 50", "2, 3, 50, 100", "3, 4, 100, 200"})
    void updateProfile_laterNameChangesDeductTheLadderPriceBeforeSaving(int done, int n, int cost, int next) {
        Healer healer = currentHealer("Asha Rao", done);
        String key = "name-change:" + healer.getId() + ":" + n;
        when(creditServiceClient.deduct(healer.getId(), key, cost)).thenReturn(new DeductResponse("APPROVED", 10));
        when(healerRepository.save(healer)).thenReturn(healer);

        HealerResponse response = authService.updateProfile(new HealerRequest("Asha Devi", "asha@example.com", null, null));

        verify(creditServiceClient).deduct(healer.getId(), key, cost);
        assertEquals("Asha Devi", healer.getFullName());
        assertEquals(n, healer.getNameChangeCount());
        assertEquals(next, response.nextNameChangeCost());
    }

    @Test
    void updateProfile_anEmailTakenByAnotherAccountIsRefusedBeforeAnyCharge() {
        Healer healer = currentHealer("Asha Rao", 1);
        knowsPassword();
        when(healerRepository.existsByEmail("taken@example.com")).thenReturn(true);

        IllegalArgumentException ex = assertThrows(IllegalArgumentException.class,
                () -> authService.updateProfile(new HealerRequest("Asha Devi", "taken@example.com", null, PASSWORD)));

        assertEquals("A healer with this email already exists", ex.getMessage());
        assertEquals("Asha Rao", healer.getFullName());
        verifyNoInteractions(creditServiceClient);
        verify(healerRepository, never()).save(any());
    }

    @Test
    void updateProfile_insufficientCreditsBlocksTheChangeAndSavesNothing() {
        Healer healer = currentHealer("Asha Rao", 1);
        knowsPassword();
        when(creditServiceClient.deduct(healer.getId(), "name-change:" + healer.getId() + ":2", 25))
                .thenReturn(new DeductResponse("INSUFFICIENT", 10));

        InsufficientCreditsException ex = assertThrows(InsufficientCreditsException.class,
                () -> authService.updateProfile(new HealerRequest("Asha Devi", "new@example.com", null, PASSWORD)));

        assertEquals("You need 25 credits to change your name. Buy credits to continue.", ex.getMessage());
        assertEquals("Asha Rao", healer.getFullName());
        assertEquals("asha@example.com", healer.getEmail());
        assertEquals(1, healer.getNameChangeCount());
        verify(healerRepository, never()).save(any());
    }

    @Test
    void updateProfile_sameNameIgnoringSpacesWithNewEmailIsFreeAndNotCounted() {
        Healer healer = currentHealer("Asha Rao", 2);
        knowsPassword();
        when(healerRepository.save(healer)).thenReturn(healer);

        HealerResponse response = authService.updateProfile(new HealerRequest("  Asha Rao ", "new@example.com", "999", PASSWORD));

        assertEquals("Asha Rao", healer.getFullName());
        assertEquals("new@example.com", healer.getEmail());
        assertEquals("999", healer.getPhone());
        assertEquals(2, healer.getNameChangeCount());
        assertEquals(50, response.nextNameChangeCost());
        verifyNoInteractions(creditServiceClient);
    }

    @Test
    void getCurrentHealer_reportsWhatTheNextNameChangeCosts() {
        currentHealer("Asha Rao", 0);

        assertEquals(0, authService.getCurrentHealer().nextNameChangeCost());
    }

    @Test
    void updateProfileRefreshesCacheOnlyAfterCommit() {
        Healer healer = currentHealer("Asha Rao", 0);
        knowsPassword();
        when(healerRepository.save(healer)).thenReturn(healer);
        TransactionSynchronizationManager.initSynchronization();
        try {
            authService.updateProfile(new HealerRequest("Asha R. Rao", "new@example.com", null, PASSWORD));

            verifyNoInteractions(healerCacheService);
            TransactionSynchronizationManager.getSynchronizations().forEach(TransactionSynchronization::afterCommit);
            verify(healerCacheService).onProfileChanged(healer.getId(), "new@example.com");
        } finally {
            TransactionSynchronizationManager.clearSynchronization();
        }
    }

    @Test
    void failedProfileUpdateLeavesCacheAlone() {
        Healer healer = currentHealer("Asha Rao", 1);
        knowsPassword();
        when(creditServiceClient.deduct(healer.getId(), "name-change:" + healer.getId() + ":2", 25))
                .thenReturn(new DeductResponse("INSUFFICIENT", 10));
        TransactionSynchronizationManager.initSynchronization();
        try {
            assertThrows(InsufficientCreditsException.class,
                    () -> authService.updateProfile(new HealerRequest("Asha Devi", "new@example.com", null, PASSWORD)));

            assertTrue(TransactionSynchronizationManager.getSynchronizations().isEmpty());
            verifyNoInteractions(healerCacheService);
        } finally {
            TransactionSynchronizationManager.clearSynchronization();
        }
    }

    // ─── changing the sign-in email needs the current password ───

    @Test
    void updateProfile_emailChangeWithoutThePasswordIsRefused() {
        Healer healer = currentHealer("Asha Rao", 0);

        IllegalArgumentException ex = assertThrows(IllegalArgumentException.class,
                () -> authService.updateProfile(new HealerRequest("Asha Rao", "new@example.com", null, null)));

        assertEquals("Enter your current password to change your email", ex.getMessage());
        assertEquals("asha@example.com", healer.getEmail());
        verify(healerRepository, never()).save(any());
    }

    @Test
    void updateProfile_emailChangeWithAWrongPasswordIsRefused() {
        Healer healer = currentHealer("Asha Rao", 0);
        when(passwordEncoder.matches("wrong", "hashed")).thenReturn(false);

        IllegalArgumentException ex = assertThrows(IllegalArgumentException.class,
                () -> authService.updateProfile(new HealerRequest("Asha Rao", "new@example.com", null, "wrong")));

        assertEquals("Current password is incorrect", ex.getMessage());
        assertEquals("asha@example.com", healer.getEmail());
        verify(healerRepository, never()).save(any());
    }

    @Test
    void updateProfile_googleOnlyAccountCannotChangeItsEmail() {
        Healer healer = currentHealer("Asha Rao", 0);
        healer.setPasswordHash(null);

        IllegalArgumentException ex = assertThrows(IllegalArgumentException.class,
                () -> authService.updateProfile(new HealerRequest("Asha Rao", "new@example.com", null, "any")));

        assertEquals("You sign in with Google. Set a password first, then you can change your email.",
                ex.getMessage());
        verify(healerRepository, never()).save(any());
    }

    @Test
    void updateProfile_sameEmailInAnotherCaseNeedsNoPassword() {
        Healer healer = currentHealer("Asha Rao", 0);
        when(healerRepository.save(healer)).thenReturn(healer);

        authService.updateProfile(new HealerRequest("Asha Rao", "Asha@Example.com", "123", null));

        assertEquals("123", healer.getPhone());
        verify(passwordEncoder, never()).matches(any(), any());
    }
}
