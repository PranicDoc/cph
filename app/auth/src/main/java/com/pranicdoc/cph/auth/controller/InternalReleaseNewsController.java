package com.pranicdoc.cph.auth.controller;

import com.pranicdoc.cph.auth.dto.ReleaseNewsRequest;
import com.pranicdoc.cph.auth.model.Healer;
import com.pranicdoc.cph.auth.service.impl.ReleaseNewsMailer;
import io.swagger.v3.oas.annotations.Hidden;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.Map;

/**
 * The Deploy workflow asks for the release email here, when its "mail healers" box was ticked. Its own key
 * is the only way in (ReleaseNewsSecurityConfig). The answer is a count: the workflow's log is public, so
 * no healer's name or address may leave the app.
 */
@Hidden
@RestController
@RequestMapping("/api/v1/internal/release-news")
@RequiredArgsConstructor
public class InternalReleaseNewsController {

    private final ReleaseNewsMailer mailer;

    @PostMapping
    public ResponseEntity<Map<String, Integer>> mailHealers(@Valid @RequestBody ReleaseNewsRequest request) {
        List<Healer> recipients = mailer.recipients();
        mailer.send(recipients, request.notes());
        return ResponseEntity.accepted().body(Map.of("recipients", recipients.size()));
    }
}
