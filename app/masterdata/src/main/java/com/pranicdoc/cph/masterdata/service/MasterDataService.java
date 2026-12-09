package com.pranicdoc.cph.masterdata.service;

import com.pranicdoc.cph.healing.service.impl.ProtocolSyncService;
import com.pranicdoc.cph.common.audit.Auditable;
import com.pranicdoc.cph.common.dto.PageResponse;
import com.pranicdoc.cph.common.enums.ColorUsageType;
import com.pranicdoc.cph.common.enums.MasterDataType;
import com.pranicdoc.cph.common.enums.ProtocolType;
import com.pranicdoc.cph.common.exception.ResourceNotFoundException;
import com.pranicdoc.cph.common.security.RecordAccess;
import com.pranicdoc.cph.common.security.SecurityContextUtil;
import com.pranicdoc.cph.masterdata.dto.ChakraRequest;
import com.pranicdoc.cph.masterdata.dto.MasterDataWipeResult;
import com.pranicdoc.cph.masterdata.dto.PranaColorRequest;
import com.pranicdoc.cph.masterdata.dto.ProtocolChakraColorAddRequest;
import com.pranicdoc.cph.masterdata.dto.ProtocolChakraColorEntry;
import com.pranicdoc.cph.masterdata.dto.ProtocolChakraColorGroup;
import com.pranicdoc.cph.masterdata.dto.ProtocolChakraColorUpdateRequest;
import com.pranicdoc.cph.masterdata.dto.ProtocolChakraColorView;
import com.pranicdoc.cph.masterdata.dto.ProtocolColorMappingRequest;
import com.pranicdoc.cph.masterdata.dto.ProtocolRequest;
import com.pranicdoc.cph.masterdata.model.ChakraCatalog;
import com.pranicdoc.cph.masterdata.model.PranaColorCatalog;
import com.pranicdoc.cph.masterdata.model.ProtocolCatalog;
import com.pranicdoc.cph.masterdata.model.ProtocolChakra;
import com.pranicdoc.cph.masterdata.model.ProtocolChakraColor;
import com.pranicdoc.cph.masterdata.model.ProtocolColorMapping;
import com.pranicdoc.cph.masterdata.repository.ChakraCatalogRepository;
import com.pranicdoc.cph.masterdata.repository.PranaColorCatalogRepository;
import com.pranicdoc.cph.masterdata.repository.ProtocolCatalogRepository;
import com.pranicdoc.cph.masterdata.repository.ProtocolChakraColorRepository;
import com.pranicdoc.cph.masterdata.repository.ProtocolChakraRepository;
import com.pranicdoc.cph.masterdata.repository.ProtocolColorMappingRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.HashSet;
import java.util.Locale;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
public class MasterDataService {

    private final ChakraCatalogRepository chakraRepo;
    private final PranaColorCatalogRepository colorRepo;
    private final ProtocolColorMappingRepository mappingRepo;
    private final ProtocolCatalogRepository protocolRepo;
    private final ProtocolChakraRepository protocolChakraRepo;
    private final ProtocolChakraColorRepository protocolChakraColorRepo;
    private final SecurityContextUtil securityContextUtil;
    private final ProtocolSyncService protocolSync;
    private final RecordAccess recordAccess;

    // ── Row ownership ────────────────────────────────────────────────────────

    /** A healer lists shared rows and their own; only a super admin may name whose rows to include. */
    private UUID listScope(UUID requestedHealerId) {
        return "SUPADM".equals(securityContextUtil.getCurrentRole())
                ? requestedHealerId
                : securityContextUtil.getCurrentHealerIdOrNull();
    }

    /** Whether a row is shared, the caller's own, or the caller is a super admin. */
    private boolean isVisibleRow(UUID ownerHealerId) {
        return ownerHealerId == null || "SUPADM".equals(securityContextUtil.getCurrentRole())
                || ownerHealerId.equals(securityContextUtil.getCurrentHealerId());
    }

    /**
     * A shared row (no healer) is open to every reader, a private one only to its owner and a super admin.
     * Changing a shared row additionally needs the system-row flag, checked by each write.
     */
    private <T> T requireVisible(T row, UUID ownerHealerId, String resource, Object id) {
        if (ownerHealerId != null) recordAccess.requireOwner(ownerHealerId, resource, id);
        return row;
    }

