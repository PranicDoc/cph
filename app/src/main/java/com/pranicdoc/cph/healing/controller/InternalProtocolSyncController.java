package com.pranicdoc.cph.healing.controller;

import com.pranicdoc.cph.healing.service.impl.ProtocolSyncSweeper;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * Machine-to-machine trigger for the protocol sync sweep, for hosts where the in-process cron is off.
 * Authentication is done before this controller by InternalApiKeyFilter.
 */
@RestController
@RequestMapping("/api/v1/internal/protocol-sync")
public class InternalProtocolSyncController {

    private final ProtocolSyncSweeper sweeper;

    public InternalProtocolSyncController(ProtocolSyncSweeper sweeper) {
        this.sweeper = sweeper;
    }

    @PostMapping("/sweep")
    public ResponseEntity<ProtocolSyncSweeper.Result> sweep() {
        return ResponseEntity.ok(sweeper.sweep());
    }
}
