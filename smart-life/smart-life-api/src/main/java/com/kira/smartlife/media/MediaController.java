package com.kira.smartlife.media;

import com.kira.smartlife.common.DomainException;
import com.kira.smartlife.common.ETags;
import com.kira.smartlife.common.PageDto;
import com.kira.smartlife.identity.CurrentActor;
import com.kira.smartlife.media.MediaService.Asset;
import com.kira.smartlife.media.MediaService.Upload;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.io.IOException;
import java.time.Instant;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** EDITOR+ uploads and completes media; revoke is the ADMIN emergency path (spec §9.2, §12). */
@RestController
@RequestMapping("/api/v1/admin/media")
@PreAuthorize("hasRole('EDITOR')")
public class MediaController {

  public record UploadRequest(@NotNull String mimeType, @NotNull Long sizeBytes, @Size(max = 500) String rights,
                              Instant rightsExpireAt, @Size(max = 300) String alt) {}

  public record MetaWrite(@Size(max = 500) String rights, Instant rightsExpireAt, @Size(max = 300) String alt) {}

  public record RevokeRequest(@NotBlank @Size(max = 500) String reason) {}

  private final MediaService media;
  private final ObjectProvider<LocalMediaStore> local;

  public MediaController(MediaService media, ObjectProvider<LocalMediaStore> local) {
    this.media = media;
    this.local = local;
  }

  @PostMapping("/uploads")
  ResponseEntity<Upload> upload(@Valid @RequestBody UploadRequest body, @AuthenticationPrincipal CurrentActor actor) {
    return ResponseEntity.status(HttpStatus.CREATED).body(media.createUpload(body.mimeType(), body.sizeBytes(),
        body.rights(), body.rightsExpireAt(), body.alt(), actor.id()));
  }

  /** Dev only: the target of LocalMediaStore's signed upload URLs. With R2 the browser PUTs to R2 directly. */
  @PutMapping(LocalMediaStore.UPLOAD_SUBPATH)
  ResponseEntity<Void> localUpload(@RequestParam String key, @RequestParam long expires, @RequestParam String sig,
                                   HttpServletRequest req) throws IOException {
    LocalMediaStore store = local.getIfAvailable();
    if (store == null) {
      throw new DomainException(HttpStatus.NOT_FOUND, "NOT_FOUND", "Không tìm thấy.");
    }
    store.acceptUpload(key, expires, sig, req.getInputStream(), MediaService.MAX_BYTES);
    return ResponseEntity.noContent().build();
  }

  @GetMapping
  PageDto<Asset> list(@RequestParam(required = false) @Pattern(regexp = "PENDING|READY|DELETED|REVOKED") String status,
                      @RequestParam(defaultValue = "0") @Min(0) int page,
                      @RequestParam(defaultValue = "20") @Min(1) @Max(100) int size) {
    return new PageDto<>(media.list(status, page, size), page, size);
  }

  @GetMapping("/{id}")
  ResponseEntity<Asset> get(@PathVariable long id) {
    return ok(media.find(id));
  }

  @PatchMapping("/{id}")
  ResponseEntity<Asset> update(@PathVariable long id, @Valid @RequestBody MetaWrite body,
                               @AuthenticationPrincipal CurrentActor actor, HttpServletRequest req) {
    return ok(media.updateMeta(id, ETags.requireIfMatch(req), body.rights(), body.rightsExpireAt(), body.alt(),
        actor.id()));
  }

  @PostMapping("/{id}/complete")
  ResponseEntity<Asset> complete(@PathVariable long id, @AuthenticationPrincipal CurrentActor actor) {
    return ok(media.complete(id, actor.id()));
  }

  @DeleteMapping("/{id}")
  ResponseEntity<Void> delete(@PathVariable long id, @AuthenticationPrincipal CurrentActor actor,
                              HttpServletRequest req) {
    media.delete(id, ETags.requireIfMatch(req), actor.id());
    return ResponseEntity.noContent().build();
  }

  @PostMapping("/{id}/revoke")
  @PreAuthorize("hasRole('ADMIN')")
  ResponseEntity<Void> revoke(@PathVariable long id, @Valid @RequestBody RevokeRequest body,
                              @AuthenticationPrincipal CurrentActor actor, HttpServletRequest req) {
    media.revoke(id, ETags.requireIfMatch(req), body.reason(), actor.id());
    return ResponseEntity.noContent().build();
  }

  private static ResponseEntity<Asset> ok(Asset a) {
    return ResponseEntity.ok().eTag(ETags.of(a.version())).body(a);
  }
}
