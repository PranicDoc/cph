package com.pranicdoc.cph.payments.service.impl;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.pranicdoc.cph.auth.model.Healer;
import com.pranicdoc.cph.auth.repository.HealerRepository;
import com.pranicdoc.cph.common.dto.ApiResponse;
import com.pranicdoc.cph.common.exception.ResourceNotFoundException;
import com.pranicdoc.cph.common.feature.FeatureFlags;
import com.pranicdoc.cph.common.security.SecurityContextUtil;
import com.pranicdoc.cph.payments.CreditServiceClient;
import com.pranicdoc.cph.payments.dto.AccountResponse;
import com.pranicdoc.cph.payments.dto.BalanceCreditResponse;
import com.pranicdoc.cph.payments.dto.OwnerType;
import com.pranicdoc.cph.payments.dto.PagedTransactionResponse;
import com.pranicdoc.cph.payments.service.CreditGateService;
import com.pranicdoc.cph.payments.service.CreditService;
import jakarta.annotation.Nullable;
import lombok.extern.slf4j.Slf4j;
import org.springframework.cache.annotation.CacheEvict;
import org.springframework.cache.annotation.Cacheable;
import org.springframework.cache.annotation.Caching;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

import java.util.UUID;

@Service
@Slf4j
public class CreditServiceImpl implements CreditService {
    private final SecurityContextUtil securityContextUtil;
    private final CreditServiceClient creditServiceRestClient;
    private final HealerRepository healerRepository;
    private final CreditGateService creditGateService;
    private final FeatureFlags featureFlags;
    private final ObjectMapper objectMapper = new ObjectMapper();

    public CreditServiceImpl(SecurityContextUtil securityContextUtil, CreditServiceClient creditServiceRestClient,
                              HealerRepository healerRepository, CreditGateService creditGateService,
                              FeatureFlags featureFlags) {
        this.securityContextUtil = securityContextUtil;
        this.creditServiceRestClient = creditServiceRestClient;
        this.healerRepository = healerRepository;
        this.creditGateService = creditGateService;
        this.featureFlags = featureFlags;
    }

    @Override
    public ApiResponse<String> getPackages() {
        return ApiResponse.of(packagesFor(securityContextUtil.getCurrentHealerId()));
    }

    private String packagesFor(UUID healerId) {
        return creditServiceRestClient.getPackages(OwnerType.HEALER, healerId,
                featureFlags.monthlyOfferRecurring(), featureFlags.yearlyOfferRecurring());
    }

    @Override
    public ApiResponse<String> getTopupPacks() {
        return ApiResponse.of(creditServiceRestClient.getTopupPacks(
                OwnerType.HEALER, securityContextUtil.getCurrentHealerId()));
    }

    @Override
    // purchase() only receives the raw request body + idempotency key (no healerId/filter
    // params), so the cache keys can't be reconstructed from method args like the read-side
    // dashboard caches do -- resolve healerId from the security context instead, and evict
    // credit-usage wholesale since its key also composes a date-range filter we don't have here.
    @Caching(
        evict = {
            @CacheEvict(value = "dashboard.summary", key = "@securityContextUtil.getCurrentHealerId()"),
            @CacheEvict(value = "dashboard.credit-usage", allEntries = true)
        }
    )
    public String purchase(String requestBody, @Nullable String idempotencyKey) {
        ObjectNode body = callersOwnRequest(requestBody);
        assertLegacyPurchaseAllowed(body);
        String result = creditServiceRestClient.purchase(body.toString(), idempotencyKey);
        creditGateService.clearExhausted(securityContextUtil.getCurrentHealerId());
        return result;
    }

    @Override
    // Same wholesale eviction as purchase(). A createOrder that is not a free-package purchase
    // changes no balance, so evicting there is a harmless refresh; the exhausted flag is only
    // cleared when the order came back PAID.
    @Caching(
        evict = {
            @CacheEvict(value = "dashboard.summary", key = "@securityContextUtil.getCurrentHealerId()"),
            @CacheEvict(value = "dashboard.credit-usage", allEntries = true)
        }
    )
    public String createOrder(String requestBody, String idempotencyKey) {
        ObjectNode body = callersOwnRequest(requestBody);
        assertPurchaseAllowed(body);
        String result = creditServiceRestClient.createOrder(withOfferFlags(body), idempotencyKey);
        if ("PAID".equals(upstreamStatus(result))) {
            creditGateService.clearExhausted(securityContextUtil.getCurrentHealerId());
        }
        return result;
    }

    @Override
    @Caching(
        evict = {
            @CacheEvict(value = "dashboard.summary", key = "@securityContextUtil.getCurrentHealerId()"),
            @CacheEvict(value = "dashboard.credit-usage", allEntries = true)
        }
    )
    public String confirmOrder(String orderId, String requestBody) {
        String result = creditServiceRestClient.confirmOrder(orderId, callersOwnRequest(requestBody).toString());
        creditGateService.clearExhausted(securityContextUtil.getCurrentHealerId());
        return result;
    }

