package com.pranicdoc.cph.healing.service.impl;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.pranicdoc.common.dto.ChakraReadingSummarySnapshot;
import com.pranicdoc.common.dto.ColorUsedSnapshot;
import com.pranicdoc.cph.common.audit.Auditable;
import com.pranicdoc.cph.common.enums.CaseStatus;
import com.pranicdoc.cph.common.enums.ColorUsageType;
import com.pranicdoc.cph.common.enums.ScanType;
import com.pranicdoc.cph.common.exception.CaseLockedException;
import com.pranicdoc.cph.common.exception.ResourceNotFoundException;
import com.pranicdoc.cph.healing.dto.HealerProtocolUnderstandingRequest;
import com.pranicdoc.cph.healing.dto.HealerProtocolUnderstandingRequest.ChakraColorSelection;
import com.pranicdoc.cph.healing.dto.HealerProtocolUnderstandingRequest.ColorSelection;
import com.pranicdoc.cph.healing.dto.UsualPicksResponse;
import com.pranicdoc.cph.healing.dto.UsualPicksResponse.Pick;
import com.pranicdoc.cph.healing.dto.UsualPicksResponse.Picks;
import com.pranicdoc.cph.healing.model.*;
import com.pranicdoc.cph.healing.repository.CaseRepository;
import com.pranicdoc.cph.healing.repository.HealerProtocolUnderstandingRepository;
import com.pranicdoc.cph.healing.repository.SessionRepository;
import com.pranicdoc.cph.masterdata.model.ChakraCatalog;
import com.pranicdoc.cph.masterdata.model.PranaColorCatalog;
import com.pranicdoc.cph.masterdata.model.ProtocolCatalog;
import com.pranicdoc.cph.masterdata.model.ProtocolChakra;
import com.pranicdoc.cph.masterdata.model.ProtocolChakraColor;
import com.pranicdoc.cph.masterdata.repository.ChakraCatalogRepository;
import com.pranicdoc.cph.masterdata.repository.PranaColorCatalogRepository;
import com.pranicdoc.cph.masterdata.repository.ProtocolCatalogRepository;
import com.pranicdoc.cph.masterdata.repository.ProtocolChakraColorRepository;
import com.pranicdoc.cph.masterdata.repository.ProtocolChakraRepository;
import com.pranicdoc.cph.common.security.RecordAccess;
import com.pranicdoc.cph.common.security.SecurityContextUtil;
import com.pranicdoc.cph.review.service.ReviewDismissalService;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.PageRequest;
import org.springframework.security.access.AccessDeniedException;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.util.*;
import java.util.function.Function;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
@Slf4j
public class HealerProtocolUnderstandingService {

    private final CaseRepository caseRepository;
    private final HealerProtocolUnderstandingRepository hpuRepository;
    private final PranaColorCatalogRepository pranaColorCatalogRepository;
    private final SessionRepository sessionRepository;
    private final ProtocolCatalogRepository protocolCatalogRepository;
    private final ProtocolChakraRepository protocolChakraRepository;
    private final ProtocolChakraColorRepository protocolChakraColorRepository;
    private final ChakraCatalogRepository chakraCatalogRepository;
    private final ObjectMapper objectMapper;
    private final SecurityContextUtil securityContextUtil;
    private final RecordAccess recordAccess;
    private final ReviewDismissalService reviewDismissalService;

