package com.db.kiragateway.service;

import com.db.kiragateway.dto.crawl.CrawlEventResultDto;
import com.db.kiragateway.dto.crawl.CrawlIncidentsRequest;
import com.db.kiragateway.dto.crawl.CrawlMatchesRequest;
import com.db.kiragateway.repository.MatchPersistRepository;
import com.db.kiragateway.repository.OddsCrawlPersistRepository;
import com.fasterxml.jackson.databind.DeserializationFeature;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.validation.Validation;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.web.server.ResponseStatusException;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class MatchPersistServiceTest {

    private static final ObjectMapper JSON = new ObjectMapper()
            .configure(DeserializationFeature.FAIL_ON_UNKNOWN_PROPERTIES, false);

    private final MatchPersistRepository repo = mock(MatchPersistRepository.class);
    private final OddsCrawlPersistRepository resultRepo = mock(OddsCrawlPersistRepository.class);
    private final AiscoreMatchStatusLabelCache labels = mock(AiscoreMatchStatusLabelCache.class);
    private final MatchPersistService service = new MatchPersistService(repo, resultRepo, labels);

    /** Same JSON as kira-crawl-java GET /crawl/date/{date}; two clubs share a name but not an AiScore id. */
    @Test
    @SuppressWarnings("unchecked")
    void crawlerJsonIsSavedByAiscoreId() throws Exception {
        when(labels.resolveStatus(8, "FT")).thenReturn("FT");
        when(repo.selectLeagueIds(any())).thenReturn(Map.of("L1", 1));
        when(repo.selectTeamIds(any())).thenReturn(Map.of("T1", 11, "T2", 12));
        when(repo.selectEventIds(any())).thenReturn(Map.of("E1", 100L));
        var req = JSON.readValue("""
                {"date":"20200101","total":2,"events":[
                  {"league":{"externalId":"L1","leagueName":"Premier League","country":"England"},
                   "homeTeam":{"externalId":"T1","teamName":"Arsenal"},
                   "awayTeam":{"externalId":"T2","teamName":"Arsenal"},
                   "event":{"externalId":"E1","eventName":"A vs A","eventDate":"2020-01-01T17:00:00Z","status":"FT",
                            "statusId":8,"link":"/m/E1","hasOdds":true,"hasOddsCorner":false},
                   "result":{"ftHomeGoal":2,"ftHomeCorner":-1}},
                  {"event":{"externalId":"E2","eventName":"no date"}}]}""", CrawlMatchesRequest.class);

        var saved = service.saveMatches(req);

        assertThat(saved.eventIds()).containsExactly(Map.entry("E1", 100L));
        assertThat(saved.skipped()).containsExactly("E2");
        ArgumentCaptor<List<MapSqlParameterSource>> rows = ArgumentCaptor.forClass(List.class);
        verify(repo).insertTeams(rows.capture());
        assertThat(rows.getValue()).extracting(p -> p.getValue("external_id")).containsExactly("T1", "T2");
        verify(repo).upsertEvents(rows.capture());
        var event = rows.getValue().getFirst();
        assertThat(event.getValue("home_id")).isEqualTo(11);
        assertThat(event.getValue("away_id")).isEqualTo(12);
        assertThat(event.getValue("league_id")).isEqualTo(1);
        assertThat(event.getValue("has_odds")).isEqualTo(true);
        // stored in Asia/Ho_Chi_Minh local time whatever offset the crawler sends
        assertThat(event.getValue("event_date")).isEqualTo(LocalDateTime.of(2020, 1, 2, 0, 0));
        verify(resultRepo).upsertEventResults(Map.of(100L, req.events().getFirst().result()));
    }

    @Test
    void resultUpsertKeepsKnownStatsAndStoresNegativeAsUnknown() throws Exception {
        var jdbc = mock(NamedParameterJdbcTemplate.class);

        new OddsCrawlPersistRepository(jdbc).upsertEventResult(5L,
                JSON.readValue("{\"ftHomeCorner\":-1,\"ftHomeGoal\":0}", CrawlEventResultDto.class));

        var sql = ArgumentCaptor.forClass(String.class);
        var params = ArgumentCaptor.forClass(MapSqlParameterSource.class);
        verify(jdbc).update(sql.capture(), params.capture());
        assertThat(sql.getValue()).contains("ft_home_foul = coalesce(values(ft_home_foul), ft_home_foul)")
                .doesNotContain("= values(");
        assertThat(params.getValue().getValue("ft_home_corner")).isNull();
        assertThat(params.getValue().getValue("ft_home_goal")).isEqualTo(0);
    }

    @Test
    void incidentsReplaceTheOldOnesAndUnknownMatchIs404() throws Exception {
        var req = JSON.readValue("""
                {"incidents":[{"type":"red_card","minute":90,"minuteDisplay":"90+4","period":"2nd_half","teamSide":"away"}]}""",
                CrawlIncidentsRequest.class);
        when(repo.eventExists(5L)).thenReturn(true);

        service.saveIncidents(5L, req);
        verify(repo).replaceIncidents(eq(5L), anyList());

        assertThatThrownBy(() -> service.saveIncidents(6L, req)).isInstanceOf(ResponseStatusException.class);
        verify(repo, never()).replaceIncidents(eq(6L), anyList());
    }

    @Test
    void incidentWithUnknownTypeOrNoMinuteIsInvalid() throws Exception {
        try (var factory = Validation.buildDefaultValidatorFactory()) {
            var bad = JSON.readValue("{\"incidents\":[{\"type\":\"corner\",\"teamSide\":\"home\"}]}", CrawlIncidentsRequest.class);
            assertThat(factory.getValidator().validate(bad)).hasSize(2);
            assertThat(factory.getValidator().validate(new CrawlIncidentsRequest(null))).hasSize(1);
        }
    }
}
