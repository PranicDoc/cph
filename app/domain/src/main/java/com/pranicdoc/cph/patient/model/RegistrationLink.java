package com.pranicdoc.cph.patient.model;

import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.time.Instant;
import java.util.UUID;

@NoArgsConstructor
@Data
@Entity
public class RegistrationLink {
    @Id
    private String uuid;
    private Instant expiresAt;
    /** The healer who made the link; null on links made before this was recorded. */
    private UUID healerId;
    /** The patient who last registered through the link; null until someone registers. */
    private UUID registeredPatientId;
    /**
     * True on links made since registrations are recorded: such a link opens a case only for its registered patient.
     * Null on links made by an earlier version, which have no registration recorded.
     */
    private Boolean recordsRegistration;
    @Enumerated(EnumType.STRING)
    private Status status;
    public enum Status {
        ACTIVE, IN_PROGRESS, USED
    }
}