    /**
     * Synchronous replacement for the old AFTER_COMMIT event-listener auto-generation.
     * Persists exactly what the healer picked in the closure form's color/property
     * selector, instead of deriving colors from ProtocolColorMapping master data.
     */
    @Auditable(action = "SAVE_HEALER_PROTOCOL_UNDERSTANDING")
    @Transactional
    public void saveFromHealerSelection(UUID healingCaseId, HealerProtocolUnderstandingRequest request) {
        caseRepository.lockRow(healingCaseId);
        HealingCase healingCase = caseRepository.findById(healingCaseId)
                .orElseThrow(() ->
                        new ResourceNotFoundException("Healing case not found for id %s"
                                .formatted(healingCaseId)));
        recordAccess.requireOwner(healingCase.getHealerId(), "HealingCase", healingCaseId);
        if (healingCase.getStatus() == CaseStatus.LOCKED) throw new CaseLockedException();
        List<String> priority = priorityOf(request);

        // A name can be one color per category, so each selection resolves in its own category
        // first and falls back to the name alone (uncategorised or legacy colors).
        List<PranaColorCatalog> catalog = pranaColorCatalogRepository
                .findByHealerIdIsNullOrHealerId(healingCase.getHealerId());
        Map<String, PranaColorCatalog> catalogByName = catalog.stream()
                .collect(Collectors.toMap(PranaColorCatalog::getName, c -> c, (a, b) -> a));
        Map<String, PranaColorCatalog> energisingByName = byNameIn(catalog, ColorUsageType.ENERGISING, catalogByName);
        Map<String, PranaColorCatalog> cleansingByName = byNameIn(catalog, ColorUsageType.CLEANSING, catalogByName);

        Map<String, List<ColorUsedSnapshot>> energisingColors = new LinkedHashMap<>();
        Map<String, List<ColorUsedSnapshot>> cleansingColors = new LinkedHashMap<>();

        Map<String, String> chakraReasons = new LinkedHashMap<>();
        for (ChakraColorSelection selection : request.chakraSelections()) {
            if (selection.reason() != null && !selection.reason().isBlank()) {
                chakraReasons.put(selection.chakra(), selection.reason().trim());
            }
            energisingColors.put(selection.chakra(), toColorSnapshots(selection.energisingColors(), energisingByName));
            cleansingColors.put(selection.chakra(), toColorSnapshots(selection.cleansingColors(), cleansingByName));
        }

        // Stored in priority order: the PDF's protocol table lists chakras in the order it first meets
        // them here. The sort is stable, and readings with no selection stay last, as scanned.
        List<ChakraReadingSummarySnapshot> chakraReadings =
                healingCase.getSessions()
                        .stream()
                        .flatMap(session -> buildChakraReadings(session).stream())
                        .sorted(Comparator.comparingInt((ChakraReadingSummarySnapshot reading) -> {
                            int at = priority.indexOf(reading.chakraName());
                            return at < 0 ? priority.size() : at;
                        }))
                        .toList();

        HealingDetails details = healingCase.getHealingDetails();
        String protocolName = details != null ? details.getProtocolName() : null;

        HealerProtocolUnderstanding hpu = hpuRepository.findByHealingCaseId(healingCaseId)
                .orElseGet(HealerProtocolUnderstanding::new);
        hpu.setHealingCaseId(healingCaseId);
        hpu.setHealerId(healingCase.getHealerId());
        hpu.setCompletionDate(LocalDate.now());
        hpu.setProtocolName(protocolName);
        hpu.setCleansingColorsJson(serialize(cleansingColors));
        hpu.setEnergisingColorsJson(serialize(energisingColors));
        hpu.setChakraReadingsJson(serialize(chakraReadings));
        hpu.setChakraReasonsJson(serialize(chakraReasons));

        hpuRepository.save(hpu);
        reviewDismissalService.onCaseModified(healingCaseId, "Chakras and colours edited");
    }

