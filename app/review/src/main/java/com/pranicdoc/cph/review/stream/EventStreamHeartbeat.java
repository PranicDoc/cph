package com.pranicdoc.cph.review.stream;

import lombok.RequiredArgsConstructor;
import org.springframework.scheduling.annotation.Async;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/** Sends the keep-alive of the open review streams every 25 s, on a thread no other job can hold up. */
@Component
@RequiredArgsConstructor
public class EventStreamHeartbeat {

    private final EventStreamRegistry streams;

    @Async("reviewHeartbeatExecutor")
    @Scheduled(fixedRate = 25000)
    public void beat() {
        streams.heartbeat();
    }
}