    // ── Chakras ──────────────────────────────────────────────────────────────

    @Transactional(readOnly = true)
    public List<ChakraCatalog> getAllChakras(UUID requestedHealerId) {
        UUID healerId = listScope(requestedHealerId);
        if (healerId == null) return chakraRepo.findByHealerIdIsNull();
        return chakraRepo.findByHealerIdIsNullOrHealerId(healerId);
    }

    @Transactional(readOnly = true)
    public ChakraCatalog getChakraById(UUID id) {
        ChakraCatalog chakra = chakraRepo.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("ChakraCatalog", id));
        return requireVisible(chakra, chakra.getHealerId(), "ChakraCatalog", id);
    }

    @Transactional(readOnly = true)
    public ChakraCatalog getChakraByCode(String code) {
        ChakraCatalog chakra = chakraRepo.findByCode(code)
                .orElseThrow(() -> new ResourceNotFoundException("ChakraCatalog", code));
        return requireVisible(chakra, chakra.getHealerId(), "ChakraCatalog", code);
    }

    /**
     * Owner of a row created through the API: the current healer, except that SUPADM's rows are
     * system rows (healerId null) visible to every healer. SUPADM can already edit and delete
     * system rows, so there is no reason to keep them private to the admin's own account.
     */
    private UUID ownerOfNewRow() {
        return "SUPADM".equals(securityContextUtil.getCurrentRole())
                ? null
                : securityContextUtil.getCurrentHealerId();
    }

    @Auditable(action = "CREATE_CHAKRA")
    @Transactional
    public ChakraCatalog createChakra(ChakraRequest req) {
        ChakraCatalog chakra = new ChakraCatalog();
        chakra.setName(req.name());
        chakra.setCode(req.code().toUpperCase());
        chakra.setCategory(req.category());
        chakra.setLocation(req.location());
        chakra.setHealerId(ownerOfNewRow());
        return chakraRepo.save(chakra);
    }

    @Auditable(action = "UPDATE_CHAKRA")
    @Transactional
    public ChakraCatalog updateChakra(UUID id, ChakraRequest req, boolean mayEditSystemRows) {
        ChakraCatalog chakra = getChakraById(id);
        if (chakra.getHealerId() == null && !mayEditSystemRows)
            throw new AccessDeniedException("Unlock shared entries to edit a system chakra");
        chakra.setName(req.name());
        chakra.setCategory(req.category());
        chakra.setLocation(req.location());
        return chakraRepo.save(chakra);
    }

    @Auditable(action = "DELETE_CHAKRA")
    @Transactional
    public void deleteChakra(UUID id, boolean isSuperAdmin) {
        ChakraCatalog chakra = getChakraById(id);
        if (chakra.getHealerId() == null && !isSuperAdmin)
            throw new AccessDeniedException("System chakras can only be deleted by SUPADM");
        chakra.softDelete();
        chakraRepo.save(chakra);
    }

    // ── Prana Colors ─────────────────────────────────────────────────────────

    @Transactional(readOnly = true)
    public List<PranaColorCatalog> getAllColors(UUID requestedHealerId) {
        UUID healerId = listScope(requestedHealerId);
        List<PranaColorCatalog> colors = healerId == null
                ? colorRepo.findByHealerIdIsNull()
                : colorRepo.findByHealerIdIsNullOrHealerId(healerId);
        return colors.stream().sorted(ColorOrder.COMPARATOR).toList();
    }

    @Transactional(readOnly = true)
    public PranaColorCatalog getColorById(UUID id) {
        PranaColorCatalog color = colorRepo.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("PranaColorCatalog", id));
        return requireVisible(color, color.getHealerId(), "PranaColorCatalog", id);
    }

    @Transactional(readOnly = true)
    public PranaColorCatalog getColorByCode(String code) {
        PranaColorCatalog color = colorRepo.findFirstByCodeOrderByCategoryAsc(code)
                .orElseThrow(() -> new ResourceNotFoundException("PranaColorCatalog", code));
        return requireVisible(color, color.getHealerId(), "PranaColorCatalog", code);
    }

    @Auditable(action = "CREATE_COLOR")
    @Transactional
    public PranaColorCatalog createColor(PranaColorRequest req) {
        if (colorRepo.existsByNameIgnoreCaseAndCategory(req.name(), req.category()))
            throw duplicateColor(req);
        if (colorRepo.existsByCodeIgnoreCaseAndCategory(req.code(), req.category()))
            throw duplicateCode(req.code().toUpperCase(), req.category());
        PranaColorCatalog color = new PranaColorCatalog();
        color.setName(req.name());
        color.setCode(req.code().toUpperCase());
        color.setColorHex(req.colorHex());
        color.setProperties(req.properties() != null ? req.properties() : List.of());
        color.setCategory(req.category());
        color.setHealerId(ownerOfNewRow());
        return colorRepo.save(color);
    }

    @Auditable(action = "UPDATE_COLOR")
    @Transactional
    public PranaColorCatalog updateColor(UUID id, PranaColorRequest req, boolean mayEditSystemRows) {
        PranaColorCatalog color = getColorById(id);
        if (color.getHealerId() == null && !mayEditSystemRows)
            throw new AccessDeniedException("Unlock shared entries to edit a system color");
        if (colorRepo.existsByNameIgnoreCaseAndCategoryAndIdNot(req.name(), req.category(), id))
            throw duplicateColor(req);
        String code = req.code().toUpperCase();
        if (colorRepo.existsByCodeIgnoreCaseAndCategoryAndIdNot(code, req.category(), id))
            throw duplicateCode(code, req.category());
        color.setCode(code);
        color.setName(req.name());
        color.setColorHex(req.colorHex());
        color.setProperties(req.properties() != null ? req.properties() : List.of());
        color.setCategory(req.category());
        return colorRepo.save(color);
    }

    private static IllegalArgumentException duplicateCode(String code, ColorUsageType category) {
        return new IllegalArgumentException("Code \"%s\" is already used by another %s color"
                .formatted(code, category.name().toLowerCase(Locale.ROOT)));
    }

    private static IllegalArgumentException duplicateColor(PranaColorRequest req) {
        return new IllegalArgumentException("\"%s\" already exists in %s colors"
                .formatted(req.name(), req.category().name().toLowerCase(Locale.ROOT)));
    }

    @Auditable(action = "DELETE_COLOR")
    @Transactional
    public void deleteColor(UUID id, boolean isSuperAdmin) {
        PranaColorCatalog color = getColorById(id);
        if (color.getHealerId() == null && !isSuperAdmin)
            throw new AccessDeniedException("System colors can only be deleted by SUPADM");
        color.softDelete();
        colorRepo.save(color);
    }

    // ── Protocol Color Mappings ───────────────────────────────────────────────

    @Transactional(readOnly = true)
    public List<ProtocolColorMapping> getAllMappings(UUID requestedHealerId) {
        UUID healerId = listScope(requestedHealerId);
        if (healerId == null) return mappingRepo.findByHealerIdIsNull();
        return mappingRepo.findByHealerIdIsNullOrHealerId(healerId);
    }

    @Auditable(action = "CREATE_PROTOCOL_MAPPING")
    @Transactional
    public List<ProtocolColorMapping> createMappings(ProtocolColorMappingRequest req) {
        UUID healerId = ownerOfNewRow();
        req.colorIds().forEach(this::getColorById); // every colour must be visible to the caller
        List<ProtocolColorMapping> entities = req.colorIds().stream().map(colorId -> {
            ProtocolColorMapping m = new ProtocolColorMapping();
            m.setProtocolName(req.protocolName());
            m.setColorId(colorId);
            m.setUsageType(req.usageType());
            m.setHealerId(healerId);
            m.setChakraName(req.chakraName());
            return m;
        }).toList();
        return mappingRepo.saveAll(entities);
    }

    @Auditable(action = "DELETE_PROTOCOL_MAPPING")
    @Transactional
    public void deleteMapping(UUID id, boolean isSuperAdmin) {
        ProtocolColorMapping mapping = mappingRepo.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("ProtocolColorMapping", id));
        requireVisible(mapping, mapping.getHealerId(), "ProtocolColorMapping", id);
        if (mapping.getHealerId() == null && !isSuperAdmin)
            throw new AccessDeniedException("System mappings can only be deleted by SUPADM");
        mapping.softDelete();
        mappingRepo.save(mapping);
    }

    // ── Protocols ────────────────────────────────────────────────────────────

    /** Largest page the protocol list hands out in one request. */
    static final int MAX_PROTOCOL_PAGE_SIZE = 100;

    /**
     * One page of protocols, ordered by book, page and name, matching {@code query} in the name,
     * book or chapter (case-insensitive; blank matches all). Same visibility as
     * {@link #getAllProtocols}: system rows, plus those of the healer {@link #listScope} resolves.
     */
    @Transactional(readOnly = true)
    public PageResponse<ProtocolCatalog> searchProtocols(UUID requestedHealerId, ProtocolType type, String query, int page, int size) {
        UUID healerId = listScope(requestedHealerId);
        String trimmed = query == null ? "" : query.trim().toLowerCase(Locale.ROOT);
        String pattern = trimmed.isEmpty() ? "" : "%" + trimmed + "%";
        PageRequest pageable = PageRequest.of(Math.max(page, 0), Math.min(Math.max(size, 1), MAX_PROTOCOL_PAGE_SIZE),
                Sort.by("sourceBook", "pageNumber", "name"));
        return PageResponse.from(protocolRepo.search(healerId, type, pattern, pageable));
    }

    @Transactional(readOnly = true)
    public List<ProtocolCatalog> getAllProtocols(UUID requestedHealerId, ProtocolType type) {
        UUID healerId = listScope(requestedHealerId);
        if (type != null) {
            return healerId == null
                    ? protocolRepo.findByProtocolTypeAndHealerIdIsNull(type)
                    : protocolRepo.findVisibleByProtocolType(type, healerId);
        }
        return healerId == null
                ? protocolRepo.findByHealerIdIsNull()
                : protocolRepo.findByHealerIdIsNullOrHealerId(healerId);
    }

    @Transactional(readOnly = true)
    public ProtocolCatalog getProtocolById(UUID id) {
        ProtocolCatalog protocol = protocolRepo.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("ProtocolCatalog", id));
        return requireVisible(protocol, protocol.getHealerId(), "ProtocolCatalog", id);
    }

    @Auditable(action = "CREATE_PROTOCOL")
    @Transactional
    public ProtocolCatalog createProtocol(ProtocolRequest req) {
        ProtocolCatalog protocol = new ProtocolCatalog();
        protocol.setName(req.name());
        protocol.setSourceBook(req.sourceBook());
        protocol.setPageNumber(req.pageNumber());
        protocol.setCategory(req.category());
        protocol.setDescription(req.description());
        protocol.setChapter(req.chapter());
        protocol.setProtocolType(req.protocolType());
        protocol.setHealerId(ownerOfNewRow());
        return protocolRepo.save(protocol);
    }

    @Auditable(action = "UPDATE_PROTOCOL")
    @Transactional
    public ProtocolCatalog updateProtocol(UUID id, ProtocolRequest req, boolean mayEditSystemRows) {
        ProtocolCatalog protocol = getProtocolById(id);
        if (protocol.getHealerId() == null && !mayEditSystemRows)
            throw new AccessDeniedException("Unlock shared entries to edit a system protocol");
        protocol.setName(req.name());
        protocol.setSourceBook(req.sourceBook());
        protocol.setPageNumber(req.pageNumber());
        protocol.setCategory(req.category());
        protocol.setDescription(req.description());
        protocol.setChapter(req.chapter());
        protocol.setProtocolType(req.protocolType());
        ProtocolCatalog saved = protocolRepo.save(protocol);
        // Open cases copy the name, book and page: they are brought up to date in the background. Cases that
        // already match are not written, so saving again is also how a failed update is started afresh.
        protocolSync.enqueue(id);
        return saved;
    }

    @Auditable(action = "DELETE_PROTOCOL")
    @Transactional
    public void deleteProtocol(UUID id, boolean isSuperAdmin) {
        ProtocolCatalog protocol = getProtocolById(id);
        if (protocol.getHealerId() == null && !isSuperAdmin)
            throw new AccessDeniedException("System protocols can only be deleted by SUPADM");
        protocol.softDelete();
        protocolRepo.save(protocol);
    }

    // ── Protocol <-> Chakra <-> Color (filtered master-data read flow) ────────

    /**
     * Step 2 of the read flow: distinct chakras associated with any of the
     * given protocols, visible to the current healer (system rows union
     * their own). Returns empty for an empty/null input rather than running
     * a query that would otherwise match nothing (an empty "in" clause is
     * invalid JPQL).
     */
    @Transactional(readOnly = true)
    public List<ChakraCatalog> getChakrasForProtocols(List<UUID> protocolIds) {
        if (protocolIds == null || protocolIds.isEmpty()) return List.of();
        return protocolChakraRepo.findDistinctChakrasByProtocolIdsForHealer(
                protocolIds, securityContextUtil.getCurrentHealerId()).stream()
                .filter(chakra -> isVisibleRow(chakra.getHealerId()))
                .toList();
    }

    /**
     * Step 3 of the read flow: colors (cleansing + energizing, distinguished
     * by usage type) for the given protocol + chakra selection, visible to
     * the current healer (system rows union their own).
     */
    @Transactional(readOnly = true)
    public List<ProtocolChakraColorView> getColorsForProtocolsAndChakras(List<UUID> protocolIds, List<UUID> chakraIds) {
        if (protocolIds == null || protocolIds.isEmpty() || chakraIds == null || chakraIds.isEmpty()) return List.of();
        List<ProtocolChakraColorView> views = protocolChakraColorRepo.findColorsForProtocolsAndChakrasForHealer(
                protocolIds, chakraIds, securityContextUtil.getCurrentHealerId());
        Set<UUID> visibleColors = colorRepo.findAllById(
                        views.stream().map(ProtocolChakraColorView::colorId).collect(Collectors.toSet())).stream()
                .filter(color -> isVisibleRow(color.getHealerId()))
                .map(PranaColorCatalog::getId)
                .collect(Collectors.toSet());
        return views.stream().filter(view -> visibleColors.contains(view.colorId())).toList();
    }

    // ── Protocol <-> Chakra <-> Color (single-protocol manage view) ──────────
    // Distinct from the read flow above: this is the "select one protocol,
    // add/edit/remove its chakras and colors" admin surface. A healer's own
    // additions here are visible and editable only by them (or SUPADM);
    // system (bulk-imported) links stay read-only for everyone else.

    @Transactional(readOnly = true)
    public List<ProtocolChakraColorGroup> getChakraColorGroupsForProtocol(UUID protocolId) {
        getProtocolById(protocolId); // the protocol must be visible to the caller
        UUID healerId = securityContextUtil.getCurrentHealerId();
        List<ProtocolChakra> links = protocolChakraRepo.findVisibleByProtocolId(protocolId, healerId).stream()
                .filter(link -> isVisibleRow(link.getChakra().getHealerId()))
                .toList();
        if (links.isEmpty()) return List.of();

        List<UUID> linkIds = links.stream().map(ProtocolChakra::getId).toList();
        Map<UUID, List<ProtocolChakraColor>> colorsByLink = protocolChakraColorRepo.findByProtocolChakra_IdIn(linkIds)
                .stream()
                .collect(Collectors.groupingBy(pcc -> pcc.getProtocolChakra().getId()));

        return links.stream()
                .map(link -> toGroup(link, colorsByLink.getOrDefault(link.getId(), List.of()).stream()
                        .filter(pcc -> isVisibleRow(pcc.getColor().getHealerId()))
                        .toList()))
                .toList();
    }

    /**
     * Add one or more chakras (each with cleansing/energising colors) to a
     * protocol. Always find-or-creates the CALLER's own {@code ProtocolChakra}
     * row (healerId = current healer, or null -- a system row -- for SUPADM) --
     * never touches another owner's row, so no ownership check is needed here
     * (unlike update/delete below, which target an existing row by id).
     */
    @Auditable(action = "ADD_PROTOCOL_CHAKRA_COLORS")
    @Transactional
    public List<ProtocolChakraColorGroup> addProtocolChakraColors(UUID protocolId, ProtocolChakraColorAddRequest req) {
        ProtocolCatalog protocol = getProtocolById(protocolId);
        UUID healerId = ownerOfNewRow();

        for (ProtocolChakraColorEntry entry : req.entries()) {
            ChakraCatalog chakra = getChakraById(entry.chakraId());
            ProtocolChakra link = protocolChakraRepo
                    .findByProtocol_IdAndChakra_IdAndHealerId(protocolId, entry.chakraId(), healerId)
                    .orElseGet(() -> protocolChakraRepo.save(
                            ProtocolChakra.builder().protocol(protocol).chakra(chakra).healerId(healerId).build()));

            Set<ColorLinkKey> existing = protocolChakraColorRepo.findByProtocolChakra_IdIn(List.of(link.getId()))
                    .stream()
                    .map(pcc -> new ColorLinkKey(pcc.getColor().getId(), pcc.getUsageType()))
                    .collect(Collectors.toSet());

            addNewColors(link, entry.cleansingColorIds(), ColorUsageType.CLEANSING, existing);
            addNewColors(link, entry.energisingColorIds(), ColorUsageType.ENERGISING, existing);
        }

        return getChakraColorGroupsForProtocol(protocolId);
    }

    /** Full replace of one existing link's color set (diffed, not delete-all-then-recreate — see below). */
    @Auditable(action = "UPDATE_PROTOCOL_CHAKRA_COLOR")
    @Transactional
    public List<ProtocolChakraColorGroup> updateProtocolChakraColor(
            UUID protocolId, UUID protocolChakraId, ProtocolChakraColorUpdateRequest req, boolean mayEditSystemRows) {
        ProtocolChakra link = getOwnedProtocolChakra(protocolId, protocolChakraId, mayEditSystemRows);

        List<ProtocolChakraColor> existing = protocolChakraColorRepo.findByProtocolChakra_IdIn(List.of(protocolChakraId));
        replaceColorsForUsage(link, existing, req.cleansingColorIds(), ColorUsageType.CLEANSING);
        replaceColorsForUsage(link, existing, req.energisingColorIds(), ColorUsageType.ENERGISING);

        return getChakraColorGroupsForProtocol(protocolId);
    }

    /** Removes a chakra (and its colors) from a protocol. */
    @Auditable(action = "DELETE_PROTOCOL_CHAKRA_COLOR")
    @Transactional
    public void deleteProtocolChakraColor(UUID protocolId, UUID protocolChakraId, boolean isSuperAdmin) {
        ProtocolChakra link = getOwnedProtocolChakra(protocolId, protocolChakraId, isSuperAdmin);
        List<ProtocolChakraColor> colors = protocolChakraColorRepo.findByProtocolChakra_IdIn(List.of(protocolChakraId));
        colors.forEach(c -> { c.softDelete(); protocolChakraColorRepo.save(c); });
        link.softDelete();
        protocolChakraRepo.save(link);
    }

    /**
     * Ownership check for update/delete: system rows (healerId null) need {@code maySystemRows}
     * (SUPADM, or an active unlock when editing); a non-system row may only be touched by the
     * healer who owns it, never by another healer even with the same grant.
     */
    private ProtocolChakra getOwnedProtocolChakra(UUID protocolId, UUID protocolChakraId, boolean maySystemRows) {
        ProtocolChakra link = protocolChakraRepo.findById(protocolChakraId)
                .orElseThrow(() -> new ResourceNotFoundException("ProtocolChakra", protocolChakraId));
        if (!link.getProtocol().getId().equals(protocolId)) {
            throw new ResourceNotFoundException("ProtocolChakra", protocolChakraId);
        }
        UUID ownerHealerId = link.getHealerId();
        if (ownerHealerId == null) {
            if (!maySystemRows) throw new AccessDeniedException("Unlock shared entries to edit a system protocol-chakra link");
            return link;
        }
        recordAccess.requireOwner(ownerHealerId, "ProtocolChakra", protocolChakraId);
        return link;
    }

    private void addNewColors(ProtocolChakra link, List<UUID> colorIds, ColorUsageType usageType, Set<ColorLinkKey> existing) {
        if (colorIds == null) return;
        for (UUID colorId : colorIds) {
            if (existing.contains(new ColorLinkKey(colorId, usageType))) continue;
            PranaColorCatalog color = getColorById(colorId);
            protocolChakraColorRepo.save(ProtocolChakraColor.builder()
                    .protocolChakra(link).color(color).usageType(usageType).build());
        }
    }

    /** Diffs desired vs current colors for one usage type — soft-deletes removed, inserts added, leaves the rest untouched. */
    private void replaceColorsForUsage(ProtocolChakra link, List<ProtocolChakraColor> existing, List<UUID> desiredColorIds, ColorUsageType usageType) {
        Set<UUID> desired = desiredColorIds == null ? Set.of() : new HashSet<>(desiredColorIds);
        Map<UUID, ProtocolChakraColor> currentByColor = existing.stream()
                .filter(c -> c.getUsageType() == usageType)
                .collect(Collectors.toMap(c -> c.getColor().getId(), c -> c));

        currentByColor.forEach((colorId, row) -> {
            if (!desired.contains(colorId)) {
                row.softDelete();
                protocolChakraColorRepo.save(row);
            }
        });
        for (UUID colorId : desired) {
            if (!currentByColor.containsKey(colorId)) {
                PranaColorCatalog color = getColorById(colorId);
                protocolChakraColorRepo.save(ProtocolChakraColor.builder()
                        .protocolChakra(link).color(color).usageType(usageType).build());
            }
        }
    }

    private ProtocolChakraColorGroup toGroup(ProtocolChakra link, List<ProtocolChakraColor> colors) {
        List<UUID> cleansing = colors.stream()
                .filter(c -> c.getUsageType() == ColorUsageType.CLEANSING)
                .map(c -> c.getColor().getId())
                .toList();
        List<UUID> energising = colors.stream()
                .filter(c -> c.getUsageType() == ColorUsageType.ENERGISING)
                .map(c -> c.getColor().getId())
                .toList();
        return new ProtocolChakraColorGroup(
                link.getId(), link.getChakra().getId(), link.getChakra().getName(), link.getHealerId(), cleansing, energising);
    }

    private record ColorLinkKey(UUID colorId, ColorUsageType usageType) {}

    // ── Bulk wipe (SUPADM only — see MasterDataController#wipeMasterData) ────

    /**
     * Hard-deletes every row (system AND healer-owned alike, plus any already soft-deleted
     * ones) in the requested category — {@link MasterDataType#ALL} covers all four. Native
     * {@code DELETE}s are used on purpose: the entities' {@code @SQLRestriction} hides
     * soft-deleted rows from JPQL, and those rows would otherwise survive and keep holding
     * their UNIQUE {@code code}/name keys, blocking a clean re-import. Because
     * {@code protocol_chakra}, {@code protocol_chakra_color}, {@code protocol_color_mapping}
     * and {@code prana_color_catalog_properties} carry real FKs into the catalogs, the
     * dependent rows are removed first: chakras/protocols take the protocol↔chakra links (and
     * their colors), colors take the color links, properties and mappings. The mappings count
     * therefore also includes mappings removed as a dependency of a COLORS wipe. Healing-case
     * history only holds logical (FK-less) ids into the catalogs, so it is untouched. Envers
     * history is not written for native deletes; the {@code WIPE_MASTER_DATA} audit-log entry
     * is the record of the wipe.
     */
    @Auditable(action = "WIPE_MASTER_DATA")
    @Transactional
    public MasterDataWipeResult wipeMasterData(MasterDataType type, boolean isSuperAdmin) {
        if (!isSuperAdmin) {
            throw new AccessDeniedException("Master data can only be wiped by SUPADM");
        }
        boolean all = type == MasterDataType.ALL;
        boolean wipeChakras = all || type == MasterDataType.CHAKRAS;
        boolean wipeColors = all || type == MasterDataType.COLORS;
        boolean wipeMappings = all || type == MasterDataType.MAPPINGS;
        boolean wipeProtocols = all || type == MasterDataType.PROTOCOLS;

        // Dependents first (FK order): link colors -> protocol/chakra links -> catalogs.
        if (wipeChakras || wipeProtocols || wipeColors) {
            protocolChakraColorRepo.hardDeleteAll();
        }
        if (wipeChakras || wipeProtocols) {
            protocolChakraRepo.hardDeleteAll();
        }
        int mappings = (wipeMappings || wipeColors) ? mappingRepo.hardDeleteAll() : 0;
        int colors = 0;
        if (wipeColors) {
            colorRepo.hardDeleteAllProperties();
            colors = colorRepo.hardDeleteAll();
        }
        int chakras = wipeChakras ? chakraRepo.hardDeleteAll() : 0;
        int protocols = wipeProtocols ? protocolRepo.hardDeleteAll() : 0;
        return new MasterDataWipeResult(type, chakras, colors, mappings, protocols);
    }
}
