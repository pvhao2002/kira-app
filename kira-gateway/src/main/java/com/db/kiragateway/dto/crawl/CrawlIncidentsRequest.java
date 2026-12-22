package com.db.kiragateway.dto.crawl;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

import java.util.List;

/** All goals and cards of one match. The allowed values are the enums of table event_incident. */
public record CrawlIncidentsRequest(@NotNull List<@NotNull @Valid Incident> incidents) {

    public record Incident(
            @NotNull @Pattern(regexp = "goal|yellow_card|red_card|second_yellow") String type,
            @NotNull @Min(0) @Max(200) Integer minute,
            @Size(max = 10) String minuteDisplay,
            @Pattern(regexp = "1st_half|2nd_half|extra_time_1|extra_time_2") String period,
            @NotNull @Pattern(regexp = "home|away") String teamSide,
            @Size(max = 100) String playerName,
            boolean penalty,
            boolean ownGoal
    ) {
    }
}
