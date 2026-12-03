package com.pranicdoc.cph.healing.service;

import com.pranicdoc.cph.healing.model.HealingCase;
import com.pranicdoc.cph.healing.model.HealingDetails;
import com.pranicdoc.cph.healing.model.SelectedProtocol;
import com.pranicdoc.cph.healing.service.impl.ProtocolSelectionResolver;
import com.pranicdoc.cph.masterdata.model.ProtocolCatalog;
import com.pranicdoc.cph.masterdata.repository.ProtocolCatalogRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.stream.StreamSupport;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class ProtocolSelectionResolverTest {

    private static final String BASIC = "The Ancient Science and Art of Pranic Healing";
    private static final String ADVANCED = "Advanced Pranic Healing";

    private final UUID healer = UUID.randomUUID();
    private final List<ProtocolCatalog> rows = new ArrayList<>();
    private final ProtocolCatalogRepository catalog = mock(ProtocolCatalogRepository.class);
    private final ProtocolSelectionResolver resolver = new ProtocolSelectionResolver(catalog);

    @BeforeEach
    void catalogAnswersFromRows() {
        when(catalog.findAllById(any())).thenAnswer(call -> {
            Iterable<UUID> ids = call.getArgument(0);
            var wanted = StreamSupport.stream(ids.spliterator(), false).toList();
            return rows.stream().filter(row -> wanted.contains(row.getId())).toList();
        });
        when(catalog.findByHealerIdIsNullOrHealerId(healer)).thenAnswer(call -> rows.stream()
                .filter(row -> row.getHealerId() == null || row.getHealerId().equals(healer)).toList());
    }

    private ProtocolCatalog row(String name, String book, int page, UUID owner) {
        var row = ProtocolCatalog.builder().name(name).sourceBook(book).pageNumber(page).healerId(owner).build();
        row.setId(UUID.randomUUID());
        rows.add(row);
        return row;
    }

    private static SelectedProtocol byId(UUID id) {
        return new SelectedProtocol(id, null, null, null);
    }

    private HealingCase caseWith(String protocolName, String bookReference, List<SelectedProtocol> saved) {
        var details = new HealingDetails();
        details.setProtocolName(protocolName);
        details.setBookReference(bookReference);
        details.setProtocols(saved);
        var healingCase = HealingCase.builder().build();
        healingCase.setHealerId(healer);
        healingCase.setHealingDetails(details);
        return healingCase;
    }

    @Test
    void anIdBringsItsNameBookAndPageFromTheCatalog() {
        var headache = row("Headache", ADVANCED, 90, null);

        var resolved = resolver.resolve(healer, List.of(byId(headache.getId())), null);

        assertThat(resolved).containsExactly(new SelectedProtocol(headache.getId(), "Headache", ADVANCED, 90));
    }

    @Test
    void whatTheClientSendsBesideAnIdIsIgnored() {
        var headache = row("Headache", ADVANCED, 90, null);

        var resolved = resolver.resolve(healer,
                List.of(new SelectedProtocol(headache.getId(), "Stale", "Old book", 1)), null);

        assertThat(resolved).containsExactly(new SelectedProtocol(headache.getId(), "Headache", ADVANCED, 90));
    }

    @Test
    void anotherHealersProtocolIsRefused() {
        var theirs = row("Secret", BASIC, 5, UUID.randomUUID());

        assertThatThrownBy(() -> resolver.resolve(healer, List.of(byId(theirs.getId())), null))
                .isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void aProtocolRemovedFromTheCatalogKeepsItsSavedValues() {
        var gone = new SelectedProtocol(UUID.randomUUID(), "Headache", ADVANCED, 90);

        var resolved = resolver.resolve(healer, List.of(byId(gone.protocolId())), List.of(gone));

        assertThat(resolved).containsExactly(gone);
    }

    @Test
    void anOlderUnlinkedProtocolIsKeptAsItWas() {
        var saved = new SelectedProtocol(null, "Old technique", "Notes", 3);

        var resolved = resolver.resolve(healer,
                List.of(new SelectedProtocol(null, "Old technique", null, null)), List.of(saved));

        assertThat(resolved).containsExactly(saved);
    }

    @Test
    void anEntryWithNeitherIdNorNameIsRefused() {
        assertThatThrownBy(() -> resolver.resolve(healer, List.of(byId(null)), null))
                .isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void thePageBoxesFollowTheBookOfEachProtocol() {
        var healingCase = caseWith("", null, new ArrayList<>());
        healingCase.setBasicBookPg("stale");

        resolver.applyPageBoxes(healingCase, List.of(
                new SelectedProtocol(UUID.randomUUID(), "A", ADVANCED, 90),
                new SelectedProtocol(UUID.randomUUID(), "B", BASIC, 12),
                new SelectedProtocol(UUID.randomUUID(), "C", "Some other book", 7),
                new SelectedProtocol(UUID.randomUUID(), "D", "Pranic Psychotherapy", 44),
                new SelectedProtocol(null, "E", null, null)));

        assertThat(healingCase.getBasicBookPg()).isEqualTo("12,7");
        assertThat(healingCase.getAdvancedBookPg()).isEqualTo("90");
        assertThat(healingCase.getPsychotherapyPg()).isEqualTo("44");
    }

    @Test
    void refreshingBringsASavedListUpToDate() {
        var headache = row("Migraine", ADVANCED, 95, null);
        var healingCase = caseWith("Headache", null,
                new ArrayList<>(List.of(new SelectedProtocol(headache.getId(), "Headache", ADVANCED, 90))));

        assertThat(resolver.refresh(healingCase)).isTrue();

        assertThat(healingCase.getHealingDetails().getProtocolName()).isEqualTo("Migraine");
        assertThat(healingCase.getAdvancedBookPg()).isEqualTo("95");
        assertThat(resolver.refresh(healingCase)).isFalse();
    }

    @Test
    void anOlderCaseGetsTheBookOfANameThatMatchesExactlyOneProtocol() {
        var headache = row("Headache", ADVANCED, 90, null);
        row("Fever", ADVANCED, 20, null);
        row("Fever", BASIC, 30, null);
        var healingCase = caseWith("headache, Fever", null, null);
        healingCase.setBasicBookPg("30");

        assertThat(resolver.refreshForPdf(healingCase)).isTrue();

        assertThat(healingCase.getHealingDetails().getProtocols()).containsExactly(
                new SelectedProtocol(headache.getId(), "Headache", ADVANCED, 90),
                new SelectedProtocol(null, "Fever", null, null));
        // Not every name is linked, so the page boxes saved with the case stay.
        assertThat(healingCase.getBasicBookPg()).isEqualTo("30");
    }

    @Test
    void anOlderCaseWithNoMatchingNameIsLeftAlone() {
        var healingCase = caseWith("Pain, lower back", null, null);

        assertThat(resolver.refreshForPdf(healingCase)).isFalse();

        assertThat(healingCase.getHealingDetails().getProtocols()).isNull();
        assertThat(healingCase.getHealingDetails().getProtocolName()).isEqualTo("Pain, lower back");
    }

    @Test
    void aSingleNameContainingACommaIsMatchedWhole() {
        var pain = row("Pain, lower back", BASIC, 8, null);
        var healingCase = caseWith("Pain, lower back", null, null);

        resolver.refreshForPdf(healingCase);

        assertThat(healingCase.getHealingDetails().getProtocols())
                .containsExactly(new SelectedProtocol(pain.getId(), "Pain, lower back", BASIC, 8));
        assertThat(healingCase.getBasicBookPg()).isEqualTo("8");
    }
}
