package com.matchmind.prediction;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.SerializationFeature;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.fasterxml.jackson.databind.node.TextNode;
import com.matchmind.external.ExternalDtos.CorrectScoreInput;
import com.matchmind.external.ExternalDtos.OddsInput;
import com.matchmind.external.ExternalDtos.Pair;
import com.matchmind.external.ExternalDtos.PickInput;
import com.matchmind.external.ExternalDtos.PickRef;
import com.matchmind.external.ExternalDtos.ModelRef;
import com.matchmind.external.ExternalDtos.PredictionRequest;
import com.matchmind.external.ExternalDtos.PredictionResponse;
import com.matchmind.external.ExternalDtos.SimulationInput;
import com.matchmind.external.ExternalDtos.StatsInput;
import com.matchmind.match.Match;
import com.matchmind.match.MatchUpsertService;
import com.matchmind.match.MatchRepository;
import com.matchmind.model.AiModel;
import com.matchmind.model.AiModelRepository;
import com.matchmind.provider.ProviderService;
import com.matchmind.shared.Sql;
import com.matchmind.shared.ApiException;
import com.matchmind.shared.CacheConfig;
import com.matchmind.shared.TextRules;
import lombok.RequiredArgsConstructor;
import org.springframework.cache.annotation.CacheEvict;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Instant;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

/**
 * POST /api/v1/external/predictions. One atomic transaction: validate, idempotency check, upsert match, resolve model,
 * insert prediction + odds + stats + simulation + picks + correct score. Retries with the same eventId and the same
 * body return the original ids; the same eventId with a different body is rejected.
 */
@Service
@RequiredArgsConstructor
public class PredictionIngestionService {
    /** The prompt asks models for 1000 Monte Carlo iterations; assumed when a payload omits the count. */
    static final int DEFAULT_SIMULATION_COUNT = 1000;
    /** Payload fields holding an instant; their text is compared as the instant for idempotency. */
    private static final Set<String> TIME_FIELDS = Set.of("predictedAt", "startTime", "capturedAt");

    private final PredictionRepository predictions;
    private final PredictionOddsRepository oddsRepo;
    private final PredictionStatsRepository statsRepo;
    private final PredictionSimulationRepository simRepo;
    private final PredictionPickRepository pickRepo;
    private final PredictionCorrectScoreRepository scoreRepo;
    private final MatchRepository matches;
    private final MatchUpsertService matchUpsert;
    private final AiModelRepository models;
    private final ProviderService providers;
    private final NamedParameterJdbcTemplate jdbc;
    private final ObjectMapper json;

    @CacheEvict(value = CacheConfig.LEAGUES, allEntries = true)
    @Transactional
    public PredictionResponse ingest(UUID providerId, String providerCode, ModelRef modelRef, PredictionRequest r,
                                     JsonNode rawPayload) {
        PredictionValidator.validateText(rawPayload);
        PredictionValidator.validate(r);
        String hash = payloadHash(rawPayload);
        String eventId = eventIdOf(r, hash);
        Optional<Prediction> existing = predictions.findByProviderIdAndExternalEventId(providerId, eventId);
        if (existing.isPresent()) return duplicate(existing.get(), hash, legacyPayloadHash(rawPayload));

        providers.ensureExists(providerId, providerCode); // rolled back with the prediction if anything below rejects it
        AiModel model = model(providerId, modelRef);
        Instant predictedAt = r.predictedAt() != null ? r.predictedAt() : Instant.now();
        Match match = matchUpsert.upsert(providerId, r.match(), r.predictionType(), r.matchMinute(), predictedAt);
        Prediction p = predictions.saveAndFlush(
            prediction(providerId, match.getId(), model.getId(), r, eventId, predictedAt, rawPayload, hash));

        Map<String, PredictionOdds> oddsByRef = new LinkedHashMap<>();
        for (OddsInput in : r.odds()) oddsByRef.put(in.ref(), oddsRepo.save(odds(p.getId(), in)));
        if (r.stats() != null) statsRepo.save(stats(p.getId(), r.stats()));
        if (r.simulation() != null) simRepo.save(simulation(p.getId(), r.simulation()));
        oddsRepo.flush();

        List<PickRef> pickRefs = new ArrayList<>();
        for (PickInput in : r.picks()) {
            PredictionPick pick = pickRepo.save(pick(p.getId(), oddsByRef.get(in.oddsRef()).getId(), in));
            pickRefs.add(new PickRef(pick.getId(), in.rank(), in.market(), in.pick(), pick.getOddsId()));
        }
        scoreRepo.save(correctScore(p.getId(), r.correctScore()));
        pickRepo.flush();

        Map<String, UUID> oddsIds = new LinkedHashMap<>();
        oddsByRef.forEach((ref, o) -> oddsIds.put(ref, o.getId()));
        return new PredictionResponse(p.getId(), match.getId(), match.getExternalMatchId(), false, pickRefs, oddsIds,
            sameContentAs(p));
    }

