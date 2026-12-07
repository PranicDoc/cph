package com.pranicdoc.cph.healing.service.impl;

import com.pranicdoc.cph.healing.model.HealingCase;
import com.pranicdoc.cph.healing.model.HealingDetails;
import com.pranicdoc.cph.healing.model.SelectedProtocol;
import com.pranicdoc.cph.masterdata.model.ProtocolCatalog;
import com.pranicdoc.cph.masterdata.repository.ProtocolCatalogRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import java.util.stream.Collectors;

/**
 * Turns the protocols picked on a case into what is saved with it. The user decides which protocols are
 * picked; the catalog decides their name, book and page. A case may use the shared protocols and its own
 * healer's. A protocol no longer in the catalog keeps the values saved on the case.
 */
@Component
@RequiredArgsConstructor
public class ProtocolSelectionResolver {

    private static final String ADVANCED_BOOK = "Advanced Pranic Healing";
    private static final String PSYCHOTHERAPY_BOOK = "Pranic Psychotherapy";

    private final ProtocolCatalogRepository catalog;

    /**
     * The picked protocols in their saved form. {@code requested} entries carry a catalog id, or only a
     * name for an older protocol that has none; {@code saved} is the list already on the case.
     */
    public List<SelectedProtocol> resolve(UUID healerId, List<SelectedProtocol> requested, List<SelectedProtocol> saved) {
        List<SelectedProtocol> previous = saved == null ? List.of() : saved;
        Map<UUID, ProtocolCatalog> rows = visibleRows(healerId, requested);
        List<SelectedProtocol> resolved = new ArrayList<>();
        for (SelectedProtocol pick : requested) {
            if (pick.protocolId() == null) {
                resolved.add(unlinked(pick, previous));
                continue;
            }
            ProtocolCatalog row = rows.get(pick.protocolId());
            resolved.add(row != null ? of(row) : unavailable(pick, previous));
        }
        return resolved;
    }

    /** The basic, advanced and psychotherapy page boxes of the case, from the book of each protocol. */
    public void applyPageBoxes(HealingCase healingCase, List<SelectedProtocol> protocols) {
        healingCase.setBasicBookPg(pages(protocols, null));
        healingCase.setAdvancedBookPg(pages(protocols, ADVANCED_BOOK));
        healingCase.setPsychotherapyPg(pages(protocols, PSYCHOTHERAPY_BOOK));
    }

    /**
     * Brings the saved protocols of a case up to date with the catalog.
     *
     * @return whether anything on the case changed
     */
    public boolean refresh(HealingCase healingCase) {
        HealingDetails details = healingCase.getHealingDetails();
        if (details == null || details.getProtocols() == null || details.getProtocols().isEmpty()) return false;
        List<SelectedProtocol> saved = details.getProtocols();
        Map<UUID, ProtocolCatalog> rows = visibleRows(healingCase.getHealerId(), saved);
        List<SelectedProtocol> current = saved.stream()
                .map(entry -> {
                    ProtocolCatalog row = entry.protocolId() == null ? null : rows.get(entry.protocolId());
                    return row == null ? entry : of(row);
                })
                .toList();
        if (current.equals(saved)) return false;
        details.recordProtocols(current, details.getProtocolName());
        applyPageBoxes(healingCase, current);
        return true;
    }

    /**
     * {@link #refresh} for a PDF the user asked for. A case saved before protocols had ids is linked as
     * far as its names allow: a name that matches exactly one catalog protocol gets its id and book.
     */
    public boolean refreshForPdf(HealingCase healingCase) {
        HealingDetails details = healingCase.getHealingDetails();
        if (details == null) return false;
        if (details.getProtocols() != null && !details.getProtocols().isEmpty()) return refresh(healingCase);
        return linkByName(healingCase, details);
    }

