package com.pranicdoc.cph.common.exception;

/**
 * Thrown when a PDF is asked for while the case's previous PDF is still being made. Answered with 409, so the
 * healer sees why nothing new was queued instead of a generic error.
 */
public class PdfAlreadyInProgressException extends RuntimeException {

    public PdfAlreadyInProgressException() {
        super("A PDF for this case is already being made. It will be ready in a moment.");
    }
}
