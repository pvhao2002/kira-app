package com.queue.kiraqueue.service;

import com.queue.kiraqueue.crawl.DateCrawlService;
import com.queue.kiraqueue.crawl.EventCrawlService;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.mockito.InOrder;
import org.springframework.jdbc.core.ResultSetExtractor;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.jdbc.core.namedparam.SqlParameterSource;

import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.argThat;
import static org.mockito.Mockito.inOrder;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class CrawServiceV2ExtensionPathTest {

    private final NamedParameterJdbcTemplate jdbc = mock(NamedParameterJdbcTemplate.class);

    @Test
    void persistDateWithNullEventsUpsertsRowThenMarksDoneWithZeroEvents() {
        var service = new CrawDateServiceV2(jdbc, mock(DateCrawlService.class), mock(AiscoreMatchStatusLabelCache.class));

        service.persistDate("20260101", null);

        InOrder order = inOrder(jdbc);
        order.verify(jdbc).update(
                argThat((String sql) -> sql.contains("insert into crawl_date")),
                argThat((SqlParameterSource p) -> "20260101".equals(p.getValue("date"))));
        var params = ArgumentCaptor.forClass(SqlParameterSource.class);
        order.verify(jdbc).update(argThat((String sql) -> sql.contains("update crawl_date")), params.capture());
        var p = (MapSqlParameterSource) params.getValue();
        assertThat(p.getValue("date")).isEqualTo("20260101");
        assertThat(p.getValue(CrawDateServiceV2.STATUS)).isEqualTo(CrawDateServiceV2.DONE);
        assertThat(p.getValue(CrawDateServiceV2.TOTAL_EVENTS)).isEqualTo(0);
    }

    @Test
    void persistDateRunsInOneTransaction() throws Exception {
        var method = CrawDateServiceV2.class.getMethod("persistDate", String.class, java.util.List.class);
        assertThat(method.isAnnotationPresent(org.springframework.transaction.annotation.Transactional.class)).isTrue();
    }

    @Test
    void persistDateUpsertsEventsSortedByExternalIdForStableLockOrder() {
        var service = new CrawDateServiceV2(jdbc, mock(DateCrawlService.class), mock(AiscoreMatchStatusLabelCache.class));

        service.persistDate("20260101", java.util.List.of(bundle("e2"), bundle("e1"), bundle("e3")));

        var batch = ArgumentCaptor.forClass(SqlParameterSource[].class);
        verify(jdbc).batchUpdate(argThat((String sql) -> sql.contains("insert into events")), batch.capture());
        assertThat(java.util.Arrays.stream(batch.getValue()).map(p -> p.getValue("exid")))
                .containsExactly("e1", "e2", "e3");
    }

    @Test
    @SuppressWarnings("unchecked")
    void persistDateKeepsTeamsThatShareANameApartByExternalId() {
        when(jdbc.query(argThat((String sql) -> sql != null && sql.contains("from teams")), any(Map.class),
                any(ResultSetExtractor.class))).thenReturn(Map.of("tb", 8, "ta", 7));
        var service = new CrawDateServiceV2(jdbc, mock(DateCrawlService.class), mock(AiscoreMatchStatusLabelCache.class));
        var b = new com.queue.kiraqueue.dto.aiscore.CrawledMatchBundleDto(null, team("tb", "Arsenal"), team("ta", "Arsenal"),
                event("e1"), null);

        service.persistDate("20260101", java.util.List.of(b));

        var teams = ArgumentCaptor.forClass(SqlParameterSource[].class);
        verify(jdbc).batchUpdate(argThat((String sql) -> sql.contains("into teams")), teams.capture());
        assertThat(java.util.Arrays.stream(teams.getValue()).map(p -> p.getValue("external_id")))
                .containsExactly("ta", "tb"); // sorted: stable lock order
        var events = ArgumentCaptor.forClass(SqlParameterSource[].class);
        verify(jdbc).batchUpdate(argThat((String sql) -> sql.contains("insert into events")), events.capture());
        assertThat(events.getValue()[0].getValue("home_id")).isEqualTo(8);
        assertThat(events.getValue()[0].getValue("away_id")).isEqualTo(7);
    }

    @Test
    @SuppressWarnings("unchecked")
    void persistDateStoresNegativeStatsAsUnknownNotZero() {
        when(jdbc.query(argThat((String sql) -> sql != null && sql.contains("from events")), any(Map.class),
                any(RowMapper.class))).thenReturn(java.util.List.<Object>of(new Object[][]{{"e1", 99L}}));
        var service = new CrawDateServiceV2(jdbc, mock(DateCrawlService.class), mock(AiscoreMatchStatusLabelCache.class));
        var result = new com.queue.kiraqueue.mapper.MatchMapper().mapResultForDatabase(
                java.util.List.of(2, 1, 0, 3, -1), java.util.List.of(0, 0, 0, 1, -1));

        service.persistDate("20260101", java.util.List.of(
                new com.queue.kiraqueue.dto.aiscore.CrawledMatchBundleDto(null, null, null, event("e1"), result)));

        var results = ArgumentCaptor.forClass(SqlParameterSource[].class);
        verify(jdbc).batchUpdate(argThat((String sql) -> sql.contains("into event_result")), results.capture());
        assertThat(results.getValue()[0].getValue("ftHomeGoal")).isEqualTo(2);
        assertThat(results.getValue()[0].getValue("ftHomeCorner")).isNull();
        assertThat(results.getValue()[0].getValue("ftAwayCorner")).isNull();
    }

    @Test
    void persistCrawlResultNumbersTimelineRowsWithoutCollision() {
        var service = new CrawEventServiceV2(jdbc, mock(EventCrawlService.class));

        service.persistCrawlResult(5L, new com.queue.kiraqueue.dto.aiscore.MatchOddsResponseDto("e1", null, null,
                java.util.List.of(), new com.queue.kiraqueue.dto.aiscore.CrawlOddsTimelineGroupDto(
                java.util.List.of(tick("hdc"), tick("hdc")), java.util.List.of(tick("ou")), null), null));

        var rows = ArgumentCaptor.forClass(SqlParameterSource[].class);
        verify(jdbc).batchUpdate(argThat((String sql) -> sql.contains("into event_odds_timeline") && sql.contains(":seq")),
                rows.capture());
        // same tick twice in one market: the primary key (event_id, market, seq) must still differ
        assertThat(java.util.Arrays.stream(rows.getValue()).map(p -> p.getValue("market") + ":" + p.getValue("seq")))
                .hasSize(3).doesNotHaveDuplicates();
    }

    @Test
    @SuppressWarnings("unchecked")
    void persistCrawlResultLocksEventRowBeforeTouchingOdds() {
        var service = new CrawEventServiceV2(jdbc, mock(EventCrawlService.class));

        service.persistCrawlResult(5L, new com.queue.kiraqueue.dto.aiscore.MatchOddsResponseDto(
                "e1", null, null, java.util.List.of(), null, null));

        InOrder order = inOrder(jdbc);
        order.verify(jdbc).queryForList(argThat((String sql) -> sql.contains("for update")),
                argThat((Map<String, ?> p) -> Long.valueOf(5L).equals(p.get("event_id"))), any(Class.class));
        order.verify(jdbc).update(argThat((String sql) -> sql.contains("delete from event_odds_timeline")), any(Map.class));
    }

    @Test
    void persistCrawlResultSavesLinesAsNumbers() {
        var service = new CrawEventServiceV2(jdbc, mock(EventCrawlService.class));

        service.persistCrawlResult(5L, new com.queue.kiraqueue.dto.aiscore.MatchOddsResponseDto("e1", null, null,
                java.util.List.of(new com.queue.kiraqueue.dto.aiscore.CrawlOddsSnapshotDto(
                        "open", "hdc", "-0.5/1#+0.5/1", "1.90", "1.95")),
                new com.queue.kiraqueue.dto.aiscore.CrawlOddsTimelineGroupDto(null, java.util.List.of(tick("ou")), null), null));

        var odds = ArgumentCaptor.forClass(SqlParameterSource[].class);
        verify(jdbc).batchUpdate(argThat((String sql) -> sql.contains("into event_odds ") || sql.contains("into event_odds(")),
                odds.capture());
        assertThat((java.math.BigDecimal) odds.getValue()[0].getValue("line")).isEqualByComparingTo("-0.75");
        var timeline = ArgumentCaptor.forClass(SqlParameterSource[].class);
        verify(jdbc).batchUpdate(argThat((String sql) -> sql.contains("into event_odds_timeline")), timeline.capture());
        assertThat((java.math.BigDecimal) timeline.getValue()[0].getValue("line")).isEqualByComparingTo("2.5");
    }

    private static com.queue.kiraqueue.dto.aiscore.CrawledMatchBundleDto bundle(String exid) {
        return new com.queue.kiraqueue.dto.aiscore.CrawledMatchBundleDto(null, null, null, event(exid), null);
    }

    private static com.queue.kiraqueue.dto.aiscore.CrawlEventDto event(String exid) {
        return new com.queue.kiraqueue.dto.aiscore.CrawlEventDto(exid, null, null, null, "n",
                "2026-01-01T20:00:00+07:00", "NS", 1, "l", 1, true, false);
    }

    private static com.queue.kiraqueue.dto.aiscore.CrawlTeamDto team(String externalId, String name) {
        return new com.queue.kiraqueue.dto.aiscore.CrawlTeamDto(externalId, name, null, 1);
    }

    private static com.queue.kiraqueue.dto.aiscore.CrawlOddsTimelineItemDto tick(String market) {
        return new com.queue.kiraqueue.dto.aiscore.CrawlOddsTimelineItemDto(market, "2.5", "1.90", "1.95", "10",
                "2026-01-01T20:00:00+07:00", "0-0", 2);
    }

    @Test
    @SuppressWarnings("unchecked")
    void loadEventRowByExternalIdFiltersOnExternalId() {
        var service = new CrawEventServiceV2(jdbc, mock(EventCrawlService.class));

        assertThat(service.loadEventRowByExternalId("e1")).isNull();

        var sql = ArgumentCaptor.forClass(String.class);
        var params = ArgumentCaptor.forClass(Map.class);
        verify(jdbc).query(sql.capture(), params.capture(), any(RowMapper.class));
        assertThat(sql.getValue()).contains("where e.external_id = :externalId").doesNotContain(":eventId");
        assertThat(params.getValue()).containsEntry("externalId", "e1");
    }
}
