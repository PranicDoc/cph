package com.pranicdoc.cph.common.enums;

/** Where the import of an old case stands. */
public enum CaseImportStatus {
    QUEUED,  // uploaded, not taken by pdfWorker yet
    READING, // pdfWorker has it
    READY,   // read, waiting for the healer to check the values
    SAVED,   // the case was made
    FAILED   // it could not be read
}
