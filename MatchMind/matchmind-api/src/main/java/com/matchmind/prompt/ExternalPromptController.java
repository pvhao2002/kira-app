package com.matchmind.prompt;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import lombok.RequiredArgsConstructor;
import org.springframework.http.MediaType;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * The prediction prompt as plain text, public like the ping (SecurityConfig, ApiKeyAuthenticationFilter): a scheduled
 * agent fetches it with curl because the browser tools withhold long pages of it. It never carries a key. Not in
 * ExternalController, whose JSON {@code consumes} would answer a GET without Content-Type with 415.
 */
@RestController
@RequiredArgsConstructor
@Tag(name = "External AI callbacks")
public class ExternalPromptController {
    public static final String PATH = "/api/v1/external/prompts/prediction";
    private final PromptRenderer renderer;

    @GetMapping(value = PATH, produces = MediaType.TEXT_PLAIN_VALUE)
    @Operation(summary = "The AI_PREDICTION prompt as an agent gets it, as plain text (public, never carries a key)")
    public String prediction(HttpServletRequest http) {
        return renderer.renderForProvider("AI_PREDICTION", http);
    }
}