    /**
     * The account being bought for must be the caller's. HEALER: ownerId must be the caller's
     * healer id. Any other owner type (CLINIC) is rejected with 403.
     *
     * <p>Returns the request to send upstream: rebuilt from what was checked here, with the owner
     * taken from the session, so creditService never reads the original text.
     */
    private ObjectNode callersOwnRequest(String requestBody) {
        JsonNode body;
        try {
            body = objectMapper.readTree(requestBody);
        } catch (Exception e) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Request body is not valid JSON");
        }
        if (!(body instanceof ObjectNode request) || !body.hasNonNull("ownerType") || !body.hasNonNull("ownerId")) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "ownerType and ownerId are required");
        }
        if (!"HEALER".equals(body.get("ownerType").asText())) {
            // Fail secure on a money path: the clinic tier is removed from cph, so there is no
            // ownership check to run; only a HEALER may buy through checkout.
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Only a healer account can buy through checkout");
        }
        UUID caller = securityContextUtil.getCurrentHealerId();
        if (caller == null || !caller.toString().equalsIgnoreCase(body.get("ownerId").asText())) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Not your credit account");
        }
        request.put("ownerType", "HEALER");
        request.put("ownerId", caller.toString());
        return request;
    }

    /**
     * The offer flags decide what is charged, so they are always set here: whatever the browser sent
     * is overwritten.
     */
    private String withOfferFlags(ObjectNode order) {
        order.put("monthlyOfferRecurring", featureFlags.monthlyOfferRecurring());
        order.put("yearlyOfferRecurring", featureFlags.yearlyOfferRecurring());
        return order.toString();
    }

    /**
     * With razorpay_checkout_enabled off only free packages may be taken. Confirm is deliberately not
     * checked, so a payment already made is always settled. creditService names the field packageId on
     * orders; the legacy purchase route accepts the same body.
     */
    private void assertPurchaseAllowed(JsonNode body) {
        if (featureFlags.razorpayCheckoutEnabled()) {
            return;
        }
        // A top-up always costs money.
        if (body.hasNonNull("topupPackId")
                || !isFree(body.path("packageId").asText(""), body.path("billingCycle").asText(""))) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN,
                    "Online payment is not available for your account yet");
        }
    }

    /**
     * The legacy direct purchase charges nothing. With razorpay_checkout_enabled off it is today's
     * plan purchase and takes any package; with the flag on, paying goes through checkout, so only
     * free packages may be taken here. This route cannot choose a billing period (creditService
     * ignores one sent to it), so a package counts as free only when every price is 0.
     */
    private void assertLegacyPurchaseAllowed(JsonNode body) {
        if (!featureFlags.razorpayCheckoutEnabled()) {
            return;
        }
        if (body.hasNonNull("topupPackId") || !isFree(body.path("packageId").asText(""), null)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Paid plans are bought through checkout");
        }
    }

    /**
     * Fails closed: an unknown package or period, or an unreadable list, counts as paid.
     *
     * @param billingCycle the period the order will be made for ("" = the only one), or null when the
     *                     route cannot choose one, in which case every price must be 0
     */
    private boolean isFree(String packageId, @Nullable String billingCycle) {
        String json = packagesFor(securityContextUtil.getCurrentHealerId());
        try {
            for (JsonNode pkg : objectMapper.readTree(json)) {
                if (!packageId.equals(pkg.path("id").asText())) {
                    continue;
                }
                JsonNode prices = pkg.path("prices");
                if (prices.isEmpty()) {
                    return pkg.path("price_paise").asInt(-1) == 0;
                }
                if (billingCycle == null) {
                    for (JsonNode price : prices) {
                        if (price.path("price_paise").asInt(-1) != 0) {
                            return false;
                        }
                    }
                    return true;
                }
                for (JsonNode price : prices) {
                    boolean chosen = billingCycle.isEmpty()
                            ? prices.size() == 1
                            : billingCycle.equals(price.path("billing_cycle").asText());
                    if (chosen) {
                        return price.path("price_paise").asInt(-1) == 0;
                    }
                }
            }
        } catch (Exception e) {
            log.warn("Could not read the package list: {}", e.toString());
        }
        return false;
    }

    private String upstreamStatus(String json) {
        try {
            JsonNode n = objectMapper.readTree(json);
            return n != null && n.hasNonNull("status") ? n.get("status").asText() : null;
        } catch (Exception e) {
            return null;
        }
    }

    @Override
    @Caching(
        evict = {
            @CacheEvict(value = "dashboard.summary", key = "#healerId"),
            @CacheEvict(value = "dashboard.credit-usage", allEntries = true)
        }
    )
    public void refreshAfterPayment(UUID healerId) {
        creditGateService.clearExhausted(healerId);
    }

    @Override
    public BalanceCreditResponse getBalance(OwnerType ownerType, UUID ownerId) {
        return creditServiceRestClient.getBalance(ownerType, ownerId);
    }

    @Override
    public PagedTransactionResponse getTransactions(OwnerType ownerType, UUID ownerId, int page, int size) {
        return creditServiceRestClient.getTransactions(ownerType, ownerId, page, size);
    }

    @Override
    public AccountResponse createAccount(OwnerType ownerType, UUID ownerId) {
        return creditServiceRestClient.createAccount(ownerType, ownerId);
    }

    @Override
    public AccountResponse createAccount() {
        UUID ownerId = securityContextUtil.getCurrentHealerId();
        AccountResponse account = createAccount(OwnerType.HEALER, ownerId);
        // Credits can come back without passing through cph (a free-credit grant, a fix made in
        // creditService), which would leave the out-of-credits flag refusing Start for up to a
        // day. The UI reads this balance before offering Start, so a stale flag is dropped here.
        if (account != null && account.freeBalance() + account.paidBalance() > 0) {
            creditGateService.clearExhausted(ownerId);
        }
        return account;
    }

    @Override
    public PagedTransactionResponse getMyTransactions(int page, int size) {
        return getTransactions(OwnerType.HEALER, securityContextUtil.getCurrentHealerId(), page, size);
    }
}
