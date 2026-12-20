package com.kira.smartlife.affiliate.csv;

import com.kira.smartlife.affiliate.csv.CsvImportService.CommitResult;
import com.kira.smartlife.affiliate.csv.CsvImportService.Preview;
import com.kira.smartlife.common.IdempotencyService;
import com.kira.smartlife.identity.CurrentActor;
import jakarta.servlet.http.HttpServletRequest;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

/** Dry-run CSV for EDITOR+, one-time commit for REVIEWER+ (spec §9.2). Upload size is capped at 2 MB by multipart. */
@RestController
@RequestMapping("/api/v1/admin/imports")
@PreAuthorize("hasRole('EDITOR')")
public class ImportController {

  private final CsvImportService imports;
  private final IdempotencyService idempotency;

  public ImportController(CsvImportService imports, IdempotencyService idempotency) {
    this.imports = imports;
    this.idempotency = idempotency;
  }

  @PostMapping("/preview")
  Preview preview(@RequestParam("file") MultipartFile file, @AuthenticationPrincipal CurrentActor actor)
      throws IOException {
    return imports.preview(file.getBytes(), actor.id());
  }

  @PostMapping("/{id}/commit")
  @PreAuthorize("hasRole('REVIEWER')")
  CommitResult commit(@PathVariable long id, @AuthenticationPrincipal CurrentActor actor, HttpServletRequest req) {
    String key = IdempotencyService.requireKey(req);
    return idempotency.run(key, actor.id(), "POST /api/v1/admin/imports/{id}/commit",
        String.valueOf(id).getBytes(StandardCharsets.UTF_8), CommitResult.class, () -> imports.commit(id, actor.id()));
  }
}
