package com.db.kiragateway.service;

import com.db.kiragateway.dto.crawl.CrawlOddsResultRequest;
import com.db.kiragateway.repository.CrawlCallbackRepository;
import com.db.kiragateway.repository.EventClaimRepository;
import com.db.kiragateway.repository.OddsCrawlPersistRepository;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.jdbc.core.namedparam.SqlParameterSource;
import org.springframework.jdbc.core.simple.JdbcClient;

import java.util.Arrays;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.argThat;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.Mockito.inOrder;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/** Timeline rows are keyed by (event_id, market, seq): a repeated key is dropped silently by the batch helper. */
class OddsCrawlCallbackServiceTest {

    @Test
    @SuppressWarnings("unchecked")
    void timelineRowsGetUniqueSeqAndKeepTheScore() throws Exception {
        var repo = mock(OddsCrawlPersistRepository.class);
        when(repo.findEventPlayState(anyLong())).thenReturn(Optional.empty());
        var service = new OddsCrawlCallbackService(repo, mock(EventClaimRepository.class),
                mock(AiscoreMatchStatusLabelCache.class));
        var tick = """
                {"market":"%s","line":"2.5","priceA":"1.90","priceB":"1.95","crawledAt":"2026-01-01T20:00:00+07:00","score":"1-0"}""";
        var hdc = tick.formatted("hdc");
        var req = new ObjectMapper().readValue("""
                {"matchId":"m1","oddsTimeline":{"hdc":[%s,%s],"ou":[%s]}}""".formatted(hdc, hdc, tick.formatted("ou")),
                CrawlOddsResultRequest.class);

        service.persistOddsCrawlResult(5L, req);

        ArgumentCaptor<List<MapSqlParameterSource>> rows = ArgumentCaptor.forClass(List.class);
        verify(repo).batchInsertEventOddsTimeline(rows.capture());
        assertThat(rows.getValue().stream().map(p -> p.getValue("market") + ":" + p.getValue("seq")))
                .hasSize(3).doesNotHaveDuplicates();
        assertThat(rows.getValue()).allSatisfy(p -> assertThat(p.getValue("goal")).isEqualTo("1-0"));
    }

    @Test
    @SuppressWarnings("unchecked")
    void linesAreSavedAsNumbersInBothTables() throws Exception {
        var repo = mock(OddsCrawlPersistRepository.class);
        when(repo.findEventPlayState(anyLong())).thenReturn(Optional.empty());
        var req = new ObjectMapper().readValue("""
                {"odds":[{"type":"open","market":"hdc","line":"-0.5/1#+0.5/1","priceA":"0.9","priceB":"0.9"}],
                 "oddsTimeline":{"hdc":[{"market":"hdc","line":"-0.75","priceA":"0.9","priceB":"0.9"}]}}""",
                CrawlOddsResultRequest.class);

        new OddsCrawlCallbackService(repo, mock(EventClaimRepository.class), mock(AiscoreMatchStatusLabelCache.class))
                .persistOddsCrawlResult(5L, req);

        ArgumentCaptor<List<MapSqlParameterSource>> odds = ArgumentCaptor.forClass(List.class);
        ArgumentCaptor<List<MapSqlParameterSource>> timeline = ArgumentCaptor.forClass(List.class);
        verify(repo).batchInsertEventOdds(odds.capture());
        verify(repo).batchInsertEventOddsTimeline(timeline.capture());
        assertThat(odds.getValue().getFirst().getValue("line")).isEqualTo(new java.math.BigDecimal("-0.75"));
        assertThat(timeline.getValue().getFirst().getValue("line")).isEqualTo(new java.math.BigDecimal("-0.75"));
    }

    @Test
    void persistOddsForMarketReplacesThatMarketSoARetryDoesNotCollide() throws Exception {
        var jdbc = mock(NamedParameterJdbcTemplate.class);
        var timeline = List.of(new ObjectMapper().readValue("{}", com.db.kiragateway.dto.OddsTimelineItemDTO.class),
                new ObjectMapper().readValue("{}", com.db.kiragateway.dto.OddsTimelineItemDTO.class));

        new CrawlCallbackRepository(jdbc, mock(JdbcClient.class)).persistOddsForMarket(5L, "ou", timeline);

        var order = inOrder(jdbc);
        order.verify(jdbc).update(argThat((String sql) -> sql.contains("event_odds_timeline") && sql.contains(":market")),
                any(Map.class));
        var rows = ArgumentCaptor.forClass(SqlParameterSource[].class);
        order.verify(jdbc).batchUpdate(argThat((String sql) -> sql.contains("event_odds_timeline")), rows.capture());
        assertThat(Arrays.stream(rows.getValue()).map(p -> p.getValue("seq"))).containsExactly(0, 1);
    }
}
