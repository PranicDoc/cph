package com.pranicdoc.cph.payments.notify;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.pranicdoc.cph.auth.model.Healer;
import com.pranicdoc.cph.auth.repository.HealerRepository;
import com.pranicdoc.cph.notification.channel.NotificationMessage;
import com.pranicdoc.cph.notification.email.EmailTemplates;
import com.pranicdoc.cph.notification.service.NotificationSender;
import com.pranicdoc.cph.payments.CreditServiceClient;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.http.HttpMethod;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.net.URI;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/**
 * Emails subscribers about stopped or failed auto-renewals. A notice is acknowledged only after its
 * email went out, so a failure is retried on the next run (an email can repeat if the acknowledgement
 * itself is lost). Runs only with subscription.notices.enabled=true (off by default).
 */
@Slf4j
@Component
@ConditionalOnProperty(name = "subscription.notices.enabled", havingValue = "true")
public class SubscriptionNoticeJob {

    private static final DateTimeFormatter DATE = DateTimeFormatter.ofPattern("d MMM yyyy", Locale.ENGLISH)
            .withZone(ZoneId.of("Asia/Kolkata"));

    private final CreditServiceClient client;
    private final HealerRepository healers;
    private final NotificationSender sender;
    private final EmailTemplates templates;
    private final ObjectMapper objectMapper;
    private final String appUrl;

    // Hand-written: @Value constructor parameter.
    public SubscriptionNoticeJob(CreditServiceClient client, HealerRepository healers, NotificationSender sender,
                                 EmailTemplates templates, ObjectMapper objectMapper,
                                 @Value("${app.invite.url}") String inviteUrl) {
        this.client = client;
        this.healers = healers;
        this.sender = sender;
        this.templates = templates;
        this.objectMapper = objectMapper;
        URI uri = URI.create(inviteUrl);
        this.appUrl = uri.getScheme() + "://" + uri.getAuthority();
    }

    @Scheduled(fixedDelayString = "${subscription.notices.delay-ms:600000}",
            initialDelayString = "${subscription.notices.initial-delay-ms:120000}")
    public void run() {
        List<SubscriptionNotice> pending;
        try {
            String json = client.exchange(HttpMethod.GET, "/credits/admin/subscription-notices", null, null);
            pending = json == null ? List.of() : objectMapper.readValue(json, new TypeReference<>() { });
        } catch (Exception e) {
            log.warn("Could not read subscription notices: {}", e.toString());
            return;
        }
        pending.forEach(this::deliver);
    }

    private void deliver(SubscriptionNotice notice) {
        try {
            Healer healer = "HEALER".equals(notice.ownerType())
                    ? healers.findById(notice.ownerId()).orElse(null) : null;
            if (healer != null && !sender.sendNow(email(healer, notice))) {
                return; // retried on the next run
            }
            client.exchange(HttpMethod.POST, "/credits/admin/subscription-notices/{id}/ack", null, null, notice.id());
        } catch (RuntimeException e) {
            log.warn("Subscription notice {} not delivered: {}", notice.id(), e.toString());
        }
    }

    NotificationMessage email(Healer healer, SubscriptionNotice notice) {
        String plan = notice.packageName() + " " + notice.billingCycle().toLowerCase(Locale.ROOT);
        String period = "YEARLY".equals(notice.billingCycle()) ? "year" : "month";
        String until = notice.accessUntil() == null ? "" : " Your plan stays active until "
                + DATE.format(notice.accessUntil()) + ".";
        String heading;
        String message;
        switch (notice.type()) {
            case "PRICE_CHANGED" -> {
                heading = "Your " + notice.packageName() + " price is changing";
                String now = notice.newAmountPaise() == null ? "This plan is no longer sold at your price."
                        : "You were paying " + rupees(notice.oldAmountPaise()) + " per " + period + "; the new price is "
                        + rupees(notice.newAmountPaise()) + ".";
                message = "We've stopped auto-renew on your " + plan + " plan, so you won't be charged again. " + now
                        + until + " To continue after that, subscribe again.";
            }
            case "DISCOUNT_ENDED" -> {
                heading = "Your " + notice.packageName() + " discount has ended";
                message = "The discounted payments on your " + plan + " plan are complete, so auto-renew has stopped."
                        + until + (notice.newAmountPaise() == null ? ""
                        : " To continue, subscribe again at " + rupees(notice.newAmountPaise()) + " per " + period + ".");
            }
            default -> {
                heading = "We couldn't renew your " + notice.packageName() + " plan";
                message = "Your renewal payment for the " + plan + " plan didn't go through." + until
                        + " If a later retry succeeds, a new period starts. You can also choose a plan again.";
            }
        }
        String name = healer.getFullName() == null || healer.getFullName().isBlank() ? "there" : healer.getFullName();
        String text = "Hello " + name + ",\n\n" + message + "\n\nView plans: " + appUrl
                + "\n\nWith care,\nTeam HealingARK";
        String html = templates.render("subscription-notice", Map.of(
                "appUrl", appUrl, "logoUrl", appUrl + "/email/healingark-mark.png", "heading", heading,
                "preheader", message, "toName", name, "message", message, "link", appUrl));
        return NotificationMessage.email(healer.getEmail(), "HealingARK: " + heading, text, html);
    }

    private static String rupees(int paise) {
        return "Rs " + (paise % 100 == 0 ? String.valueOf(paise / 100) : String.format(Locale.ROOT, "%.2f", paise / 100.0));
    }
}
