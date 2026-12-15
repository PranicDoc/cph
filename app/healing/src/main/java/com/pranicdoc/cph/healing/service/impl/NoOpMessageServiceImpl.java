package com.pranicdoc.cph.healing.service.impl;

import com.pranicdoc.cph.healing.service.MessageService;
import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.autoconfigure.condition.ConditionalOnExpression;
import org.springframework.stereotype.Service;

import java.util.UUID;

@Service
@Slf4j
/**
 * Nothing to publish: with transport {@code db} pdfWorker polls pdf_job, and with {@code rest} cph sends the
 * job itself after the commit (PdfJobDispatcher).
 */
@ConditionalOnExpression("'${app.pdf-jobs.transport:db}' != 'kafka'")
public class NoOpMessageServiceImpl implements MessageService {
    @Override
    public void publish(String pdfJob, UUID healingCaseId) {
        log.debug("Using NOOP message service");
    }
}
