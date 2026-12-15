package com.pranicdoc.cph.healing.pdfjob;

/**
 * pdfWorker refused the job itself (400, 401, any other 4xx), or cph is not set up to reach it. Another try
 * gets the same answer, so the job fails at once.
 */
public class NonRetryableDispatchException extends RuntimeException {
    public NonRetryableDispatchException(String message) {
        super(message);
    }

    public NonRetryableDispatchException(String message, Throwable cause) {
        super(message, cause);
    }
}
