package com.pranicdoc.cph.healing.dto;

import java.time.Instant;

/**
 * A feedback link for the healer to send from their own phone. {@code whatsappNumber} is the
 * patient's number in E.164 form, null when the stored contact is not a valid phone number.
 */
public record FeedbackLinkResponse(String url, String message, String whatsappNumber, Instant expiresAt) {}
