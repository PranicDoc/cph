package com.pranicdoc.cph.healing.caseimport;

import static org.mockito.ArgumentMatchers.argThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

class CaseImportControllerTest {

    private final CaseImportService service = mock(CaseImportService.class);
    private final MockMvc mvc = MockMvcBuilders.standaloneSetup(new CaseImportController(service)).build();

    @Test
    void anUploadNeedsOnlyTheFile() throws Exception {
        mvc.perform(multipart("/api/v1/case-imports")
                        .file(new MockMultipartFile("file", "old.pdf", "application/pdf", "%PDF-".getBytes())))
                .andExpect(status().isAccepted());
        verify(service).submit(argThat(file -> "old.pdf".equals(file.getOriginalFilename())));
    }
}