    /**
     * Returns the previously saved selection for a case, so the closure form
     * can pre-populate instead of always starting blank -- reopening an
     * already-filled ACTIVE case then edits the same record via the upsert
     * in {@link #saveFromHealerSelection}, rather than losing track of what
     * was chosen before.
     */
    @Transactional(readOnly = true)
    public HealerProtocolUnderstandingRequest getExistingSelection(UUID healingCaseId) {
        // A missing or removed case has no owner to check against, so nothing saved for it is returned.
        HealingCase healingCase = caseRepository.findById(healingCaseId)
                .orElseThrow(() -> new ResourceNotFoundException("HealingCase", healingCaseId));
        recordAccess.requireOwner(healingCase.getHealerId(), "HealingCase", healingCaseId);
        Optional<HealerProtocolUnderstanding> existing = hpuRepository.findByHealingCaseId(healingCaseId);
        if (existing.isEmpty()) {
            return new HealerProtocolUnderstandingRequest(List.of());
        }

        HealerProtocolUnderstanding hpu = existing.get();
        Map<String, List<ColorUsedSnapshot>> energisingColors = deserializeColors(hpu.getEnergisingColorsJson());
        Map<String, List<ColorUsedSnapshot>> cleansingColors = deserializeColors(hpu.getCleansingColorsJson());

        Map<String, String> chakraReasons = deserializeReasons(hpu.getChakraReasonsJson());
        Set<String> chakraNames = new LinkedHashSet<>();
        chakraNames.addAll(energisingColors.keySet());
        chakraNames.addAll(cleansingColors.keySet());
        chakraNames.addAll(chakraReasons.keySet());

        List<ChakraColorSelection> chakraSelections = chakraNames.stream()
                .map(chakra -> new ChakraColorSelection(
                        chakra,
                        toColorSelections(energisingColors.get(chakra)),
                        toColorSelections(cleansingColors.get(chakra)),
                        chakraReasons.get(chakra)))
                .toList();

        return new HealerProtocolUnderstandingRequest(chakraSelections);
    }

    /** The healer sends the chakras highest priority first, so their order is the priority. */
    private static List<String> priorityOf(HealerProtocolUnderstandingRequest request) {
        List<String> chakras = request.chakraSelections().stream().map(ChakraColorSelection::chakra).toList();
        if (new HashSet<>(chakras).size() != chakras.size()) {
            throw new IllegalArgumentException("Each chakra can be listed only once");
        }
        return chakras;
    }

    private static final int USUAL_PICKS_LIMIT = 4;
    private static final int USUAL_PICKS_MAX_CASES = 200;

    /**
     * The case healer's most-used (colour, first property) pairs per category from their OTHER
     * cases' saved understandings, overall and per chakra (name as stored); at most four each.
     */
    @Transactional(readOnly = true)
    public UsualPicksResponse getUsualPicks(UUID healingCaseId) {
        HealingCase healingCase = caseRepository.findById(healingCaseId)
                .orElseThrow(() -> new ResourceNotFoundException("Healing case not found for id %s"
                        .formatted(healingCaseId)));
        if (!healingCase.getHealerId().equals(securityContextUtil.getCurrentHealerId())) {
            throw new AccessDeniedException("Case does not belong to you");
        }
        var others = hpuRepository.findColorsByHealerIdExcludingCase(
                healingCase.getHealerId(), healingCaseId, PageRequest.of(0, USUAL_PICKS_MAX_CASES));

        // Picks are collected under their chakra and under "" (all chakras), duplicates kept to count them.
        Map<String, List<Pick>> cleansing = new LinkedHashMap<>();
        Map<String, List<Pick>> energising = new LinkedHashMap<>();
        for (var hpu : others) {
            collectPicks(deserializeColors(hpu.cleansingColorsJson()), cleansing);
            collectPicks(deserializeColors(hpu.energisingColorsJson()), energising);
        }
        Set<String> chakras = new LinkedHashSet<>(cleansing.keySet());
        chakras.addAll(energising.keySet());
        chakras.remove("");
        Map<String, Picks> byChakra = new LinkedHashMap<>();
        chakras.forEach(c -> byChakra.put(c, new Picks(rank(cleansing.get(c)), rank(energising.get(c)))));
        return new UsualPicksResponse(new Picks(rank(cleansing.get("")), rank(energising.get(""))), byChakra);
    }

