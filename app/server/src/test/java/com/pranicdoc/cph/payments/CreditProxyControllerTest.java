package com.pranicdoc.cph.payments;

import com.pranicdoc.cph.auth.repository.HealerRepository;
import com.pranicdoc.cph.auth.service.HealerCacheService;
import com.pranicdoc.cph.common.security.JwtService;
import com.pranicdoc.cph.common.security.OAuth2AuthenticationSuccessHandler;
import com.pranicdoc.cph.common.security.SecurityConfig;
import com.pranicdoc.cph.common.security.SecurityContextUtil;
import com.pranicdoc.cph.common.tenant.TenantInterceptor;
import com.pranicdoc.cph.payments.service.impl.CreditServiceImpl;
import com.pranicdoc.cph.rbac.RbacAuthz;
import com.pranicdoc.cph.rbac.service.RolePermissionLookupService;
import io.jsonwebtoken.Claims;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.web.client.RestClient;

import java.util.UUID;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * MockMvc proxy-behaviour tests for {@link CreditProxyController}.
 *
 * <p>Purpose (unchanged by plan 42-06's repair): the controller forwards {@code GET /packages}
 * and {@code POST /purchase} through {@link CreditServiceImpl} to creditService and returns the
 * upstream status/body, without exposing the server-side {@code X-Api-Key} to the browser;
 * unauthenticated calls are rejected before the handler runs.
 *
 * <p><b>D-14 repair.</b> This class was one of the 13 red slices in the Phase 42 baseline —
 * {@code IllegalStateException: Failed to load ApplicationContext}. It is rebuilt on the PROVEN
 * {@code @WebMvcTest + @Import(SecurityConfig)} harness from {@code 40-HARNESS-DECISION.md}:
 * {@code @ActiveProfiles("test")} for the dummy OAuth2 client registration, the always-required
 * {@code HealerCacheService} / {@code OAuth2AuthenticationSuccessHandler} mocks, and — because
 * {@code CreditProxyController} is now capability-gated (Task 1) — the {@code rbacAuthz} SpEL bean
 * plus {@code SecurityContextUtil} / {@code RolePermissionLookupService}. {@code @WithMockUser}
 * (silently wiped by {@code JwtAuthFilter}, which calls {@code clearContext()} when there is no
 * {@code accessToken} cookie) is replaced by real cookie authentication; every behavioural test
 * authenticates as SUPADM so it reaches the handler through the {@link RbacAuthz} short-circuit —
 * authorization itself is covered by {@code CreditProxyControllerAuthorizationTest}.
 */
@WebMvcTest({CreditProxyController.class, SubscriptionProxyController.class})
@Import({SecurityConfig.class, com.pranicdoc.cph.common.exception.GlobalExceptionHandler.class,
        CreditProxyControllerTest.RestClientTestConfig.class,
        CreditProxyControllerTest.RbacAuthzTestConfig.class, CreditServiceImpl.class,
        com.pranicdoc.cph.payments.service.SubscriptionProxyService.class})
@ActiveProfiles("test")
@TestPropertySource(properties = "app.enable.credit-service=true")
class CreditProxyControllerTest {

    /** Shared static mock — @TestConfiguration provides it as "creditServiceRestClient" bean. */
    static final RestClient CREDIT_SERVICE_REST_CLIENT = mock(RestClient.class);

    @TestConfiguration
    static class RestClientTestConfig {
        @Bean("creditServiceRestClient")
        RestClient creditServiceRestClient() {
            return CREDIT_SERVICE_REST_CLIENT;
        }
    }

    @TestConfiguration
    static class RbacAuthzTestConfig {
        @Bean   // MUST be named 'rbacAuthz' — this is the @PreAuthorize SpEL reference
        RbacAuthz rbacAuthz(SecurityContextUtil securityContextUtil,
                            RolePermissionLookupService lookupService) {
            return new RbacAuthz(securityContextUtil, lookupService);
        }
    }

    @Autowired
    private MockMvc mockMvc;

    @MockitoBean
    private JwtService jwtService;

    @MockitoBean
    private com.pranicdoc.cph.payments.service.CreditGateService creditGateService;

    @MockitoBean
    private TenantInterceptor tenantInterceptor;

    @MockitoBean
    private HealerCacheService healerCacheService;

    @MockitoBean
    private OAuth2AuthenticationSuccessHandler oAuth2AuthenticationSuccessHandler;

    @MockitoBean
    private SecurityContextUtil securityContextUtil;

    @MockitoBean
    private RolePermissionLookupService lookupService;

    // CreditServiceImpl collaborators — the slice does not scan @Service / repositories,
    // so both must be @MockitoBean'd for the context to load (D-14 assembly fact 1).
    @MockitoBean
    private CreditServiceClient creditServiceClient;

    @MockitoBean
    private HealerRepository healerRepository;

    @MockitoBean
    private com.pranicdoc.cph.common.feature.FeatureFlags featureFlags;

    @MockitoBean
    private com.pranicdoc.cph.consent.repository.ConsentRepository consentRepository;

    @MockitoBean
    private com.pranicdoc.cph.consent.repository.PolicyVersionRepository policyVersionRepository;

    private static final UUID HEALER_ID = UUID.fromString("00000000-0000-0000-0000-000000000001");
    private static final String ACCESS_TOKEN = "test-access-token";

    @BeforeEach
    void setUp() {
        // Behavioural tests are about proxy forwarding, not authorization: authenticate as SUPADM
        // so RbacAuthz short-circuits to true and every request reaches the handler.
        lenient().when(securityContextUtil.getCurrentRole()).thenReturn("SUPADM");
        lenient().when(featureFlags.razorpayCheckoutEnabled()).thenReturn(true);
        lenient().when(creditServiceClient.getPackages(any(), any(), org.mockito.ArgumentMatchers.anyBoolean(), org.mockito.ArgumentMatchers.anyBoolean())).thenReturn("[{\"name\":\"FREE\",\"credits\":10}]");
        lenient().when(creditServiceClient.purchase(any(), any()))
                .thenReturn("{\"purchase_reference\":\"uuid\",\"credits_added\":50}");
    }

    private void authenticateAsSupadm() {
        Claims claims = mock(Claims.class);
        when(claims.getSubject()).thenReturn(HEALER_ID.toString());
        when(claims.get("role", String.class)).thenReturn("SUPADM");
        when(jwtService.isTokenValid(ACCESS_TOKEN)).thenReturn(true);
        when(jwtService.extractTokenType(ACCESS_TOKEN)).thenReturn("ACCESS");
        when(jwtService.parseToken(ACCESS_TOKEN)).thenReturn(claims);
        when(healerCacheService.isActive(any())).thenReturn(true);
        try {
            when(tenantInterceptor.preHandle(any(), any(), any())).thenReturn(true);
        } catch (Exception impossible) {
            throw new IllegalStateException(impossible);
        }
    }

    private static Cookie accessCookie() {
        return new Cookie("accessToken", ACCESS_TOKEN);
    }

    @Test
    void getPackages_returns200WithPackageList() throws Exception {
        authenticateAsSupadm();

        mockMvc.perform(get("/api/credits/packages")
                        .accept(MediaType.APPLICATION_JSON)
                        .cookie(accessCookie()))
                .andExpect(status().isOk());
    }

    @Test
    void purchase_returns200WithPurchaseResponse() throws Exception {
        authenticateAsSupadm();
        when(securityContextUtil.getCurrentHealerId()).thenReturn(HEALER_ID);
        when(featureFlags.razorpayCheckoutEnabled()).thenReturn(false);
        String requestBody = ORDER_BODY_HEALER;

        mockMvc.perform(post("/api/credits/purchase")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(requestBody)
                        .cookie(accessCookie()))
                .andExpect(status().isOk());
    }

    // ---- razorpay_checkout_enabled off: only free packages, whatever route is used ----

    private void razorpayOffWithPackages() {
        authenticateAsSupadm();
        when(securityContextUtil.getCurrentHealerId()).thenReturn(HEALER_ID);
        when(featureFlags.razorpayCheckoutEnabled()).thenReturn(false);
        when(creditServiceClient.getPackages(any(), any(), org.mockito.ArgumentMatchers.anyBoolean(), org.mockito.ArgumentMatchers.anyBoolean()))
                .thenReturn("[{\"id\":\"p1\",\"price_paise\":49900},{\"id\":\"trial\",\"price_paise\":0}]");
    }

    @Test
    void flagOff_paidOrder_returns403AndNeverCallsUpstream() throws Exception {
        razorpayOffWithPackages();

        postOrder(ORDER_BODY_HEALER).andExpect(status().isForbidden());

        verify(creditServiceClient, never()).createOrder(any(), any());
    }

    @Test
    void flagOff_freePackageOrder_isAllowed() throws Exception {
        razorpayOffWithPackages();
        when(creditServiceClient.createOrder(any(), any())).thenReturn("{\"status\":\"PAID\"}");

        postOrder(ORDER_BODY_HEALER.replace("\"p1\"", "\"trial\"")).andExpect(status().isCreated());
    }

    @Test
    void flagOff_unknownPackageOrUnreadableList_failsClosed() throws Exception {
        razorpayOffWithPackages();
        postOrder(ORDER_BODY_HEALER.replace("\"p1\"", "\"nope\"")).andExpect(status().isForbidden());

        when(creditServiceClient.getPackages(any(), any(), org.mockito.ArgumentMatchers.anyBoolean(), org.mockito.ArgumentMatchers.anyBoolean())).thenReturn("not json");
        postOrder(ORDER_BODY_HEALER).andExpect(status().isForbidden());

        verify(creditServiceClient, never()).createOrder(any(), any());
    }

    // Flag off is today's production: the legacy direct purchase takes paid plans too (no payment is
    // collected anywhere yet). This deliberately replaces the PR's flagOff_legacyPaidPurchase_returns403.
    @Test
    void flagOff_legacyPaidPurchase_isForwardedAsToday() throws Exception {
        razorpayOffWithPackages();

        mockMvc.perform(post("/api/credits/purchase").contentType(MediaType.APPLICATION_JSON)
                        .content(ORDER_BODY_HEALER).header("X-Idempotency-Key", "k1").cookie(accessCookie()))
                .andExpect(status().isOk());

        verify(creditServiceClient).purchase(any(), org.mockito.ArgumentMatchers.eq("k1"));
        verify(creditServiceClient, never()).getPackages(any(), any(),
                org.mockito.ArgumentMatchers.anyBoolean(), org.mockito.ArgumentMatchers.anyBoolean());
    }

    private void razorpayOnWithPackages() {
        razorpayOffWithPackages();
        when(featureFlags.razorpayCheckoutEnabled()).thenReturn(true);
    }

    // Flag on: paying goes through checkout, so the legacy route must not hand out a paid plan for free.
    @Test
    void flagOn_legacyPaidPurchase_returns403() throws Exception {
        razorpayOnWithPackages();

        mockMvc.perform(post("/api/credits/purchase").contentType(MediaType.APPLICATION_JSON)
                        .content(ORDER_BODY_HEALER).cookie(accessCookie()))
                .andExpect(status().isForbidden());
        mockMvc.perform(post("/api/credits/purchase").contentType(MediaType.APPLICATION_JSON)
                        .content(ORDER_BODY_HEALER.replace("\"p1\"", "\"nope\"")).cookie(accessCookie()))
                .andExpect(status().isForbidden());
        mockMvc.perform(post("/api/credits/purchase").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"topupPackId\":\"t1\",\"ownerType\":\"HEALER\",\"ownerId\":\"" + HEALER_ID + "\"}")
                        .cookie(accessCookie()))
                .andExpect(status().isForbidden());

        verify(creditServiceClient, never()).purchase(any(), any());
    }

    @Test
    void flagOn_legacyFreePurchase_isAllowed() throws Exception {
        razorpayOnWithPackages();

        mockMvc.perform(post("/api/credits/purchase").contentType(MediaType.APPLICATION_JSON)
                        .content(ORDER_BODY_HEALER.replace("\"p1\"", "\"trial\"")).cookie(accessCookie()))
                .andExpect(status().isOk());

        verify(creditServiceClient).purchase(any(), any());
    }

    @Test
    void flagOff_legacyPurchaseForAnotherHealersAccount_returns403() throws Exception {
        razorpayOffWithPackages();

        mockMvc.perform(post("/api/credits/purchase").contentType(MediaType.APPLICATION_JSON)
                        .content(ORDER_BODY_OTHER_HEALER).cookie(accessCookie()))
                .andExpect(status().isForbidden());

        verify(creditServiceClient, never()).purchase(any(), any());
    }

    @Test
    void legacyPurchaseForAnotherHealersAccount_returns403() throws Exception {
        authenticateAsSupadm();
        when(securityContextUtil.getCurrentHealerId()).thenReturn(HEALER_ID);

        mockMvc.perform(post("/api/credits/purchase").contentType(MediaType.APPLICATION_JSON)
                        .content(ORDER_BODY_OTHER_HEALER).cookie(accessCookie()))
                .andExpect(status().isForbidden());

        verify(creditServiceClient, never()).purchase(any(), any());
    }

    @Test
    void flagOff_confirmStillWorks_soATakenPaymentIsNeverStranded() throws Exception {
        razorpayOffWithPackages();
        when(creditServiceClient.confirmOrder(any(), any())).thenReturn("{}");

        postConfirm(CONFIRM_BODY_HEALER).andExpect(status().isOk());
    }

    @Test
    void createOrder_offerFlagsComeFromCph_neverFromTheBrowser() throws Exception {
        authenticateAsSupadm();
        when(securityContextUtil.getCurrentHealerId()).thenReturn(HEALER_ID);
        when(featureFlags.monthlyOfferRecurring()).thenReturn(true);
        when(featureFlags.yearlyOfferRecurring()).thenReturn(false);
        when(creditServiceClient.createOrder(any(), any())).thenReturn("{\"status\":\"CREATED\"}");

        postOrder(ORDER_BODY_HEALER.replace("}", ",\"monthlyOfferRecurring\":false,\"yearlyOfferRecurring\":true}"))
                .andExpect(status().isCreated());

        org.mockito.ArgumentCaptor<String> sent = org.mockito.ArgumentCaptor.forClass(String.class);
        verify(creditServiceClient).createOrder(sent.capture(), any());
        org.assertj.core.api.Assertions.assertThat(sent.getValue())
                .contains("\"monthlyOfferRecurring\":true")
                .contains("\"yearlyOfferRecurring\":false");
    }

    @Test
    void flagOff_topupIsRefused_andAFreeCycleOfAPaidPackageIsNot() throws Exception {
        razorpayOffWithPackages();
        postOrder("{\"topupPackId\":\"t1\",\"ownerType\":\"HEALER\",\"ownerId\":\"" + HEALER_ID + "\"}")
                .andExpect(status().isForbidden());

        when(creditServiceClient.getPackages(any(), any(), org.mockito.ArgumentMatchers.anyBoolean(), org.mockito.ArgumentMatchers.anyBoolean()))
                .thenReturn("[{\"id\":\"p1\",\"price_paise\":0,\"prices\":["
                        + "{\"billing_cycle\":\"MONTHLY\",\"price_paise\":0},"
                        + "{\"billing_cycle\":\"YEARLY\",\"price_paise\":500000}]}]");
        postOrder(ORDER_BODY_HEALER.replace("}", ",\"billingCycle\":\"YEARLY\"}")).andExpect(status().isForbidden());
        postOrder(ORDER_BODY_HEALER).andExpect(status().isForbidden());
        verify(creditServiceClient, never()).createOrder(any(), any());

        when(creditServiceClient.createOrder(any(), any())).thenReturn("{\"status\":\"PAID\"}");
        postOrder(ORDER_BODY_HEALER.replace("}", ",\"billingCycle\":\"MONTHLY\"}")).andExpect(status().isCreated());
    }

    // ---- the owner sent upstream is the signed-in healer, and only that ----

    @Test
    void legacyPurchaseForClinicAccount_returns403AndNeverCallsUpstream() throws Exception {
        razorpayOffWithPackages();

        postPurchase(ORDER_BODY_CLINIC).andExpect(status().isForbidden());

        verify(creditServiceClient, never()).purchase(any(), any());
    }

    @Test
    void legacyPurchase_repeatedOwnerField_forwardsOnlyTheCallersAccount() throws Exception {
        razorpayOffWithPackages();

        postPurchase("{\"ownerId\":\"" + OTHER_ID + "\"," + ORDER_BODY_HEALER.substring(1))
                .andExpect(status().isOk())
                .andExpect(content().string("{\"purchase_reference\":\"uuid\",\"credits_added\":50}"));

        org.mockito.ArgumentCaptor<String> sent = org.mockito.ArgumentCaptor.forClass(String.class);
        verify(creditServiceClient).purchase(sent.capture(), any());
        org.assertj.core.api.Assertions.assertThat(sent.getValue())
                .doesNotContain(OTHER_ID.toString()).containsOnlyOnce("\"ownerId\"").contains(HEALER_ID.toString());
    }

    @Test
    void confirmOrder_repeatedOwnerField_forwardsOnlyTheCallersAccount() throws Exception {
        authenticateAsSupadm();
        when(securityContextUtil.getCurrentHealerId()).thenReturn(HEALER_ID);
        when(creditServiceClient.confirmOrder(any(), any())).thenReturn("{}");

        postConfirm("{\"ownerId\":\"" + OTHER_ID + "\"," + CONFIRM_BODY_HEALER.substring(1)).andExpect(status().isOk());

        org.mockito.ArgumentCaptor<String> sent = org.mockito.ArgumentCaptor.forClass(String.class);
        verify(creditServiceClient).confirmOrder(any(), sent.capture());
        org.assertj.core.api.Assertions.assertThat(sent.getValue())
                .doesNotContain(OTHER_ID.toString()).containsOnlyOnce("\"ownerId\"").contains(HEALER_ID.toString());
    }

    // ---- razorpay_checkout_enabled on: the legacy route cannot pick a period, so every price must be 0 ----

    private void packagePricedAs(int monthlyPaise, int yearlyPaise) {
        when(creditServiceClient.getPackages(any(), any(), org.mockito.ArgumentMatchers.anyBoolean(), org.mockito.ArgumentMatchers.anyBoolean()))
                .thenReturn("[{\"id\":\"p1\",\"price_paise\":500000,\"prices\":["
                        + "{\"billing_cycle\":\"MONTHLY\",\"price_paise\":" + monthlyPaise + "},"
                        + "{\"billing_cycle\":\"YEARLY\",\"price_paise\":" + yearlyPaise + "}]}]");
    }

    @Test
    void flagOn_legacyPurchaseOfPackageWithOneFreePeriod_returns403() throws Exception {
        razorpayOnWithPackages();
        packagePricedAs(0, 500000);

        postPurchase(ORDER_BODY_HEALER.replace("}", ",\"billingCycle\":\"MONTHLY\"}")).andExpect(status().isForbidden());
        postPurchase(ORDER_BODY_HEALER).andExpect(status().isForbidden());

        verify(creditServiceClient, never()).purchase(any(), any());
    }

    @Test
    void flagOn_legacyPurchaseOfPackageFreeOnEveryPeriod_isAllowed() throws Exception {
        razorpayOnWithPackages();
        packagePricedAs(0, 0);

        postPurchase(ORDER_BODY_HEALER).andExpect(status().isOk());

        verify(creditServiceClient).purchase(any(), any());
    }

    // A single period whose offer price is 0 (first period free) is still free.
    @Test
    void flagOn_legacyPurchaseOfSingleFreeOfferPrice_isAllowed() throws Exception {
        razorpayOnWithPackages();
        when(creditServiceClient.getPackages(any(), any(), org.mockito.ArgumentMatchers.anyBoolean(), org.mockito.ArgumentMatchers.anyBoolean()))
                .thenReturn("[{\"id\":\"p1\",\"price_paise\":49900,\"prices\":[{\"billing_cycle\":\"MONTHLY\","
                        + "\"list_price_paise\":49900,\"price_paise\":0}]}]");

        postPurchase(ORDER_BODY_HEALER).andExpect(status().isOk());
    }

    // Checkout orders carry the chosen period to creditService, so a free offer on one period still works.
    @Test
    void flagOn_checkoutOrderForFreeOfferPeriod_isForwarded() throws Exception {
        razorpayOnWithPackages();
        packagePricedAs(0, 500000);
        when(creditServiceClient.createOrder(any(), any())).thenReturn("{\"status\":\"PAID\"}");

        postOrder(ORDER_BODY_HEALER.replace("}", ",\"billingCycle\":\"MONTHLY\"}")).andExpect(status().isCreated());

        verify(creditServiceClient).createOrder(
                org.mockito.ArgumentMatchers.contains("\"billingCycle\":\"MONTHLY\""), any());
    }

    // ---- coupon and auto-renew routes: the owner comes from the session, whatever the body says ----

    @Test
    @SuppressWarnings("unchecked")
    void subscriptionRoutes_takeTheOwnerFromTheSession() throws Exception {
        authenticateAsSupadm();
        when(securityContextUtil.getCurrentHealerId()).thenReturn(HEALER_ID);
        when(featureFlags.razorpayCheckoutEnabled()).thenReturn(true);
        when(creditServiceClient.exchange(any(), any(), any(), any(), any(Object[].class))).thenReturn("{}");
        String claimed = "\"ownerType\":\"CLINIC\",\"ownerId\":\"" + OTHER_ID + "\"";

        mockMvc.perform(post("/api/credits/coupons/quote").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"code\":\"X\",\"packageId\":\"" + OTHER_ID + "\"," + claimed + "}")
                        .cookie(accessCookie()))
                .andExpect(status().isOk());
        mockMvc.perform(post("/api/credits/subscriptions/" + UUID.randomUUID() + "/confirm")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"payment_id\":\"pay_1\",\"signature\":\"s\"," + claimed + "}")
                        .cookie(accessCookie()))
                .andExpect(status().isOk());

        org.mockito.ArgumentCaptor<Object> bodies = org.mockito.ArgumentCaptor.forClass(Object.class);
        verify(creditServiceClient, org.mockito.Mockito.times(2))
                .exchange(any(), any(), bodies.capture(), any(), any(Object[].class));
        org.assertj.core.api.Assertions.assertThat(bodies.getAllValues()).allSatisfy(body ->
                org.assertj.core.api.Assertions.assertThat((java.util.Map<String, Object>) body)
                        .containsEntry("ownerType", "HEALER").containsEntry("ownerId", HEALER_ID));

        mockMvc.perform(get("/api/credits/subscriptions/current?ownerId=" + OTHER_ID).cookie(accessCookie()))
                .andExpect(status().isOk());
        mockMvc.perform(post("/api/credits/subscriptions/cancel?ownerId=" + OTHER_ID).cookie(accessCookie()))
                .andExpect(status().is2xxSuccessful());

        org.mockito.ArgumentCaptor<Object[]> variables = org.mockito.ArgumentCaptor.forClass(Object[].class);
        verify(creditServiceClient, org.mockito.Mockito.atLeast(4))
                .exchange(any(), any(), any(), any(), variables.capture());
        org.assertj.core.api.Assertions.assertThat(java.util.Arrays.deepToString(variables.getAllValues().toArray()))
                .doesNotContain(OTHER_ID.toString()).contains(HEALER_ID.toString());
    }

    private org.springframework.test.web.servlet.ResultActions postPurchase(String body) throws Exception {
        return mockMvc.perform(post("/api/credits/purchase")
                .header("X-Idempotency-Key", "idem-1")
                .contentType(MediaType.APPLICATION_JSON)
                .content(body)
                .cookie(accessCookie()));
    }

    private static final UUID OTHER_ID = UUID.fromString("00000000-0000-0000-0000-0000000000bb");

    private static final String ORDER_BODY_HEALER =
            "{\"packageId\":\"p1\",\"ownerType\":\"HEALER\",\"ownerId\":\"" + HEALER_ID + "\"}";
    private static final String ORDER_BODY_OTHER_HEALER =
            "{\"packageId\":\"p1\",\"ownerType\":\"HEALER\",\"ownerId\":\"" + UUID.randomUUID() + "\"}";
    private static final String ORDER_BODY_CLINIC =
            "{\"packageId\":\"p1\",\"ownerType\":\"CLINIC\",\"ownerId\":\"" + UUID.randomUUID() + "\"}";
    private static final String CONFIRM_BODY_HEALER =
            "{\"ownerType\":\"HEALER\",\"ownerId\":\"" + HEALER_ID + "\",\"payment_id\":\"pay_1\",\"signature\":\"s\"}";
    private static final String CONFIRM_BODY_CLINIC =
            "{\"ownerType\":\"CLINIC\",\"ownerId\":\"" + UUID.randomUUID() + "\",\"payment_id\":\"pay_1\",\"signature\":\"s\"}";
    private static final String CONFIRM_BODY_OTHER_HEALER =
            "{\"ownerType\":\"HEALER\",\"ownerId\":\"" + UUID.randomUUID() + "\",\"payment_id\":\"pay_1\",\"signature\":\"s\"}";

    private org.springframework.test.web.servlet.ResultActions postOrder(String body) throws Exception {
        return mockMvc.perform(post("/api/credits/purchase/orders")
                .header("X-Idempotency-Key", "idem-9")
                .contentType(MediaType.APPLICATION_JSON)
                .content(body)
                .cookie(accessCookie()));
    }

    private org.springframework.test.web.servlet.ResultActions postConfirm(String body) throws Exception {
        return mockMvc.perform(post("/api/credits/purchase/orders/order_1/confirm")
                .contentType(MediaType.APPLICATION_JSON)
                .content(body)
                .cookie(accessCookie()));
    }

    @Test
    void createOrder_forwardsBodyAndIdempotencyKey_returns201WithUpstreamBody() throws Exception {
        authenticateAsSupadm();
        when(securityContextUtil.getCurrentHealerId()).thenReturn(HEALER_ID);
        when(creditServiceClient.createOrder(any(), any())).thenReturn("{\"status\":\"CREATED\",\"order_id\":\"order_1\"}");

        postOrder(ORDER_BODY_HEALER)
                .andExpect(status().isCreated())
                .andExpect(content().json("{\"status\":\"CREATED\",\"order_id\":\"order_1\"}"));

        verify(creditServiceClient).createOrder(
                org.mockito.ArgumentMatchers.contains("\"packageId\":\"p1\""), org.mockito.ArgumentMatchers.eq("idem-9"));
    }

    @Test
    void createOrder_upstream409_isForwardedWithStatusAndBody() throws Exception {
        authenticateAsSupadm();
        when(securityContextUtil.getCurrentHealerId()).thenReturn(HEALER_ID);
        when(creditServiceClient.createOrder(any(), any()))
                .thenThrow(new ResponseStatusException(HttpStatus.CONFLICT, "Already on the PRO plan"));

        postOrder(ORDER_BODY_HEALER)
                .andExpect(status().isConflict())
                .andExpect(content().string(org.hamcrest.Matchers.containsString("Already on the PRO plan")));
    }

    @Test
    void createOrder_forAnotherHealersAccount_returns403AndNeverCallsUpstream() throws Exception {
        authenticateAsSupadm();
        when(securityContextUtil.getCurrentHealerId()).thenReturn(HEALER_ID);

        postOrder(ORDER_BODY_OTHER_HEALER).andExpect(status().isForbidden());

        verify(creditServiceClient, never()).createOrder(any(), any());
    }

    @Test
    void createOrder_clinicOwner_returns403AndNeverCallsUpstream() throws Exception {
        authenticateAsSupadm();
        when(securityContextUtil.getCurrentHealerId()).thenReturn(HEALER_ID);

        postOrder(ORDER_BODY_CLINIC).andExpect(status().isForbidden());

        verify(creditServiceClient, never()).createOrder(any(), any());
    }

    @Test
    void confirmOrder_clinicOwner_returns403AndNeverCallsUpstream() throws Exception {
        authenticateAsSupadm();
        when(securityContextUtil.getCurrentHealerId()).thenReturn(HEALER_ID);

        postConfirm(CONFIRM_BODY_CLINIC).andExpect(status().isForbidden());

        verify(creditServiceClient, never()).confirmOrder(any(), any());
    }

    @Test
    void createOrder_paidFreePackage_clearsExhaustedFlag() throws Exception {
        authenticateAsSupadm();
        when(securityContextUtil.getCurrentHealerId()).thenReturn(HEALER_ID);
        when(creditServiceClient.createOrder(any(), any())).thenReturn("{\"status\":\"PAID\"}");

        postOrder(ORDER_BODY_HEALER).andExpect(status().isCreated());

        verify(creditGateService).clearExhausted(HEALER_ID);
    }

    @Test
    void createOrder_pendingOrder_doesNotClearExhaustedFlag() throws Exception {
        authenticateAsSupadm();
        when(securityContextUtil.getCurrentHealerId()).thenReturn(HEALER_ID);
        when(creditServiceClient.createOrder(any(), any())).thenReturn("{\"status\":\"CREATED\"}");

        postOrder(ORDER_BODY_HEALER).andExpect(status().isCreated());

        verify(creditGateService, never()).clearExhausted(any());
    }

    @Test
    void confirmOrder_forwardsBody_returns200_andClearsExhaustedFlag() throws Exception {
        authenticateAsSupadm();
        when(securityContextUtil.getCurrentHealerId()).thenReturn(HEALER_ID);
        when(creditServiceClient.confirmOrder(any(), any())).thenReturn("{\"credits_added\":50}");

        postConfirm(CONFIRM_BODY_HEALER)
                .andExpect(status().isOk())
                .andExpect(content().json("{\"credits_added\":50}"));

        verify(creditServiceClient).confirmOrder("order_1", CONFIRM_BODY_HEALER);
        verify(creditGateService).clearExhausted(HEALER_ID);
    }

    @Test
    void confirmOrder_upstream409_isForwardedWithStatusAndBody() throws Exception {
        authenticateAsSupadm();
        when(securityContextUtil.getCurrentHealerId()).thenReturn(HEALER_ID);
        when(creditServiceClient.confirmOrder(any(), any()))
                .thenThrow(new ResponseStatusException(HttpStatus.CONFLICT, "Order already confirmed"));

        postConfirm(CONFIRM_BODY_HEALER)
                .andExpect(status().isConflict())
                .andExpect(content().string(org.hamcrest.Matchers.containsString("Order already confirmed")));
    }

    @Test
    void confirmOrder_forAnotherHealersAccount_returns403AndNeverCallsUpstream() throws Exception {
        authenticateAsSupadm();
        when(securityContextUtil.getCurrentHealerId()).thenReturn(HEALER_ID);

        postConfirm(CONFIRM_BODY_OTHER_HEALER).andExpect(status().isForbidden());

        verify(creditServiceClient, never()).confirmOrder(any(), any());
    }

    @Test
    void orderRequestWithoutOwner_returns400() throws Exception {
        authenticateAsSupadm();
        when(securityContextUtil.getCurrentHealerId()).thenReturn(HEALER_ID);

        postOrder("{\"packageId\":\"p1\"}").andExpect(status().isBadRequest());
    }

    @Test
    void getPackages_unauthenticated_returns4xx() throws Exception {
        // Without an accessToken cookie, JwtAuthFilter clears the context and
        // .anyRequest().authenticated() rejects the request before the handler runs.
        mockMvc.perform(get("/api/credits/packages"))
                .andExpect(status().is4xxClientError());
    }
}
