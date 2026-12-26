package com.pranicdoc.cph.auth.controller;

import com.pranicdoc.cph.auth.model.Healer;
import com.pranicdoc.cph.auth.service.impl.ReleaseNewsMailer;
import com.pranicdoc.cph.common.security.InternalApiKeyFilter;
import com.pranicdoc.cph.support.TestRedisConfig;
import com.pranicdoc.storage.service.StorageService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.test.annotation.DirtiesContext;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.json.JsonCompareMode;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;

import java.util.List;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** The release email endpoint through the real security filters: its own key opens it, and only it. */
@SpringBootTest(properties = {"app.release-news.key=release-key", "app.internal.api-key=shared-key"})
@AutoConfigureMockMvc
@Import(TestRedisConfig.class)
@ActiveProfiles("test")
@DirtiesContext // its own properties: no other class can reuse the context, so free it
class InternalReleaseNewsHttpTest {

    private static final String PATH = "/api/v1/internal/release-news";
    private static final String NOTES = "{\"notes\":[\"Track your certification\"]}";

    @MockitoBean private ReleaseNewsMailer mailer;
    @MockitoBean private StorageService storageService;

    @Autowired private MockMvc mvc;

    @Test
    void mailsTheHealers_andAnswersWithACountOnly() throws Exception {
        List<Healer> two = List.of(healer("asha@example.com"), healer("ravi@example.com"));
        when(mailer.recipients()).thenReturn(two);

        call(PATH, "release-key", NOTES).andExpect(status().isAccepted())
                .andExpect(content().json("{\"recipients\":2}", JsonCompareMode.STRICT));

        verify(mailer).send(two, List.of("Track your certification"));
    }

    @Test
    void refusesEveryOtherKey_andOpensNothingElse() throws Exception {
        call(PATH, "shared-key", NOTES).andExpect(status().isUnauthorized());
        mvc.perform(post(PATH).contentType(MediaType.APPLICATION_JSON).content(NOTES)).andExpect(status().isUnauthorized());
        call("/api/v1/internal/notifications/sweep", "release-key", "").andExpect(status().isUnauthorized());

        verify(mailer, never()).send(any(), any());
    }

    @Test
    void refusesAnEmptyMail() throws Exception {
        call(PATH, "release-key", "{\"notes\":[]}").andExpect(status().isBadRequest());
        call(PATH, "release-key", "{\"notes\":[\" \"]}").andExpect(status().isBadRequest());

        verify(mailer, never()).send(any(), any());
    }

    private ResultActions call(String path, String key, String body) throws Exception {
        return mvc.perform(post(path).header(InternalApiKeyFilter.HEADER, key)
                .contentType(MediaType.APPLICATION_JSON).content(body));
    }

    private static Healer healer(String email) {
        return Healer.builder().fullName("H").email(email).build();
    }
}
