package com.pranicdoc.cph.healing.model;

import com.fasterxml.jackson.annotation.JsonBackReference;
import com.fasterxml.jackson.annotation.JsonManagedReference;
import com.pranicdoc.cph.common.model.BaseEntity;
import jakarta.persistence.*;
import lombok.*;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.annotations.SQLRestriction;
import org.hibernate.type.SqlTypes;
import org.hibernate.envers.Audited;

import java.util.ArrayList;
import java.util.List;
import java.util.Objects;
import java.util.stream.Collectors;

@Entity
@Table(name = "healing_details")
@SQLRestriction("is_deleted = false")
@Getter
@Setter
@NoArgsConstructor
@Audited
public class HealingDetails extends BaseEntity {
    @JsonBackReference
    @OneToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "healing_case_id", nullable = false, unique = true)
    private HealingCase healingCase;

    @Column(name = "protocol_name", columnDefinition = "TEXT")
    private String protocolName;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "protocols") // jsonb in Postgres (V65)
    private List<SelectedProtocol> protocols = new ArrayList<>(); // null on cases saved before the list

    @Column(name = "book_reference")
    private String bookReference;

    @Column(name = "detailed_protocol", columnDefinition = "TEXT")
    private String detailedProtocol;

    @OneToMany(mappedBy = "healingDetails", cascade = CascadeType.ALL, orphanRemoval = true)
    @JsonManagedReference
    private List<TreatmentStep> treatmentSteps = new ArrayList<>();

    /**
     * Records the protocols picked in a save; the joined name follows the list. {@code null} comes from
     * a form that does not send the list (the patient's health form): the list then stays as long as
     * the names are unchanged.
     */
    public void recordProtocols(List<SelectedProtocol> picked, String previousName) {
        if (picked == null) {
            if (!Objects.equals(previousName, protocolName)) protocols = new ArrayList<>();
            return;
        }
        protocols = new ArrayList<>(picked);
        if (!protocols.isEmpty()) {
            protocolName = protocols.stream()
                    .map(protocol -> protocol.protocolName().strip())
                    .collect(Collectors.joining(", "));
        } else if (protocolName == null) {
            protocolName = "";
        }
    }
}
