package com.kira.memory.media;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api")
public class MediaController {
    private final MediaService media;

    public MediaController(MediaService media) {
        this.media = media;
    }

    public record UpdateMedia(String caption, Long groupId) {
    }

    public record MoveMedia(List<Long> ids, Long groupId) {
    }

    public record DeleteMedia(@NotNull @Size(min = 1, max = 200) List<@NotNull Long> ids) {
    }

    public record Ids(List<Long> ids) {
    }

    @GetMapping("/media")
    MediaService.Page list(@RequestParam(required = false) Long groupId,
                           @RequestParam(defaultValue = "false") boolean ungrouped,
                           @RequestParam(required = false) Long similarGroup,
                           @RequestParam(defaultValue = "false") boolean similar,
                           @RequestParam(required = false) String cursor, @RequestParam(defaultValue = "60") int limit) {
        return media.list(groupId, ungrouped, similarGroup, similar, cursor, limit);
    }

    @GetMapping("/media/on-this-day")
    Map<String, List<MediaService.MediaView>> onThisDay() {
        return Map.of("items", media.onThisDay());
    }

    @PutMapping("/admin/media/{id}")
    MediaService.MediaView update(@PathVariable long id, @RequestBody UpdateMedia req) {
        return media.update(id, req.caption(), req.groupId());
    }

    @PostMapping("/admin/media/{id}/not-similar")
    MediaService.MediaView notSimilar(@PathVariable long id) {
        return media.notSimilar(id);
    }

    @PostMapping("/admin/media/move")
    Map<String, Integer> move(@RequestBody MoveMedia req) {
        return Map.of("moved", media.move(req.ids(), req.groupId()));
    }

    @DeleteMapping("/admin/media/{id}")
    void delete(@PathVariable long id) {
        media.delete(id);
    }

    /** Moves to the trash; {@code deleted} counts what was moved. */
    @PostMapping("/admin/media/delete")
    Map<String, Integer> trash(@Valid @RequestBody DeleteMedia req) {
        return Map.of("deleted", media.trash(req.ids()));
    }

    @PostMapping("/admin/media/restore")
    Map<String, Integer> restore(@RequestBody Ids req) {
        return Map.of("restored", media.restore(req.ids()));
    }

    @GetMapping("/admin/trash")
    Map<String, List<MediaService.MediaView>> trash() {
        return Map.of("items", media.trashed());
    }

    /** Deletes trashed items for good: storage, then the row, then Cloudflare's cache. */
    @PostMapping("/admin/trash/purge")
    Map<String, Integer> purge(@Valid @RequestBody DeleteMedia req) {
        return Map.of("deleted", media.deleteAll(req.ids()));
    }
}