    private boolean linkByName(HealingCase healingCase, HealingDetails details) {
        String joined = details.getProtocolName();
        if (joined == null || joined.isBlank()) return false;
        List<ProtocolCatalog> visible = catalog.findByHealerIdIsNullOrHealerId(healingCase.getHealerId());
        List<String> names = matching(visible, joined).size() == 1
                ? List.of(joined.strip())
                : Arrays.stream(joined.split(",")).map(String::strip).filter(name -> !name.isEmpty()).toList();
        // An older book reference holds one book per line, in the order of the names.
        String reference = details.getBookReference() == null ? "" : details.getBookReference();
        List<String> books = reference.isBlank() ? List.of() : Arrays.asList(reference.split("\n", -1));
        boolean booksLineUp = books.size() == names.size();

        List<SelectedProtocol> linked = new ArrayList<>();
        int matched = 0;
        for (int i = 0; i < names.size(); i++) {
            List<ProtocolCatalog> found = matching(visible, names.get(i));
            if (found.size() == 1) {
                linked.add(of(found.get(0)));
                matched++;
            } else {
                String book = booksLineUp && !books.get(i).isBlank() ? books.get(i).strip() : null;
                linked.add(new SelectedProtocol(null, names.get(i), book, null));
            }
        }
        boolean allMatched = matched == names.size();
        // Nothing to gain, or older free text that a list would drop from the PDF: leave the case alone.
        if (matched == 0 || (!allMatched && !reference.isBlank() && !booksLineUp)) return false;
        details.recordProtocols(linked, joined);
        // Page numbers saved with the case stay unless every protocol now has its own.
        if (allMatched) applyPageBoxes(healingCase, linked);
        return true;
    }

    private static List<ProtocolCatalog> matching(List<ProtocolCatalog> rows, String name) {
        return rows.stream().filter(row -> row.getName().strip().equalsIgnoreCase(name.strip())).toList();
    }

    private Map<UUID, ProtocolCatalog> visibleRows(UUID healerId, List<SelectedProtocol> protocols) {
        List<UUID> ids = protocols.stream().map(SelectedProtocol::protocolId).filter(Objects::nonNull).distinct().toList();
        Map<UUID, ProtocolCatalog> rows = new HashMap<>();
        if (ids.isEmpty()) return rows;
        for (ProtocolCatalog row : catalog.findAllById(ids)) {
            if (row.getHealerId() == null || row.getHealerId().equals(healerId)) rows.put(row.getId(), row);
        }
        return rows;
    }

    /**
     * A picked id the catalog does not offer this case. The values saved on the case stay; failing that, a
     * client that also sent the name (an older screen) is saved as it sent it, without the link.
     */
    private static SelectedProtocol unavailable(SelectedProtocol pick, List<SelectedProtocol> previous) {
        return previous.stream()
                .filter(entry -> pick.protocolId().equals(entry.protocolId()))
                .findFirst()
                .orElseGet(() -> {
                    if (pick.protocolName() == null || pick.protocolName().isBlank()) {
                        throw new IllegalArgumentException(
                                "A selected protocol is no longer available. Reload the page and pick it again.");
                    }
                    return new SelectedProtocol(null, pick.protocolName(), pick.bookReference(), pick.pgNo());
                });
    }

    private static SelectedProtocol unlinked(SelectedProtocol pick, List<SelectedProtocol> previous) {
        if (pick.protocolName() == null || pick.protocolName().isBlank()) {
            throw new IllegalArgumentException("A selected protocol has no name");
        }
        return previous.stream()
                .filter(entry -> entry.protocolId() == null
                        && entry.protocolName().strip().equalsIgnoreCase(pick.protocolName().strip()))
                .findFirst()
                .orElse(pick);
    }

    private static SelectedProtocol of(ProtocolCatalog row) {
        return new SelectedProtocol(row.getId(), row.getName(), row.getSourceBook(), row.getPageNumber());
    }

    /** The pages of one box; {@code book == null} is the basic book box, which takes every other book. */
    private static String pages(List<SelectedProtocol> protocols, String book) {
        return protocols.stream()
                .filter(entry -> entry.pgNo() != null && entry.pgNo() > 0)
                .filter(entry -> book != null
                        ? book.equals(entry.bookReference())
                        : !ADVANCED_BOOK.equals(entry.bookReference()) && !PSYCHOTHERAPY_BOOK.equals(entry.bookReference()))
                .map(entry -> String.valueOf(entry.pgNo()))
                .collect(Collectors.joining(","));
    }
}
