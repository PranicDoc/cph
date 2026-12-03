package com.pranicdoc.cph.healing.model;

import com.pranicdoc.cph.healing.mapper.CphCaseMapper;
import org.junit.jupiter.api.Test;
import org.mapstruct.factory.Mappers;

import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

class HealingDetailsProtocolsTest {

    private static final SelectedProtocol HEADACHE =
            new SelectedProtocol(UUID.randomUUID(), "Headache", "Advanced Pranic Healing", 90);
    private static final SelectedProtocol BACK = new SelectedProtocol(null, "Pain, lower back", null, null);

    private static HealingDetails details(String name, List<SelectedProtocol> protocols) {
        var details = new HealingDetails();
        details.setProtocolName(name);
        details.setProtocols(protocols);
        return details;
    }

    @Test
    void theNameFollowsThePickedList() {
        var details = details("stale", null);

        details.recordProtocols(List.of(HEADACHE, BACK), null);

        assertThat(details.getProtocols()).containsExactly(HEADACHE, BACK);
        assertThat(details.getProtocolName()).isEqualTo("Headache, Pain, lower back");
    }

    @Test
    void anEmptyListClearsTheProtocols() {
        var details = details("", List.of(HEADACHE));

        details.recordProtocols(List.of(), "Headache");

        assertThat(details.getProtocols()).isEmpty();
    }

    @Test
    void aSaveWithoutAListKeepsItOnlyWhileTheNamesAreUnchanged() {
        var unchanged = details("Headache", List.of(HEADACHE));
        unchanged.recordProtocols(null, "Headache");
        assertThat(unchanged.getProtocols()).containsExactly(HEADACHE);

        var changed = details("Fever", List.of(HEADACHE));
        changed.recordProtocols(null, "Headache");
        assertThat(changed.getProtocols()).isEmpty();
    }

    @Test
    void thePdfSnapshotCarriesEachProtocolWithItsBookAndPage() {
        var mapper = Mappers.getMapper(CphCaseMapper.class);

        var snapshot = mapper.toHealingDetailsSnapshot(details("Headache", List.of(HEADACHE)));

        assertThat(snapshot.protocols()).singleElement().satisfies(protocol -> {
            assertThat(protocol.protocolName()).isEqualTo("Headache");
            assertThat(protocol.bookReference()).isEqualTo("Advanced Pranic Healing");
            assertThat(protocol.pgNo()).isEqualTo(90);
        });
    }
}
