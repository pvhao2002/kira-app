package com.kira.smartlife.editorial.blocks;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.catchThrowableOfType;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.kira.smartlife.common.ApiError;
import com.kira.smartlife.common.DomainException;
import com.kira.smartlife.support.PostgresTestBase;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.test.context.jdbc.Sql;

@Sql(scripts = "/fixtures/core.sql", executionPhase = Sql.ExecutionPhase.BEFORE_TEST_CLASS)
class BlockValidatorTest extends PostgresTestBase {

  @Autowired BlockValidator validator;
  @Autowired ObjectMapper json;

  JsonNode blocks(String array) throws Exception {
    return json.readTree(array);
  }

  List<String> fields(String array) throws Exception {
    DomainException e = catchThrowableOfType(DomainException.class, () -> validator.parse(blocks(array)));
    assertThat(e).as("expected a validation error").isNotNull();
    assertThat(e.code()).isEqualTo("BLOCKS_INVALID");
    return e.fieldErrors().stream().map(ApiError.FieldError::field).toList();
  }

  @Test
  void validDocumentParsesToTypedBlocks() throws Exception {
    List<Block> parsed = validator.parse(blocks("""
        [{"type":"heading","blockId":"h1","level":2,"text":"Chọn đèn bàn"},
         {"type":"paragraph","blockId":"p1","inlines":[{"text":"Xem "},
           {"text":"hướng dẫn","marks":["bold"],"href":"/bai-viet/chon-den"}]},
         {"type":"product","blockId":"desk-choice-01","productId":101,"variantId":201,"selection":"BEST_ELIGIBLE",
          "note":"Kiểm tra chiều sâu chân đế."},
         {"type":"video","blockId":"v1","provider":"youtube","videoId":"dQw4w9WgXcQ","title":"Demo"},
         {"type":"faq","blockId":"f1","items":[{"question":"Có cần đèn 4000K?","answer":"Không bắt buộc."}]}]"""));
    assertThat(parsed).hasSize(5);
    assertThat(parsed.get(2)).isInstanceOf(Block.ProductRef.class);
    assertThat(((Block.ProductRef) parsed.get(2)).selection()).isEqualTo(Block.Selection.BEST_ELIGIBLE);
  }

  @Test
  void constraintMessagesAreVietnamese() throws Exception {
    DomainException e = catchThrowableOfType(DomainException.class, () -> validator.parse(blocks("""
        [{"type":"heading","blockId":"h1","level":2,"text":" "},
         {"type":"list","blockId":"l1","ordered":false,"items":[]}]""")));
    assertThat(e.fieldErrors()).extracting(ApiError.FieldError::message)
        .containsExactlyInAnyOrder("Không được để trống.", "Không được để trống.");
  }

  @Test
  void scriptOrIframeContentRejected() throws Exception {
    assertThat(fields("""
        [{"type":"paragraph","blockId":"p1","inlines":[{"text":"<script>alert(1)</script>"}]},
         {"type":"heading","blockId":"h1","level":2,"text":"<iframe src=x>"},
         {"type":"paragraph","blockId":"p2","inlines":[{"text":"x","href":"javascript:alert(1)"}]}]"""))
        .contains("blocks[0].inlines[0].text", "blocks[1].text", "blocks[2].inlines[0].href");
    // Browsers strip tab/newline, which would turn this "internal" path into //evil.example.
    assertThat(fields("""
        [{"type":"paragraph","blockId":"p1","inlines":[{"text":"x","href":"/\\t/evil.example"}]},
         {"type":"paragraph","blockId":"p2","inlines":[{"text":"x","href":"//evil.example"}]}]"""))
        .containsExactly("blocks[0].inlines[0].href", "blocks[1].inlines[0].href");
  }

  @Test
  void unknownBlockTypeRejected() throws Exception {
    assertThat(fields("[{\"type\":\"html\",\"blockId\":\"x\",\"html\":\"<b>x</b>\"}]")).contains("blocks[0].type");
    assertThat(fields("[{\"type\":\"heading\",\"blockId\":\"x\",\"level\":2,\"text\":\"a\",\"style\":\"red\"}]"))
        .containsExactly("blocks[0].style");
  }

  @Test
  void productRefVariantMustBelongToProduct() throws Exception {
    assertThat(fields("""
        [{"type":"product","blockId":"p","productId":101,"variantId":202,"selection":"LOCKED"}]"""))
        .containsExactly("blocks[0].variantId");
    assertThat(fields("""
        [{"type":"product","blockId":"p","productId":999999,"selection":"BEST_ELIGIBLE"}]"""))
        .containsExactly("blocks[0].productId");
    assertThat(fields("[{\"type\":\"product\",\"blockId\":\"p\",\"productId\":101,\"selection\":\"LOCKED\"}]"))
        .containsExactly("blocks[0].variantId"); // LOCKED needs a variant
  }

  @Test
  void videoNonAllowlistedProviderRejected() throws Exception {
    assertThat(fields("""
        [{"type":"video","blockId":"v","provider":"vimeo","videoId":"dQw4w9WgXcQ","title":"x"},
         {"type":"video","blockId":"w","provider":"youtube","videoId":"abc","title":"x"}]"""))
        .containsExactly("blocks[0].provider", "blocks[1].videoId");
  }

  @Test
  void duplicateBlockIdRejected() throws Exception {
    assertThat(fields("""
        [{"type":"heading","blockId":"a","level":2,"text":"x"},{"type":"heading","blockId":"a","level":3,"text":"y"}]"""))
        .containsExactly("blocks[1].blockId");
  }
}
