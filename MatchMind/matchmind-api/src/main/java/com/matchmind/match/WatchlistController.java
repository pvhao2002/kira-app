package com.matchmind.match;

import com.matchmind.match.WatchlistService.DueMatch;
import com.matchmind.match.WatchlistService.Watchlist;
import com.matchmind.security.ApiKeyAuthenticationFilter;
import com.matchmind.security.Principals.UserPrincipal;
import com.matchmind.shared.ApiException;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

/** Admin: pick the AiScore leagues and matches the prediction job predicts, and the job's list of what is due. */
@RestController
@RequestMapping("/api/v1/watchlist")
@RequiredArgsConstructor
@PreAuthorize("hasRole('ADMIN')")
@Tag(name = "Watchlist")
public class WatchlistController {
    private final WatchlistService service;

    public record LeagueRequest(@NotBlank @Size(max = 160) String league, @NotNull Boolean watched) {
    }

    /** {@code watched}: true or false overrides the league, null follows it again. */
    public record MatchRequest(Boolean watched) {
    }

    @GetMapping
    @Operation(summary = "AiScore feed matches kicking off in [from, to) (at most 3 days) and the watched leagues")
    public Watchlist list(@RequestParam Instant from, @RequestParam Instant to) {
        return service.list(from, to);
    }

    @PutMapping("/leagues")
    @Operation(summary = "Watch or unwatch a league: all its matches, today and later")
    public void league(@Valid @RequestBody LeagueRequest r, @AuthenticationPrincipal UserPrincipal me) {
        service.watchLeague(r.league().trim(), r.watched(), me.id());
    }

    @PutMapping("/matches/{id}")
    @Operation(summary = "Watch or leave out one match; watched null follows its league again")
    public void match(@PathVariable UUID id, @RequestBody MatchRequest r, @AuthenticationPrincipal UserPrincipal me) {
        service.watchMatch(id, r.watched(), me.id());
    }

    @GetMapping("/due")
    @Operation(summary = "Watched matches the agent (provider code) still has to predict now: PRE_MATCH or LIVE")
    public List<DueMatch> due(@RequestParam String provider) {
        String code = ApiKeyAuthenticationFilter.providerCode(provider);
        if (code == null) throw ApiException.badRequest("INVALID_PROVIDER", "Provider must be 2-64 characters: a-z, 0-9, '-' or '_'");
        return service.due(code);
    }
}