    /**
     * UX-046: agents often invent a new eventId on retry, so the same prediction is stored twice. Idempotency stays
     * (provider, eventId) + hash; this only names the earlier twin so the caller and the API log can see it.
     */
    private UUID sameContentAs(Prediction p) {
        List<UUID> twin = jdbc.queryForList("""
            WITH
            -- Same counting key as Stats.COUNTED: the fixture and the effective model (merged models included).
            key_matches AS (SELECT x.id FROM matches x WHERE x.id = :match
                            OR x.fixture_id = (SELECT y.fixture_id FROM matches y WHERE y.id = :match)),
            key_models AS (SELECT c.id FROM ai_models c WHERE COALESCE(c.merged_into_id, c.id) =
                           (SELECT COALESCE(d.merged_into_id, d.id) FROM ai_models d WHERE d.id = :model)),
            sig AS (
                SELECT k.prediction_id,
                       string_agg(k.market || '|' || k.pick || '|' || coalesce(o.line::text, '') || '|' || o.odds_stage, ','
                                  ORDER BY k.market, k.pick, o.line, o.odds_stage) AS s
                FROM prediction_picks k JOIN prediction_odds o ON o.id = k.odds_id
                WHERE k.prediction_id IN (SELECT id FROM predictions WHERE match_id IN (SELECT id FROM key_matches)
                                          AND ai_model_id IN (SELECT id FROM key_models))
                GROUP BY k.prediction_id)
            SELECT p.id FROM predictions p
            JOIN sig a ON a.prediction_id = p.id
            JOIN sig b ON b.prediction_id = :self AND b.s = a.s
            WHERE p.match_id IN (SELECT id FROM key_matches) AND p.ai_model_id IN (SELECT id FROM key_models)
              AND p.prediction_type = :type AND coalesce(p.match_minute, -1) = :minute AND p.id <> :self
            ORDER BY p.predicted_at, p.id LIMIT 1
            """, new MapSqlParameterSource().addValue("match", p.getMatchId()).addValue("model", p.getAiModelId())
            .addValue("self", p.getId()).addValue("type", p.getPredictionType())
            .addValue("minute", p.getMatchMinute() == null ? -1 : p.getMatchMinute()), UUID.class);
        return twin.isEmpty() ? null : twin.getFirst();
    }

    /** Without an eventId the payload itself is the idempotency key, so resending the same JSON is a duplicate. */
    static String eventIdOf(PredictionRequest r, String payloadHash) {
        return r.eventId() != null ? r.eventId() : "auto-" + payloadHash.substring(0, 32);
    }

    /**
     * Models are created on first use and matched like providers: case-insensitive name, "1" = "1.0". Inside this transaction a concurrent first insert of the same model makes
     * ON CONFLICT wait for it, so the second lookup finds that row; a rejected prediction rolls its new model back.
     * A model merged into another (same provider, one level deep) lands on its target; after an unmerge the old name
     * finds its own row again, while the predictions stored in between stay on the target. Archived models still accept.
     */
    private AiModel model(UUID providerId, ModelRef ref) {
        AiModel found = models.findSameModel(providerId, ref.name(), ref.version()).orElseGet(() -> {
            models.insertIfMissing(providerId, ref.name(), ref.version());
            return models.findSameModel(providerId, ref.name(), ref.version()).orElseThrow();
        });
        return found.getMergedIntoId() == null ? found : models.findById(found.getMergedIntoId()).orElseThrow();
    }

