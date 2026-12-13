package com.matchmind.prompt;

import com.matchmind.prompt.PromptService.PromptView;
import com.matchmind.security.Principals.UserPrincipal;
import com.matchmind.shared.ApiException;
import jakarta.servlet.http.HttpServletRequest;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import java.util.UUID;

/**
 * Turns a stored prompt into what a user pastes into an agent: the API base URL, the Google Sheet link, the prompt
 * version, today's TRACK RECORD and (admins only) the legacy shared agent key filled in.
 */
@Component
@RequiredArgsConstructor
public class PromptRenderer {
    /** Stored prompts name the agent key only by this placeholder; the key itself never reaches the database. */
    static final String API_KEY_PLACEHOLDER = "{{EXTERNAL_API_KEY}}";
    /** The Google Sheet that agents append unsent requests to; empty when none is set up. */
    static final String SHEET_URL_PLACEHOLDER = "{{MATCHMIND_SHEET_URL}}";
    /** The API origin agents call, e.g. https://match.example.org (no trailing slash). */
    static final String BASE_URL_PLACEHOLDER = "{{API_BASE_URL}}";
    /** The template's version, so what an agent writes (a GOALS row) says which version of the prompt made it. */
    static final String PROMPT_VERSION_PLACEHOLDER = "{{PROMPT_VERSION}}";
    /** The open AI parlay the agent's legs go to; filled only by POST /parlays/ai. */
    static final String PARLAY_ID_PLACEHOLDER = "{{PARLAY_ID}}";
    static final String PARLAY_TYPE = "AI_PARLAY";

    private final PromptService service;
    private final PromptTemplateRepository templates;
    private final TrackRecord trackRecord;
    @Value("${app.external-api-key:}")
    private String externalApiKey;
    @Value("${app.matchmind-sheet-url:}")
    private String sheetUrl;
    @Value("${app.public-base-url:}")
    private String publicBaseUrl;

    /** {@code keyRendered} is false when the agent key placeholder is still in the text (viewers, no shared key, or sharedKey=false). */
    public record AgentPrompt(String content, boolean keyRendered) {
    }

    /**
     * {@code sharedKey=false} always leaves the key placeholder: the Providers screen puts a per-provider key in
     * client-side, and that copy must never carry the shared key.
     */
    public AgentPrompt render(PromptView prompt, UserPrincipal me, HttpServletRequest http, boolean sharedKey) {
        String content = prompt.content();
        boolean keyRendered = sharedKey && "ADMIN".equals(me.role()) && !externalApiKey.isBlank();
        // The key goes in first, so a placeholder inside a request header value is never expanded into it.
        if (keyRendered) content = content.replace(API_KEY_PLACEHOLDER, externalApiKey);
        // Today's settled results, so each copy of the prompt carries the latest lessons.
        if (content.contains(TrackRecord.PLACEHOLDER)) content = content.replace(TrackRecord.PLACEHOLDER, trackRecord.text());
        // Without "?gid=0#gid=0": the sheet still opens, and Claude in Chrome withholds page text that carries a query string.
        String sheet = sheetUrl.replaceAll("[?#].*$", "");
        return new AgentPrompt(content.replace(SHEET_URL_PLACEHOLDER, sheet).replace(BASE_URL_PLACEHOLDER, baseUrl(http))
            .replace(PROMPT_VERSION_PLACEHOLDER, String.valueOf(prompt.version())), keyRendered);
    }

    /** The oldest template of a type as an agent gets it, for a public read. Never carries the shared key. */
    public String renderForProvider(String templateType, HttpServletRequest http) {
        UUID id = templates.findFirstByTemplateTypeOrderByCreatedAtAsc(templateType)
            .orElseThrow(() -> ApiException.notFound("PROMPT_NOT_FOUND", "There is no " + templateType + " prompt"))
            .getId();
        // No user: sharedKey=false never reads it.
        return render(service.get(id), null, http, false).content();
    }

    /** The AI Parlay Prompt for one open parlay. Never carries the shared key. */
    public String renderParlay(UUID parlayId, UserPrincipal me, HttpServletRequest http) {
        UUID id = templates.findFirstByTemplateTypeOrderByCreatedAtAsc(PARLAY_TYPE)
            .orElseThrow(() -> ApiException.notFound("PROMPT_NOT_FOUND", "There is no AI Parlay Prompt"))
            .getId();
        return render(service.get(id), me, http, false).content().replace(PARLAY_ID_PLACEHOLDER, parlayId.toString());
    }

    /** PUBLIC_BASE_URL when set; otherwise the origin the browser used (Host, and X-Forwarded-Proto behind nginx). */
    private String baseUrl(HttpServletRequest http) {
        if (!publicBaseUrl.isBlank()) return publicBaseUrl.replaceAll("/+$", "");
        String proto = http.getHeader("X-Forwarded-Proto");
        String scheme = "https".equalsIgnoreCase(proto) || "http".equalsIgnoreCase(proto) ? proto.toLowerCase() : http.getScheme();
        String host = http.getHeader("Host");
        if (host == null || !host.matches("[A-Za-z0-9.:\\[\\]-]{1,255}")) host = http.getServerName();
        return scheme + "://" + host;
    }
}
