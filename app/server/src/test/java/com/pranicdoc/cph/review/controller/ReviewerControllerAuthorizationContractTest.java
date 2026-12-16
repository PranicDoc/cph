package com.pranicdoc.cph.review.controller;

import com.pranicdoc.cph.admin.AdminAuthz;
import com.pranicdoc.cph.auth.service.HealerCacheService;
import com.pranicdoc.cph.common.exception.GlobalExceptionHandler;
import com.pranicdoc.cph.common.security.JwtService;
import com.pranicdoc.cph.common.security.OAuth2AuthenticationSuccessHandler;
import com.pranicdoc.cph.common.security.SecurityConfig;
import com.pranicdoc.cph.common.security.SecurityContextUtil;
import com.pranicdoc.cph.common.tenant.TenantInterceptor;
import com.pranicdoc.cph.healing.dto.PreSignedUrlResponse;
import com.pranicdoc.cph.rbac.RbacAuthz;
import com.pranicdoc.cph.rbac.model.Operation;
import com.pranicdoc.cph.rbac.model.Resource;
import com.pranicdoc.cph.rbac.service.RolePermissionLookupService;
import com.pranicdoc.cph.review.service.ReviewInboxService;
import io.jsonwebtoken.Claims;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * The instructor side of case review is open to a caller with CASE:REVIEW or with at least one healer
 * assigned to them: a caller with neither gets 403 on every route and the service is never reached.
 */
@WebMvcTest(ReviewerController.class)
@Import({SecurityConfig.class, GlobalExceptionHandler.class, AdminAuthz.class, SecurityContextUtil.class,
        com.pranicdoc.cph.review.service.ReviewAuthz.class,
        ReviewerControllerAuthorizationContractTest.RbacAuthzSliceConfig.class})
@ActiveProfiles("test")
class ReviewerControllerAuthorizationContractTest {

    @TestConfiguration
    static class RbacAuthzSliceConfig {
        @Bean
        RbacAuthz rbacAuthz(SecurityContextUtil securityContextUtil, RolePermissionLookupService lookupService) {
            return new RbacAuthz(securityContextUtil, lookupService);
        }
    }

    @Autowired private MockMvc mockMvc;

    @MockitoBean private ReviewInboxService service;
    @MockitoBean private com.pranicdoc.cph.review.service.ReviewCommentService commentService;
    @MockitoBean private RolePermissionLookupService lookupService;
    @MockitoBean private com.pranicdoc.cph.review.repository.ReviewerAssignmentRepository assignments;
    @MockitoBean private JwtService jwtService;
    @MockitoBean private TenantInterceptor tenantInterceptor;
    @MockitoBean private HealerCacheService healerCacheService;
    @MockitoBean private OAuth2AuthenticationSuccessHandler oAuth2AuthenticationSuccessHandler;

    private static final UUID CALLER = UUID.fromString("00000000-0000-0000-0000-000000000001");
    private static final UUID SUBMISSION_ID = UUID.fromString("00000000-0000-0000-0000-0000000000c1");
    private static final String TOKEN = "test-access-token";
    private static final String BASE = "/api/v1/reviews";

    private void authenticate(boolean hasCaseReview) throws Exception {
        Claims claims = mock(Claims.class);
        when(claims.getSubject()).thenReturn(CALLER.toString());
        when(claims.get("role", String.class)).thenReturn("HEALER");
        when(jwtService.isTokenValid(TOKEN)).thenReturn(true);
        when(jwtService.extractTokenType(TOKEN)).thenReturn("ACCESS");
        when(jwtService.parseToken(TOKEN)).thenReturn(claims);
        when(healerCacheService.isActive(any())).thenReturn(true);
        when(tenantInterceptor.preHandle(any(), any(), any())).thenReturn(true);
        when(lookupService.hasPermission(CALLER, Resource.CASE, Operation.REVIEW)).thenReturn(hasCaseReview);
    }

    private static org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder request(
            String method, String path) {
        var b = "POST".equals(method) ? post(path) : get(path);
        return b.cookie(new Cookie("accessToken", TOKEN))
                .contentType(org.springframework.http.MediaType.APPLICATION_JSON).content("{\"revisionNo\":1,\"body\":\"x\"}");
    }