    private static void collectPicks(Map<String, List<ColorUsedSnapshot>> colors, Map<String, List<Pick>> into) {
        colors.forEach((chakra, snapshots) -> {
            if (snapshots == null) return;
            for (ColorUsedSnapshot s : snapshots) {
                if (s.colorName() == null || s.colorName().isBlank()) continue;
                String props = s.properties();
                Pick pick = new Pick(s.colorName(), props == null || props.isBlank() ? null : props.split(", ")[0]);
                into.computeIfAbsent(chakra, k -> new ArrayList<>()).add(pick);
                into.computeIfAbsent("", k -> new ArrayList<>()).add(pick);
            }
        });
    }

    private static List<Pick> rank(List<Pick> picks) {
        if (picks == null) return List.of();
        return picks.stream()
                .collect(Collectors.groupingBy(p -> p, Collectors.counting()))
                .entrySet().stream()
                .sorted(Map.Entry.<Pick, Long>comparingByValue().reversed()
                        .thenComparing(e -> e.getKey().color())
                        .thenComparing(e -> Objects.toString(e.getKey().property(), "")))
                .limit(USUAL_PICKS_LIMIT)
                .map(Map.Entry::getKey)
                .toList();
    }

    /**
     * Pre-fill for the closure form: for each chakra scanned in this case, the cleansing and
     * energising colors the case's protocol(s) prescribe for that chakra in master data. Colors
     * come back with no properties selected: the healer picks those. A chakra the protocols do not cover, or a
     * case whose protocols have no chakra/color data, comes back with empty lists, and the
     * form falls back to manual selection.
     */
    @Transactional(readOnly = true)
    public HealerProtocolUnderstandingRequest getProtocolPrefill(UUID healingCaseId) {
        HealingCase healingCase = caseRepository.findById(healingCaseId)
                .orElseThrow(() ->
                        new ResourceNotFoundException("Healing case not found for id %s"
                                .formatted(healingCaseId)));
        recordAccess.requireOwner(healingCase.getHealerId(), "HealingCase", healingCaseId);
        Map<String, Map<ColorUsageType, Set<String>>> colorsByChakra =
                protocolColorsByChakra(healingCase, healingCase.getHealerId());

        List<ChakraColorSelection> prefill = sessionRepository.findAllScannedChakras(healingCaseId)
                .stream()
                .sorted()
                .map(chakra -> {
                    Map<ColorUsageType, Set<String>> colors =
                            colorsByChakra.getOrDefault(normalizeChakraName(chakra), Map.of());
                    return new ChakraColorSelection(
                            chakra,
                            toDefaultColors(colors.get(ColorUsageType.ENERGISING)),
                            toDefaultColors(colors.get(ColorUsageType.CLEANSING)),
                            null);
                })
                .toList();
        return new HealerProtocolUnderstandingRequest(prefill);
    }

