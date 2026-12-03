package com.pranicdoc.cph.healing.model;

import com.pranicdoc.cph.common.model.TenantEntity;
import jakarta.persistence.*;
import lombok.*;
import org.hibernate.annotations.SQLRestriction;
import org.hibernate.envers.Audited;

import java.time.LocalDate;
import java.util.UUID;

@Entity
@Table(name = "healer_protocol_understanding")
@SQLRestriction("is_deleted = false")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
@Audited
public class HealerProtocolUnderstanding extends TenantEntity {

    @Column(name = "healing_case_id", nullable = false, unique = true)
    private UUID healingCaseId;

    // healerId is inherited from TenantEntity (post-26-03: maps the same healer_id column)

    @Column(name = "completion_date")
    private LocalDate completionDate;

    @Column(name = "protocol_name", columnDefinition = "TEXT")
    private String protocolName;

    @Column(name = "cleansing_colors_json", columnDefinition = "TEXT")
    private String cleansingColorsJson;

    @Column(name = "energising_colors_json", columnDefinition = "TEXT")
    private String energisingColorsJson;

    @Column(name = "chakra_readings_json", columnDefinition = "TEXT")
    private String chakraReadingsJson;

    @Column(name = "chakra_reasons_json", columnDefinition = "TEXT")
    private String chakraReasonsJson;
}
