package com.pranicdoc.cph.common.exception;

import jakarta.validation.ConstraintViolation;
import org.springframework.validation.FieldError;
import org.springframework.validation.ObjectError;

import java.util.List;
import java.util.Map;

/**
 * Turns bean-validation failures into sentences a person can act on. A rule with its own
 * {@code message} keeps it; a rule left on Jakarta's default ("must not be blank") gets a
 * sentence that names the field ("First name is required").
 */
final class ValidationMessages {

    private static final int SUMMARY_LIMIT = 3;

    private ValidationMessages() {
    }

    /** The message for one field, named by its label. */
    static String forField(FieldError error) {
        String label = label(error.getField());
        if (hasCustomMessage(error)) {
            return error.getDefaultMessage();
        }
        Map<String, Object> attributes = attributes(error);
        String code = error.getCode() == null ? "" : error.getCode();
        return switch (code) {
            case "NotBlank", "NotNull", "NotEmpty" -> label + " is required";
            case "Size" -> sizeMessage(label, attributes, error.getRejectedValue());
            case "Email" -> label + " must be a valid email address";
            case "Min", "DecimalMin" -> label + " must be at least " + attributes.get("value");
            case "Max", "DecimalMax" -> label + " can be at most " + attributes.get("value");
            case "Positive" -> label + " must be more than 0";
            case "PositiveOrZero" -> label + " must be 0 or more";
            case "Past" -> label + " must be a date in the past";
            case "PastOrPresent" -> label + " can't be a future date";
            case "Future" -> label + " must be a date in the future";
            case "Pattern" -> label + " isn't in the right format";
            default -> label + " " + (error.getDefaultMessage() == null ? "is not valid" : error.getDefaultMessage());
        };
    }

    /** A rule on the whole request, such as a check across two fields. */
    static String forObject(ObjectError error) {
        return error.getDefaultMessage() == null ? "The request is not valid" : error.getDefaultMessage();
    }

    /** One message when one thing is wrong; otherwise the first few, so a toast stays short. */
    static String summary(List<String> messages) {
        if (messages.isEmpty()) {
            return "Some details are not valid";
        }
        if (messages.size() == 1) {
            return messages.get(0);
        }
        List<String> shown = messages.subList(0, Math.min(SUMMARY_LIMIT, messages.size()));
        String text = "Please fix " + messages.size() + " fields: " + String.join("; ", shown);
        int rest = messages.size() - shown.size();
        return rest > 0 ? text + " and " + rest + " more" : text;
    }

    /** "patient.medicalHistory.heightCm" or "items[2].firstName" becomes "Height cm" or "First name". */
    static String label(String fieldPath) {
        String leaf = fieldPath;
        int dot = leaf.lastIndexOf('.');
        if (dot >= 0) {
            leaf = leaf.substring(dot + 1);
        }
        leaf = leaf.replaceAll("\\[\\d*]", "");
        String spaced = leaf.replaceAll("([a-z0-9])([A-Z])", "$1 $2").replace('_', ' ').trim().toLowerCase();
        if (spaced.isEmpty()) {
            return "This field";
        }
        return Character.toUpperCase(spaced.charAt(0)) + spaced.substring(1);
    }

    private static String sizeMessage(String label, Map<String, Object> attributes, Object rejected) {
        Object min = attributes.get("min");
        Object max = attributes.get("max");
        boolean noMin = min == null || Integer.valueOf(0).equals(min);
        boolean noMax = max == null || Integer.valueOf(Integer.MAX_VALUE).equals(max);
        boolean text = rejected == null || rejected instanceof CharSequence;
        String unit = text ? " characters" : " items";
        if (noMin && !noMax) {
            return label + " can be at most " + max + unit;
        }
        if (noMax && !noMin) {
            return label + " must have at least " + min + unit;
        }
        return label + " must be between " + min + " and " + max + unit;
    }

    private static boolean hasCustomMessage(FieldError error) {
        if (!error.contains(ConstraintViolation.class)) {
            return false;
        }
        ConstraintViolation<?> violation = error.unwrap(ConstraintViolation.class);
        String template = violation.getMessageTemplate();
        return template != null && !(template.startsWith("{jakarta.validation.constraints.")
                || template.startsWith("{org.hibernate.validator.constraints."));
    }

    private static Map<String, Object> attributes(FieldError error) {
        if (!error.contains(ConstraintViolation.class)) {
            return Map.of();
        }
        ConstraintViolation<?> violation = error.unwrap(ConstraintViolation.class);
        return violation.getConstraintDescriptor().getAttributes();
    }
}