    /**
     * The name to show for the model a stored prediction counts under (merge target, display name), as in the reports;
     * {@code fallback} when it cannot be found. For the live event, sent after the commit.
     */
    @Transactional(readOnly = true)
    public String modelNameOf(UUID predictionId, String fallback) {
        return jdbc.queryForList("SELECT " + Sql.MODEL_NAME + " FROM predictions p" + Sql.EFFECTIVE_MODEL_JOIN + "WHERE p.id = :id",
            Map.of("id", predictionId), String.class).stream().findFirst().orElse(fallback);
    }

    /** Used after a concurrent insert of the same eventId lost the race on the unique key. */
    @Transactional(readOnly = true)
    public Optional<PredictionResponse> findDuplicate(UUID providerId, PredictionRequest r, JsonNode rawPayload) {
        String hash = payloadHash(rawPayload);
        return predictions.findByProviderIdAndExternalEventId(providerId, eventIdOf(r, hash))
            .map(p -> duplicate(p, hash, legacyPayloadHash(rawPayload)));
    }

    private PredictionResponse duplicate(Prediction p, String hash, String legacyHash) {
        if (!p.getPayloadHash().equals(hash) && !p.getPayloadHash().equals(legacyHash)) {
            throw new ApiException(HttpStatus.CONFLICT, "EVENT_ID_REUSED",
                "eventId was already used for a different prediction payload; send a new eventId");
        }
        List<PickRef> refs = pickRepo.findByPredictionIdOrderByPickRankAsc(p.getId()).stream()
            .map(k -> new PickRef(k.getId(), k.getPickRank(), k.getMarket(), k.getPick(), k.getOddsId())).toList();
        Map<String, UUID> oddsIds = new LinkedHashMap<>();
        oddsRepo.findByPredictionIdOrderByMarketAscOddsStageAscSnapshotOrderAsc(p.getId())
            .forEach(o -> oddsIds.put(o.getOddsRef(), o.getId()));
        String externalMatchId = matches.findById(p.getMatchId()).map(Match::getExternalMatchId).orElse(null);
        return new PredictionResponse(p.getId(), p.getMatchId(), externalMatchId, true, refs, oddsIds, sameContentAs(p));
    }

    private static Prediction prediction(UUID providerId, UUID matchId, UUID modelId, PredictionRequest r, String eventId,
                                         Instant predictedAt, JsonNode rawPayload, String hash) {
        Prediction p = new Prediction();
        p.setProviderId(providerId);
        p.setMatchId(matchId);
        p.setAiModelId(modelId);
        p.setExternalEventId(eventId);
        p.setPredictionType(r.predictionType());
        p.setMatchMinute(r.matchMinute());
        Pair.apply(r.currentScore(), p::setCurrentHomeScore, p::setCurrentAwayScore);
        Pair.apply(r.currentCorners(), p::setCurrentHomeCorners, p::setCurrentAwayCorners);
        p.setPredictedAt(predictedAt);
        p.setPayload(rawPayload);
        p.setPayloadHash(hash);
        p.setMetadata(r.metadata());
        return p;
    }

    private static PredictionPick pick(UUID predictionId, UUID oddsId, PickInput in) {
        PredictionPick pick = new PredictionPick();
        pick.setPredictionId(predictionId);
        pick.setOddsId(oddsId);
        pick.setMarket(in.market());
        pick.setPick(in.pick());
        pick.setProbability(in.probability());
        pick.setPickRank(in.rank());
        return pick;
    }

    private static PredictionCorrectScore correctScore(UUID predictionId, CorrectScoreInput cs) {
        PredictionCorrectScore score = new PredictionCorrectScore();
        score.setPredictionId(predictionId);
        score.setHomeScore(cs.home());
        score.setAwayScore(cs.away());
        score.setProbability(cs.probability());
        return score;
    }

    private static PredictionOdds odds(UUID predictionId, OddsInput in) {
        PredictionOdds o = new PredictionOdds();
        o.setPredictionId(predictionId);
        o.setOddsRef(in.ref());
        o.setMarket(in.market());
        o.setOddsStage(in.stage());
        o.setSnapshotOrder(in.snapshotOrder() == null ? 1 : in.snapshotOrder());
        o.setLine(in.line());
        o.setLineDisplay(in.lineDisplay());
        o.setHomeOdds(in.homeOdds());
        o.setAwayOdds(in.awayOdds());
        o.setDrawOdds(in.drawOdds());
        o.setOverOdds(in.overOdds());
        o.setUnderOdds(in.underOdds());
        o.setSettlementBasis(in.settlementBasis() == null ? "FULL_MATCH" : in.settlementBasis());
        Pair.apply(in.scoreAtCapture(), o::setHomeScoreAtCapture, o::setAwayScoreAtCapture);
        Pair.apply(in.cornersAtCapture(), o::setHomeCornersAtCapture, o::setAwayCornersAtCapture);
        o.setCapturedAt(in.capturedAt());
        o.setExtra(in.extra());
        return o;
    }