    private static final String ROUTES = """
            GET,/inbox
            GET,/inbox/00000000-0000-0000-0000-0000000000c1
            GET,/inbox/00000000-0000-0000-0000-0000000000c1/revisions/1/file
            GET,/inbox/00000000-0000-0000-0000-0000000000c1/comments
            POST,/inbox/00000000-0000-0000-0000-0000000000c1/comments
            POST,/inbox/comments/00000000-0000-0000-0000-0000000000c1/resolve
            POST,/inbox/00000000-0000-0000-0000-0000000000c1/approve
            POST,/inbox/00000000-0000-0000-0000-0000000000c1/request-changes
            """;

    @ParameterizedTest(name = "{0} {1} -> 403 without CASE:REVIEW")
    @CsvSource(textBlock = ROUTES)
    void withoutCaseReviewGets403(String method, String path) throws Exception {
        authenticate(false);
        mockMvc.perform(request(method, BASE + path))
                .andExpect(status().isForbidden());
        verifyNoInteractions(service, commentService);
    }

    @ParameterizedTest(name = "{0} {1} -> 2xx with CASE:REVIEW")
    @CsvSource(textBlock = ROUTES)
    void withCaseReviewIsAdmitted(String method, String path) throws Exception {
        authenticate(true);
        when(service.getFileUrl(any(), anyInt())).thenReturn(new PreSignedUrlResponse("https://r2/x", Instant.now()));
        when(service.inbox(any())).thenReturn(List.of());
        mockMvc.perform(request(method, BASE + path))
                .andExpect(status().is2xxSuccessful());
    }

    @ParameterizedTest(name = "{0} {1} -> 2xx for an assigned reviewer without CASE:REVIEW")
    @CsvSource(textBlock = ROUTES)
    void assignedWithoutCaseReviewIsAdmitted(String method, String path) throws Exception {
        authenticate(false);
        when(assignments.existsByReviewerId(CALLER)).thenReturn(true);
        when(service.getFileUrl(any(), anyInt())).thenReturn(new PreSignedUrlResponse("https://r2/x", Instant.now()));
        when(service.inbox(any())).thenReturn(List.of());
        mockMvc.perform(request(method, BASE + path))
                .andExpect(status().is2xxSuccessful());
    }

    @Test
    void unassigningRemovesAccessOnTheNextRequest() throws Exception {
        authenticate(false);
        when(assignments.existsByReviewerId(CALLER)).thenReturn(true, false);
        mockMvc.perform(request("GET", BASE + "/inbox")).andExpect(status().isOk());
        mockMvc.perform(request("GET", BASE + "/inbox")).andExpect(status().isForbidden());
    }

    @Test
    void staleDecisionIs409WithTheServerReason() throws Exception {
        authenticate(true);
        when(service.approve(SUBMISSION_ID, 1)).thenThrow(
                new com.pranicdoc.cph.common.exception.ReviewRefusedException(
                        "A newer version was submitted. Refresh to review it."));
        mockMvc.perform(request("POST", BASE + "/inbox/" + SUBMISSION_ID + "/approve"))
                .andExpect(status().isConflict())
                .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath("$.detail")
                        .value("A newer version was submitted. Refresh to review it."));
    }

    @Test
    void decisionWithoutRevisionNoIs400() throws Exception {
        authenticate(true);
        mockMvc.perform(post(BASE + "/inbox/" + SUBMISSION_ID + "/approve").cookie(new Cookie("accessToken", TOKEN))
                        .contentType(org.springframework.http.MediaType.APPLICATION_JSON).content("{}"))
                .andExpect(status().isBadRequest());
        verifyNoInteractions(service);
    }

    @Test
    void invalidCommentBodyIs400WithTheValidationShape() throws Exception {
        authenticate(true);
        mockMvc.perform(post(BASE + "/inbox/" + SUBMISSION_ID + "/comments").cookie(new Cookie("accessToken", TOKEN))
                        .contentType(org.springframework.http.MediaType.APPLICATION_JSON)
                        .content("{\"revisionNo\":1,\"page\":1,\"x\":1.5,\"y\":0.5,\"body\":\"  \"}"))
                .andExpect(status().isBadRequest())
                .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath("$.title")
                        .value("Validation Error"))
                .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath("$.errors.x")
                        .exists())
                .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath("$.errors.body")
                        .exists());
        verifyNoInteractions(commentService);
    }

    @Test
    void reassignedReviewerGets403FromTheRowLevelCheck() throws Exception {
        authenticate(true);
        when(service.getItem(SUBMISSION_ID)).thenThrow(new AccessDeniedException("Submission is not assigned to you"));
        mockMvc.perform(get(BASE + "/inbox/" + SUBMISSION_ID).cookie(new Cookie("accessToken", TOKEN)))
                .andExpect(status().isForbidden());
    }
}
