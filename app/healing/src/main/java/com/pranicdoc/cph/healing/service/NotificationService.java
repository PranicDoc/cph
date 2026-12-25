package com.pranicdoc.cph.healing.service;

import com.pranicdoc.cph.healing.dto.FeedbackLinkResponse;
import com.pranicdoc.cph.healing.model.HealingSession;

public interface NotificationService {
    void sendFinalFeedbackNotification(HealingSession healingSession);
    void sendFeedbackNotification(HealingSession healingSession, boolean isFinal);

    /** A working feedback link for the healer to send themselves; nothing is sent from here. */
    FeedbackLinkResponse shareableFeedbackLink(HealingSession healingSession, boolean isFinal);
}