    /**
     * Normalized chakra name -> usage -> color names, merged across every protocol named on the
     * case (HealingDetails.protocolName is a comma-joined list of catalog names). A catalog protocol
     * counts only when its page is among the case's pages for its book. Only system rows and the
     * case healer's own rows count.
     */
    private Map<String, Map<ColorUsageType, Set<String>>> protocolColorsByChakra(HealingCase healingCase, UUID healerId) {
        HealingDetails details = healingCase.getHealingDetails();
        if (details == null || details.getProtocolName() == null || details.getProtocolName().isBlank()) {
            return Map.of();
        }
        Set<String> protocolNames = Arrays.stream(details.getProtocolName().split(","))
                .map(name -> name.trim().toLowerCase(Locale.ROOT))
                .filter(name -> !name.isEmpty())
                .collect(Collectors.toSet());
        List<UUID> protocolIds = protocolCatalogRepository.findByHealerIdIsNullOrHealerId(healerId)
                .stream()
                .filter(p -> p.getName() != null && protocolNames.contains(p.getName().trim().toLowerCase(Locale.ROOT)))
                .filter(p -> isOnCasePages(p, healingCase))
                .map(ProtocolCatalog::getId)
                .toList();
        if (protocolIds.isEmpty()) return Map.of();

        // One query for every named protocol's links, keeping system rows and the case healer's own.
        List<ProtocolChakra> links = protocolChakraRepository.findByProtocol_IdIn(protocolIds)
                .stream()
                .filter(link -> link.getHealerId() == null || link.getHealerId().equals(healerId))
                .toList();
        if (links.isEmpty()) return Map.of();

        Map<UUID, String> chakraNameById = chakraCatalogRepository
                .findAllById(links.stream().map(link -> link.getChakra().getId()).distinct().toList())
                .stream()
                .collect(Collectors.toMap(ChakraCatalog::getId, ChakraCatalog::getName));
        Map<UUID, String> colorNameById = pranaColorCatalogRepository.findByHealerIdIsNullOrHealerId(healerId)
                .stream()
                .collect(Collectors.toMap(PranaColorCatalog::getId, PranaColorCatalog::getName));
        Map<UUID, String> chakraKeyByLinkId = new HashMap<>();
        for (ProtocolChakra link : links) {
            String chakraName = chakraNameById.get(link.getChakra().getId());
            if (chakraName != null) chakraKeyByLinkId.put(link.getId(), normalizeChakraName(chakraName));
        }

        List<ProtocolChakraColor> linkColors = protocolChakraColorRepository.findByProtocolChakra_IdIn(
                links.stream().map(ProtocolChakra::getId).toList());
        Map<String, Map<ColorUsageType, Set<String>>> result = new HashMap<>();
        for (ProtocolChakraColor linkColor : linkColors) {
            String chakraKey = chakraKeyByLinkId.get(linkColor.getProtocolChakra().getId());
            String colorName = colorNameById.get(linkColor.getColor().getId());
            if (chakraKey == null || colorName == null || linkColor.getUsageType() == null) continue;
            result.computeIfAbsent(chakraKey, k -> new EnumMap<>(ColorUsageType.class))
                    .computeIfAbsent(linkColor.getUsageType(), k -> new TreeSet<>())
                    .add(colorName);
        }
        return result;
    }

    /** Mirrors BOOK_FIELD_MAP in ui/src/pages/Session.tsx; any other book counts as the basic one. */
    private static final Map<String, Function<HealingCase, String>> BOOK_PAGES = Map.of(
            "Advanced Pranic Healing", HealingCase::getAdvancedBookPg,
            "Pranic Psychotherapy", HealingCase::getPsychotherapyPg);

    private static boolean isOnCasePages(ProtocolCatalog protocol, HealingCase healingCase) {
        String pages = BOOK_PAGES.getOrDefault(protocol.getSourceBook(), HealingCase::getBasicBookPg).apply(healingCase);
        if (pages == null || protocol.getPageNumber() == null) return false;
        return Arrays.stream(pages.split(",")).map(String::trim).anyMatch(String.valueOf(protocol.getPageNumber())::equals);
    }

    /** "Solar Plexus Chakra", "solar plexus" and " Solar  Plexus " all match one another. */
    static String normalizeChakraName(String name) {
        String normalized = name.trim().toLowerCase(Locale.ROOT).replaceAll("\\s+", " ");
        return normalized.endsWith(" chakra")
                ? normalized.substring(0, normalized.length() - " chakra".length())
                : normalized;
    }

    /** Each color with no properties selected: the healer picks those. */
    private static List<ColorSelection> toDefaultColors(Set<String> colorNames) {
        if (colorNames == null || colorNames.isEmpty()) return Collections.emptyList();
        return colorNames.stream().map(name -> new ColorSelection(name, List.of())).toList();
    }

    // ── Deserializers (used by mapper) ───────────────────────────────────────

    public Map<String, List<ColorUsedSnapshot>> deserializeColors(String json) {
        if (json == null || json.isBlank()) return Collections.emptyMap();
        try {
            return objectMapper.readValue(json, new TypeReference<>() {
            });
        } catch (Exception e) {
            log.warn("Failed to deserialize colors JSON", e);
            return Collections.emptyMap();
        }
    }

