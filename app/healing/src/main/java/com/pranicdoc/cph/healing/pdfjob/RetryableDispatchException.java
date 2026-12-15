package com.pranicdoc.cph.healing.pdfjob;

/** pdfWorker could not take the job this time (network error, 5xx, or 429 busy). Worth another try. */
public class RetryableDispatchException extends RuntimeException {
    public RetryableDispatchException(String message, Throwable cause) {
        super(message, cause);
    }
}
