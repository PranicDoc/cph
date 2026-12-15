package com.pranicdoc.cph.common.exception;

/**
 * A service this request depends on cannot take it right now (answered as 503). The caller may try again later;
 * nothing was left half done.
 */
public class ServiceUnavailableException extends RuntimeException {
    public ServiceUnavailableException(String message) {
        super(message);
    }

    public ServiceUnavailableException(String message, Throwable cause) {
        super(message, cause);
    }
}
