package com.pranicdoc.cph.healing.caseimport;

/**
 * One value read from the sheet. {@code field} is a dotted name such as {@code patient.contact} or
 * {@code session.3.date}; dates are ISO, ticks are {@code yes} / {@code no}.
 *
 * @param sure CLEAR, UNSURE (the healer must look at it), EMPTY, or CHECKED once the healer has
 * @param box  where it sits on the page; null for a value the sheet has no box for
 */
public record ReadValue(String field, String value, Sure sure, Box box) {

    public enum Sure { CLEAR, UNSURE, EMPTY, CHECKED }

    /** A box as fractions of the page, from its top left corner. {@code page} counts from 1. */
    public record Box(int page, double x, double y, double w, double h) {
    }

    ReadValue checkedAs(String newValue) {
        return new ReadValue(field, newValue, Sure.CHECKED, box);
    }
}
