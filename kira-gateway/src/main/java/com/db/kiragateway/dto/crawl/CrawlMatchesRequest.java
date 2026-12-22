package com.db.kiragateway.dto.crawl;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import jakarta.validation.constraints.NotNull;

import java.util.List;

/** Same shape as kira-crawl-java GET /crawl/date/{date}, so its response can be posted as is. */
@JsonIgnoreProperties(ignoreUnknown = true)
public record CrawlMatchesRequest(@NotNull List<@NotNull Match> events) {

    @JsonIgnoreProperties(ignoreUnknown = true)
    public record Match(League league, Team homeTeam, Team awayTeam, Event event, CrawlEventResultDto result) {
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    public record League(String externalId, String leagueName, String logoUrl, String country, String countryCodeShort,
                         Integer hasStats, String slug, Integer sportId, String color) {
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    public record Team(String externalId, String teamName, String logoUrl, Integer sportId) {
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    public record Event(String externalId, String eventName, String eventDate, String status, Integer statusId,
                        String link, Boolean hasOdds, Boolean hasOddsCorner) {
    }
}
