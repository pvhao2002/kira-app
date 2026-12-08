package com.matchmind.prompt;

import com.matchmind.prompt.PromptRenderer.AgentPrompt;
import com.matchmind.prompt.PromptService.CreatePrompt;
import com.matchmind.prompt.PromptService.PromptView;
import com.matchmind.prompt.PromptService.RestoreRequest;
import com.matchmind.prompt.PromptService.UpdatePrompt;
import com.matchmind.prompt.PromptService.VersionSummary;
import com.matchmind.prompt.PromptService.VersionView;
import com.matchmind.security.Principals.UserPrincipal;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1/prompts")
@RequiredArgsConstructor
@Tag(name = "Prompt templates")
public class PromptController {
    private final PromptService service;
    private final PromptRenderer renderer;

    @GetMapping
    public List<PromptView> list() {
        return service.list();
    }

    @GetMapping("/{id}")
    public PromptView get(@PathVariable UUID id) {
        return service.get(id);
    }

    /**
     * What a user pastes into an agent: the prompt with the API base URL and the Google Sheet link filled in, and for
     * admins the legacy shared agent key while EXTERNAL_API_KEY is set. Viewers never see the key; {@code keyRendered}
     * tells the UI the placeholder is left. {@code sharedKey=false} always leaves it: the Providers screen puts a
     * per-provider key in client-side, and that copy must never carry the shared key.
     */
    @GetMapping("/{id}/for-agent")
    @Operation(summary = "Prompt text with the API base URL, the Google Sheet link and (admins only) the agent key filled in")
    public AgentPrompt forAgent(@PathVariable UUID id, @RequestParam(defaultValue = "true") boolean sharedKey,
                                @AuthenticationPrincipal UserPrincipal me, HttpServletRequest http) {
        return renderer.render(service.get(id), me, http, sharedKey);
    }

    @GetMapping("/{id}/versions")
    @Operation(summary = "Saved versions of the template, newest first (without their text)")
    public List<VersionSummary> versions(@PathVariable UUID id) {
        return service.versions(id);
    }

    @GetMapping("/{id}/versions/{version}")
    public VersionView version(@PathVariable UUID id, @PathVariable int version) {
        return service.version(id, version);
    }

    @PostMapping("/{id}/versions/{version}/restore")
    @Operation(summary = "Save an old version again as the newest version (admin)")
    public PromptView restore(@PathVariable UUID id, @PathVariable int version, @Valid @RequestBody RestoreRequest r,
                              @AuthenticationPrincipal UserPrincipal me) {
        return service.restore(id, version, r, me.id());
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public PromptView create(@Valid @RequestBody CreatePrompt r, @AuthenticationPrincipal UserPrincipal me) {
        return service.create(r, me.id());
    }

    @PutMapping("/{id}")
    public PromptView update(@PathVariable UUID id, @Valid @RequestBody UpdatePrompt r, @AuthenticationPrincipal UserPrincipal me) {
        return service.update(id, r, me.id());
    }
}
