package com.kira.smartlife.editorial.admin;

import com.kira.smartlife.publishing.ArticlePageAssembler;
import com.kira.smartlife.publishing.dto.PublicDtos.ArticlePage;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RestController;

/** Any revision rendered as the public page would show it (spec §4.2.2). Signed-in staff only; never cached. */
@RestController
public class PreviewController {

  private final ArticlePageAssembler assembler;

  public PreviewController(ArticlePageAssembler assembler) {
    this.assembler = assembler;
  }

  @GetMapping("/api/v1/admin/articles/{id}/revisions/{revisionId}/preview")
  ResponseEntity<ArticlePage> preview(@PathVariable long id, @PathVariable long revisionId) {
    return ResponseEntity.ok().header("Cache-Control", "private, no-store").header("X-Robots-Tag", "noindex")
        .body(assembler.article(id, revisionId));
  }
}