    private static PredictionStats stats(UUID predictionId, StatsInput in) {
        PredictionStats s = new PredictionStats();
        s.setPredictionId(predictionId);
        if (in.possession() != null) {
            s.setPossessionHome(in.possession().home());
            s.setPossessionAway(in.possession().away());
        }
        Pair.apply(in.shots(), s::setShotsHome, s::setShotsAway);
        Pair.apply(in.shotsOnTarget(), s::setShotsOnTargetHome, s::setShotsOnTargetAway);
        Pair.apply(in.shotsOffTarget(), s::setShotsOffTargetHome, s::setShotsOffTargetAway);
        Pair.apply(in.corners(), s::setCornersHome, s::setCornersAway);
        Pair.apply(in.yellowCards(), s::setYellowCardsHome, s::setYellowCardsAway);
        Pair.apply(in.redCards(), s::setRedCardsHome, s::setRedCardsAway);
        s.setExtra(in.extra());
        return s;
    }

    private static PredictionSimulation simulation(UUID predictionId, SimulationInput in) {
        PredictionSimulation s = new PredictionSimulation();
        s.setPredictionId(predictionId);
        s.setMethod(in.method() == null ? "MONTE_CARLO" : in.method());
        s.setSimulationCount(in.simulationCount() == null ? DEFAULT_SIMULATION_COUNT : in.simulationCount());
        s.setRandomSeed(in.randomSeed());
        if (in.expectedRemainingGoals() != null) {
            s.setExpectedRemainingHomeGoals(in.expectedRemainingGoals().home());
            s.setExpectedRemainingAwayGoals(in.expectedRemainingGoals().away());
        }
        if (in.expectedRemainingCorners() != null) {
            s.setExpectedRemainingHomeCorners(in.expectedRemainingCorners().home());
            s.setExpectedRemainingAwayCorners(in.expectedRemainingCorners().away());
        }
        s.setAlgorithmVersion(in.algorithmVersion());
        s.setParameters(in.parameters());
        s.setProbabilities(in.probabilities());
        s.setCorrectScoreDistribution(in.correctScoreDistribution());
        return s;
    }

    /**
     * Hash of the canonical JSON, so a retry that an agent re-generated is still a duplicate: keys sorted, text values
     * cleaned ({@link TextRules#clean}) and instants in one form ("…+07:00" and "….000Z" of the same instant agree).
     */
    String payloadHash(JsonNode payload) {
        return keySortedHash(canonical(payload.deepCopy(), null));
    }

    /** The hash stored before UX-106; a retry of such a prediction must still be recognised. */
    private String legacyPayloadHash(JsonNode payload) {
        return keySortedHash(payload);
    }

    private static JsonNode canonical(JsonNode node, String field) {
        if (node.isTextual()) {
            String text = TextRules.clean(node.textValue());
            if (field != null && TIME_FIELDS.contains(field)) { // Set.of rejects contains(null)
                try {
                    text = Instant.parse(text).toString();
                } catch (DateTimeParseException notATime) {
                    // left as text; binding has already rejected it if it was a real time field
                }
            }
            return TextNode.valueOf(text);
        }
        if (node instanceof ArrayNode a) for (int i = 0; i < a.size(); i++) a.set(i, canonical(a.get(i), null));
        if (node instanceof ObjectNode o) o.properties().forEach(e -> e.setValue(canonical(e.getValue(), e.getKey())));
        return node;
    }

    private String keySortedHash(JsonNode payload) {
        try {
            Object plain = json.treeToValue(payload, Object.class);
            return sha256Hex(json.writer().with(SerializationFeature.ORDER_MAP_ENTRIES_BY_KEYS).writeValueAsBytes(plain));
        } catch (JsonProcessingException e) {
            throw new IllegalStateException(e);
        }
    }

    private static String sha256Hex(byte[] bytes) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }
}
