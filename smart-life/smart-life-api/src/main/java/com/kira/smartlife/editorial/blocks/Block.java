package com.kira.smartlife.editorial.blocks;

import com.fasterxml.jackson.annotation.JsonSubTypes;
import com.fasterxml.jackson.annotation.JsonTypeInfo;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.util.List;

/**
 * Article content as typed blocks (spec §4.2.6). Only these shapes are stored and rendered; there is no raw HTML,
 * script or iframe anywhere. JSON {@code type} picks the record; unknown types and unknown fields are refused.
 */
@JsonTypeInfo(use = JsonTypeInfo.Id.NAME, property = "type")
@JsonSubTypes({
    @JsonSubTypes.Type(value = Block.Paragraph.class, name = "paragraph"),
    @JsonSubTypes.Type(value = Block.Heading.class, name = "heading"),
    @JsonSubTypes.Type(value = Block.ListBlock.class, name = "list"),
    @JsonSubTypes.Type(value = Block.Table.class, name = "table"),
    @JsonSubTypes.Type(value = Block.Image.class, name = "image"),
    @JsonSubTypes.Type(value = Block.Video.class, name = "video"),
    @JsonSubTypes.Type(value = Block.Faq.class, name = "faq"),
    @JsonSubTypes.Type(value = Block.Citation.class, name = "citation"),
    @JsonSubTypes.Type(value = Block.ProductRef.class, name = "product"),
    @JsonSubTypes.Type(value = Block.CollectionRef.class, name = "collection"),
    @JsonSubTypes.Type(value = Block.Checklist.class, name = "checklist")})
public sealed interface Block {

  String BLOCK_ID = "^[a-z0-9][a-z0-9-]{0,63}$";

  String blockId();

  /** Plain text with optional marks; {@code href} is https or an internal path. */
  record Inline(@NotNull @Size(max = 2000) String text, List<@Pattern(regexp = "bold|italic") String> marks,
                @Size(max = 2000) String href) {}

  record Paragraph(@NotNull @Pattern(regexp = BLOCK_ID) String blockId,
                   @NotEmpty @Size(max = 200) List<@Valid @NotNull Inline> inlines) implements Block {}

  record Heading(@NotNull @Pattern(regexp = BLOCK_ID) String blockId, @Min(2) @Max(4) int level,
                 @NotBlank @Size(max = 200) String text) implements Block {}

  record ListBlock(@NotNull @Pattern(regexp = BLOCK_ID) String blockId, boolean ordered,
                   @NotEmpty @Size(max = 100) List<@NotBlank @Size(max = 1000) String> items) implements Block {}

  record Table(@NotNull @Pattern(regexp = BLOCK_ID) String blockId, @Size(max = 200) String caption,
               @NotEmpty @Size(max = 8) List<@NotNull @Size(max = 200) String> header,
               @NotEmpty @Size(max = 50) List<@NotNull @Size(max = 8) List<@NotNull @Size(max = 500) String>> rows)
      implements Block {}

  record Image(@NotNull @Pattern(regexp = BLOCK_ID) String blockId, long mediaId,
               @NotBlank @Size(max = 300) String alt, @Size(max = 300) String caption) implements Block {}

  record Video(@NotNull @Pattern(regexp = BLOCK_ID) String blockId, @NotNull @Pattern(regexp = "youtube") String provider,
               @NotNull @Pattern(regexp = "^[A-Za-z0-9_-]{11}$") String videoId,
               @NotBlank @Size(max = 200) String title) implements Block {}

  record Faq(@NotNull @Pattern(regexp = BLOCK_ID) String blockId,
             @NotEmpty @Size(max = 30) List<@Valid @NotNull Qa> items) implements Block {}

  record Qa(@NotBlank @Size(max = 300) String question, @NotBlank @Size(max = 3000) String answer) {}

  record Citation(@NotNull @Pattern(regexp = BLOCK_ID) String blockId, @NotBlank @Size(max = 300) String source,
                  @Size(max = 2000) String url, @Size(max = 1000) String note) implements Block {}

  enum Selection { BEST_ELIGIBLE, LOCKED }

  /** A product CTA. LOCKED pins {@code variantId}; BEST_ELIGIBLE lets the offer policy pick, within it if given. */
  record ProductRef(@NotNull @Pattern(regexp = BLOCK_ID) String blockId, long productId, Long variantId,
                    @NotNull Selection selection, @Size(max = 500) String note) implements Block {}

  record CollectionRef(@NotNull @Pattern(regexp = BLOCK_ID) String blockId, long collectionId,
                       @Size(max = 500) String note) implements Block {}

  record Checklist(@NotNull @Pattern(regexp = BLOCK_ID) String blockId, @Size(max = 200) String title,
                   @NotEmpty @Size(max = 50) List<@NotBlank @Size(max = 500) String> items) implements Block {}
}
