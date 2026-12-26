package com.pranicdoc.cph.auth.model;

import com.pranicdoc.cph.common.enums.CertificationLevel;
import com.pranicdoc.cph.common.enums.HealingLevel;
import com.pranicdoc.cph.common.enums.Role;
import com.pranicdoc.cph.common.enums.UiVersion;
import com.pranicdoc.cph.common.model.BaseEntity;
import jakarta.persistence.*;
import lombok.*;
import org.hibernate.annotations.SQLRestriction;
import org.hibernate.envers.Audited;

import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

/**
 * Healer entity — a practitioner. Post-26-03, Healer is the tenant ROOT
 * (not tenant-scoped) — it no longer extends TenantEntity/carries a
 * healer_id column of its own.
 */
@Entity
@Table(name = "healer")
@SQLRestriction("is_deleted = false")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
@Audited
public class Healer extends BaseEntity {

    @Column(name = "full_name", nullable = false)
    private String fullName;

    @Column(name = "email", nullable = false)
    private String email;

    @Column(name = "phone")
    private String phone;

    @Column(name = "password_hash")
    private String passwordHash;

    @Enumerated(EnumType.STRING)
    @Column(name = "auth_provider", nullable = false)
    @Builder.Default
    private AuthProvider authProvider = AuthProvider.LOCAL;

    /**
     * Stores the sub value provided by the Google as the emails may change but this sub wont.
     * NULL means "not linked" — providerUserId != null is the sole source of truth for
     * Google account link state (authProvider is left untouched per 21-google-oauth-linking D-09).
     */
    @Column(name = "provider_user_id")
    private String providerUserId;

    @Enumerated(EnumType.STRING)
    @Column(name = "role", nullable = false, length = 20)
    private Role role;

    @Enumerated(EnumType.STRING)
    @Column(name = "healing_level", length = 20)
    private HealingLevel healingLevel;

    @Column(name = "active", nullable = false)
    @Builder.Default
    private boolean active = true;

    /** The web UI this user chose in the profile menu; follows them across devices. */
    @Enumerated(EnumType.STRING)
    @Column(name = "ui_version", nullable = false, length = 10)
    @Builder.Default
    private UiVersion uiVersion = UiVersion.CLASSIC;

    /** Opt-in: send every newly generated case PDF to the linked instructor for review without asking. */
    @Column(name = "auto_submit_for_review", nullable = false)
    @Builder.Default
    private boolean autoSubmitForReview = false;

    /** Whether they get the "what's new" email of a release; they turn it off in Profile. */
    @Column(name = "release_emails", nullable = false)
    @Builder.Default
    private boolean releaseEmails = true;

    /** How many times the healer has changed their full name since registering; never resets. */
    @Column(name = "name_change_count", nullable = false)
    private int nameChangeCount;

    /**
     * When the password was last changed or reset; null if never. Sign-in tokens issued in an earlier second
     * are no longer accepted, so a password change ends the account's other sessions.
     */
    @Column(name = "credentials_changed_at")
    private Instant credentialsChangedAt;

    /** The certification the healer works towards; null until they answer the question at sign-in. */
    @Enumerated(EnumType.STRING)
    @Column(name = "certification_level", length = 10)
    private CertificationLevel certificationLevel;

    /** Closed cases of each type the certification takes; null like the level until answered. */
    @Column(name = "certification_basic")
    private Integer certificationBasic;

    @Column(name = "certification_advanced")
    private Integer certificationAdvanced;

    @Column(name = "certification_psychotherapy")
    private Integer certificationPsychotherapy;

    /** Only cases closed on or after this day count; null counts them all. */
    @Column(name = "certification_from")
    private LocalDate certificationFrom;

    /** Credits the n-th name change costs: the first is free, then 25 doubling each time, capped at int max. */
    public static int nameChangeCost(int n) {
        return n <= 1 ? 0 : (int) Math.min(Integer.MAX_VALUE, 25L << Math.min(n - 2, 32));
    }

    public int nextNameChangeCost() {
        return nameChangeCost(nameChangeCount + 1);
    }

    enum AuthProvider{
        LOCAL, GOOGLE
    }
}