    public Map<String, String> deserializeReasons(String json) {
        if (json == null || json.isBlank()) return Collections.emptyMap();
        try {
            return objectMapper.readValue(json, new TypeReference<>() {});
        } catch (Exception e) {
            log.warn("Failed to deserialize chakra reasons JSON", e);
            return Collections.emptyMap();
        }
    }

    public List<ChakraReadingSummarySnapshot> deserializeChakraReadings(String json) {
        if (json == null || json.isBlank()) return Collections.emptyList();
        try {
            return objectMapper.readValue(json, new TypeReference<>() {});
        } catch (Exception e) {
            log.warn("Failed to deserialize chakra readings JSON", e);
            return Collections.emptyList();
        }
    }

    // ── Private helpers ───────────────────────────────────────────────────────

    /** Name -> color of that category, over the name-only map for names with no such row. */
    private static Map<String, PranaColorCatalog> byNameIn(List<PranaColorCatalog> catalog, ColorUsageType category,
                                                           Map<String, PranaColorCatalog> fallback) {
        Map<String, PranaColorCatalog> result = new HashMap<>(fallback);
        catalog.stream()
                .filter(c -> c.getCategory() == category)
                .forEach(c -> result.put(c.getName(), c));
        return result;
    }

    private List<ColorUsedSnapshot> toColorSnapshots(
            List<ColorSelection> selections,
            Map<String, PranaColorCatalog> catalogByName) {

        if (selections == null || selections.isEmpty()) return Collections.emptyList();

        return selections.stream()
                .map(selection -> {
                    PranaColorCatalog color = catalogByName.get(selection.color());
                    String code = color != null ? color.getCode() : selection.color();
                    String properties = selection.properties() == null
                            ? ""
                            : String.join(", ", selection.properties());
                    return new ColorUsedSnapshot(code, selection.color(), properties);
                })
                .toList();
    }

    private List<ColorSelection> toColorSelections(List<ColorUsedSnapshot> snapshots) {
        if (snapshots == null || snapshots.isEmpty()) return Collections.emptyList();

        return snapshots.stream()
                .map(snapshot -> new ColorSelection(
                        snapshot.colorName(),
                        snapshot.properties() == null || snapshot.properties().isBlank()
                                ? Collections.emptyList()
                                : List.of(snapshot.properties().split(", "))))
                .toList();
    }

    private List<ChakraReadingSummarySnapshot> buildChakraReadings(HealingSession session) {
        Map<UUID, ChakraReading> preMap = session.getScans().stream()
                .filter(s -> s.getScanType() == ScanType.PRE)
                .findFirst()
                .map(scan -> scan.getReadings().stream()
                        .collect(Collectors.toMap(ChakraReading::getChakraId, r -> r, (a, b) -> a, LinkedHashMap::new)))
                .orElse(new LinkedHashMap<>());

        Map<UUID, ChakraReading> postMap = session.getScans().stream()
                .filter(s -> s.getScanType() == ScanType.POST)
                .findFirst()
                .map(scan -> scan.getReadings().stream()
                        .collect(Collectors.toMap(ChakraReading::getChakraId, r -> r)))
                .orElse(Collections.emptyMap());

        return preMap.entrySet().stream()
                .map(e -> {
                    ChakraReading pre = e.getValue();
                    ChakraReading post = postMap.get(e.getKey());
                    return new ChakraReadingSummarySnapshot(
                            pre.getChakraName(),
                            pre.getEnergyLevel(), pre.getActivationLevel(),
                            post != null ? post.getEnergyLevel() : null,
                            post != null ? post.getActivationLevel() : null
                    );
                })
                .toList();
    }

    private String serialize(Object value) {
        try {
            return objectMapper.writeValueAsString(value);
        } catch (Exception e) {
            log.error("Failed to serialize HPU field", e);
            return "[]";
        }
    }
}
