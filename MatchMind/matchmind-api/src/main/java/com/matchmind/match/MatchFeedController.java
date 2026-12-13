package com.matchmind.match;

import com.matchmind.external.ExternalDtos.MatchFeedRequest;
import com.matchmind.external.ExternalDtos.MatchFeedResponse;
import com.matchmind.external.ExternalDtos.ResultRequest;
import com.matchmind.match.MatchResultService.ResultResponse;
import com.matchmind.provider.ProviderService;
import com.matchmind.shared.ApiException;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.UUID;

/**
 * The AiScore feed, posted by Claude desktop from the admin's signed-in MatchMind tab in Chrome
 * (docs/agents/aiscore-odds-feed.md): no API key, the admin's session is the credential (POST /api/v1/** is ADMIN).
 * Every match belongs to the provider {@value #PROVIDER}, created on its first accepted match.
 */
@RestController
@RequestMapping("/api/v1/matches/feed")
@RequiredArgsConstructor
@Tag(name = "Matches")
public class MatchFeedController {
    public static final String PROVIDER = "aiscore";
    private final MatchFeedService feed;
    private final MatchResultService results;
    private final ProviderService providers;

    @PostMapping
    @Operation(summary = "Insert or update up to 30 AiScore matches that have odds, with their odds and live stats (admin)")
    public MatchFeedResponse matches(@Valid @RequestBody MatchFeedRequest r) {
        return feed.ingest(providers.resolve(PROVIDER), PROVIDER, r);
    }

    @PostMapping("/results")
    @Operation(summary = "Result of an AiScore match by its externalMatchId (admin); FINISHED or CANCELLED settles its picks")
    public ResultResponse result(@Valid @RequestBody ResultRequest r) {
        if (r.externalMatchId() == null || r.matchId() != null || r.predictionId() != null) {
            throw ApiException.badRequest("VALIDATION_ERROR", "Name the match by externalMatchId only");
        }
        UUID provider = providers.resolve(PROVIDER);
        return results.apply(provider, r, null, true); // the admin is a trusted source: shared across the fixture
    }
}
