package com.pranicdoc.cph.healing.service.impl;

import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.Optional;
import java.util.Set;

/**
 * The kinds of file a lab finding may be: a PDF or a photo / scan. Recognised from the file's first bytes, never
 * from the name or type the client sent, so a stored file is always served as what it really is.
 */
enum LabFindingType {
    PDF("application/pdf", ".pdf"),
    JPEG("image/jpeg", ".jpg"),
    PNG("image/png", ".png"),
    GIF("image/gif", ".gif"),
    WEBP("image/webp", ".webp"),
    HEIC("image/heic", ".heic"),
    HEIF("image/heif", ".heif"),
    TIFF("image/tiff", ".tif"),
    BMP("image/bmp", ".bmp"),
    AVIF("image/avif", ".avif");

    /** For messages: the kinds kept, in the words a user knows. */
    static final String NAMES = "JPEG, PNG, GIF, WebP, HEIC, TIFF, BMP or AVIF";

    /** iPhone photos (HEIC) and other HEIF images: an ISO media file whose brand names the image kind. */
    private static final Set<String> HEIC_BRANDS = Set.of("heic", "heix", "hevc", "hevx", "heim", "heis", "hevm", "hevs");
    private static final Set<String> HEIF_BRANDS = Set.of("mif1", "msf1");
    private static final Set<String> AVIF_BRANDS = Set.of("avif", "avis");
    /** Some PDF writers put a few bytes before the header; readers accept it within the first 1 KB. */
    private static final int PDF_HEADER_WINDOW = 1024;

    final String contentType;
    final String extension;

    LabFindingType(String contentType, String extension) {
        this.contentType = contentType;
        this.extension = extension;
    }

    static Optional<LabFindingType> of(byte[] bytes) {
        if (bytes == null || bytes.length < 4) return Optional.empty();
        if (startsWith(bytes, 0, 0xFF, 0xD8, 0xFF)) return Optional.of(JPEG);
        if (startsWith(bytes, 0, 0x89, 'P', 'N', 'G', 0x0D, 0x0A, 0x1A, 0x0A)) return Optional.of(PNG);
        if (ascii(bytes, 0, 6).equals("GIF87a") || ascii(bytes, 0, 6).equals("GIF89a")) return Optional.of(GIF);
        if (ascii(bytes, 0, 4).equals("RIFF") && ascii(bytes, 8, 4).equals("WEBP")) return Optional.of(WEBP);
        if (ascii(bytes, 4, 4).equals("ftyp")) {
            String brand = ascii(bytes, 8, 4);
            if (HEIC_BRANDS.contains(brand)) return Optional.of(HEIC);
            if (HEIF_BRANDS.contains(brand)) return Optional.of(HEIF);
            if (AVIF_BRANDS.contains(brand)) return Optional.of(AVIF);
        }
        if (startsWith(bytes, 0, 'I', 'I', 0x2A, 0x00) || startsWith(bytes, 0, 'M', 'M', 0x00, 0x2A)) {
            return Optional.of(TIFF);
        }
        // "BM", then the file size, then four reserved bytes that are always zero.
        if (startsWith(bytes, 0, 'B', 'M') && startsWith(bytes, 6, 0, 0, 0, 0)) return Optional.of(BMP);
        if (hasPdfHeader(bytes)) return Optional.of(PDF);
        return Optional.empty();
    }

    private static boolean hasPdfHeader(byte[] bytes) {
        byte[] header = "%PDF-".getBytes(StandardCharsets.US_ASCII);
        int last = Math.min(bytes.length, PDF_HEADER_WINDOW) - header.length;
        for (int i = 0; i <= last; i++) {
            if (Arrays.equals(bytes, i, i + header.length, header, 0, header.length)) return true;
        }
        return false;
    }

    private static boolean startsWith(byte[] bytes, int offset, int... expected) {
        if (bytes.length < offset + expected.length) return false;
        for (int i = 0; i < expected.length; i++) {
            if ((bytes[offset + i] & 0xFF) != expected[i]) return false;
        }
        return true;
    }

    private static String ascii(byte[] bytes, int offset, int length) {
        if (bytes.length < offset + length) return "";
        return new String(bytes, offset, length, StandardCharsets.US_ASCII);
    }
}
