package com.matchmind.match;

import com.matchmind.external.ExternalController;
import com.matchmind.external.ExternalDtos.MatchFeedRequest;
import com.matchmind.external.ExternalDtos.MatchFeedResponse;
import com.matchmind.external.ExternalDtos.PredictionResponse;
import com.matchmind.external.ExternalDtos.ResultRequest;
import com.matchmind.match.MatchResultService.ResultResponse;
import com.matchmind.match.WatchlistService.Watchlist;
import com.matchmind.provider.ProviderService;
import com.matchmind.security.ApiKeyAuthenticationFilter;
import com.matchmind.security.Principals.ProviderPrincipal;
import com.matchmind.shared.ApiException;
import com.matchmind.shared.ApiTypes.PageResponse;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.time.Instant;
import java.util.Map;
import java.util.UUID;

/**
 * The scheduled agent's API with no credentials at all (owner decision 2026-12-20: anyone with the URL may call it).
 * Each call goes through the same service, validation and audit as its admin or API-key twin. Providers are still
 * created only by an admin: a prediction for an unknown provider is refused.
 */
@RestController
@RequestMapping("/api/v1/public")
@RequiredArgsConstructor
@Tag(name = "Public agent API")
public class PublicAgentController {
    private final MatchFeedController feed;
    private final WatchlistService watchlist;
    private final MatchQueryService matches;
    private final ExternalController external;
    private final ProviderService providers;

    @PostMapping("/matches/feed")
    @Operation(summary = "Insert or update up to 30 AiScore matches with their odds (public)")
    public MatchFeedResponse feed(@Valid @RequestBody MatchFeedRequest r) {
        return feed.matches(r);
    }

    @PostMapping("/matches/feed/results")
    @Operation(summary = "Result of an AiScore match by its externalMatchId (public); FINISHED or CANCELLED settles its picks")
    public ResultResponse result(@Valid @RequestBody ResultRequest r) {
        return feed.result(r);
    }

    @GetMapping("/watchlist")
    @Operation(summary = "AiScore matches kicking off in [from, to) (at most 3 days), each with watched, and the watched leagues (public)")
    public Watchlist watchlist(@RequestParam Instant from, @RequestParam Instant to) {
        return watchlist.list(from, to);
    }

    @GetMapping("/matches/overdue")
    @Operation(summary = "Matches past kick-off with no result yet, with externalMatchId (public)")
    public PageResponse<Map<String, Object>> overdue(@RequestParam(required = false) String search,
                                                     @RequestParam(required = false) Integer page,
                                                     @RequestParam(required = false) Integer size) {
        return matches.list(search, null, null, null, null, null, true, false, page, size, null);
    }

    @PostMapping(value = "/predictions", consumes = MediaType.APPLICATION_JSON_VALUE)
    @Operation(summary = "Store a prediction for an existing provider (public); same body as /api/v1/external/predictions")
    public ResponseEntity<PredictionResponse> prediction(@RequestParam String provider,
                                                         @RequestParam(required = false) String model,
                                                         @RequestParam(required = false) String modelVersion,
                                                         @RequestBody String body, HttpServletRequest http) {
        String code = ApiKeyAuthenticationFilter.providerCode(provider);
        UUID id = code == null ? null : providers.resolve(code);
        if (id == null || !providers.exists(id)) {
            throw ApiException.badRequest("UNKNOWN_PROVIDER", "No such provider: an admin creates it on the Providers page");
        }
        return external.submitPrediction(new ProviderPrincipal(id, code), model, modelVersion, body, http);
    }
}
