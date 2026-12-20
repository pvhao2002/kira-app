package com.kira.smartlife.editorial.blocks;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonMappingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.exc.InvalidTypeIdException;
import com.fasterxml.jackson.databind.exc.UnrecognizedPropertyException;
import com.kira.smartlife.common.ApiError.FieldError;
import com.kira.smartlife.common.DomainException;
import jakarta.validation.ConstraintViolation;
import jakarta.validation.Validator;
import java.net.URI;
import java.net.URISyntaxException;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.Iterator;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.regex.Pattern;
import java.util.stream.Collectors;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/**
 * Turns stored or submitted block JSON into {@link Block}s, or a 422 listing every problem as {@code blocks[i].field}.
 * Text is plain: anything that looks like an HTML tag is refused rather than escaped, so no stored content ever
 * depends on the renderer to stay safe.
 */
@Component
public class BlockValidator {

  static final int MAX_BLOCKS = 300;
  private static final Pattern INTERNAL = Pattern.compile("^/(?![/\\\\])[A-Za-z0-9\\-._~%/?#=&]*$");
  private static final Pattern TAG = Pattern.compile("<\\s*/?\\s*[a-zA-Z!?]");

  private final ObjectMapper json;
  private final Validator beans;
  private final JdbcClient jdbc;

  public BlockValidator(ObjectMapper json, Validator beans, JdbcClient jdbc) {
    this.json = json;
    this.beans = beans;
    this.jdbc = jdbc;
  }

  public List<Block> parse(JsonNode blocksJson) {
    List<FieldError> errors = new ArrayList<>();
    List<Block> out = new ArrayList<>();
    if (blocksJson == null || blocksJson.isNull()) {
      return out;
    }
    if (!blocksJson.isArray() || blocksJson.size() > MAX_BLOCKS) {
      throw invalid(List.of(new FieldError("blocks", "INVALID", "Tối đa " + MAX_BLOCKS + " khối nội dung.")));
    }
    Set<String> ids = new HashSet<>();
    for (int i = 0; i < blocksJson.size(); i++) {
      String at = "blocks[" + i + "]";
      JsonNode node = blocksJson.get(i);
      int before = errors.size();
      scanText(node, at, errors);
      Block block = read(node, at, errors);
      if (block == null) {
        continue;
      }
      for (ConstraintViolation<Block> v : beans.validate(block)) {
        errors.add(new FieldError(at + "." + path(v), constraint(v), v.getMessage()));
      }
      if (block.blockId() != null && !ids.add(block.blockId())) {
        errors.add(new FieldError(at + ".blockId", "DUPLICATE", "Mã khối bị trùng."));
      }
      checkLinksAndRefs(block, at, errors);
      if (errors.size() == before) {
        out.add(block);
      }
    }
    if (!errors.isEmpty()) {
      throw invalid(errors);
    }
    return out;
  }

  private Block read(JsonNode node, String at, List<FieldError> errors) {
    if (node == null || !node.isObject()) {
      errors.add(new FieldError(at, "INVALID", "Khối phải là một đối tượng."));
      return null;
    }
    try {
      return json.treeToValue(node, Block.class);
    } catch (InvalidTypeIdException e) {
      errors.add(new FieldError(at + ".type", "UNKNOWN_TYPE", "Loại khối không được hỗ trợ."));
    } catch (UnrecognizedPropertyException e) {
      errors.add(new FieldError(at + "." + e.getPropertyName(), "UNKNOWN_FIELD", "Trường không được hỗ trợ."));
    } catch (JsonMappingException e) {
      String field = e.getPath().stream()
          .map(r -> r.getFieldName() != null ? r.getFieldName() : "[" + r.getIndex() + "]")
          .collect(Collectors.joining(".")).replace(".[", "[");
      errors.add(new FieldError(field.isEmpty() ? at : at + "." + field, "INVALID", "Giá trị không hợp lệ."));
    } catch (JsonProcessingException e) {
      errors.add(new FieldError(at, "INVALID", "Khối không hợp lệ."));
    }
    return null;
  }

  /** Every string anywhere in the block, whatever its type: no markup. */
  private static void scanText(JsonNode node, String path, List<FieldError> errors) {
    if (node == null) {
      return;
    }
    if (node.isTextual()) {
      if (TAG.matcher(node.asText()).find()) {
        errors.add(new FieldError(path, "HTML_NOT_ALLOWED", "Không được chèn mã HTML."));
      }
    } else if (node.isArray()) {
      for (int i = 0; i < node.size(); i++) {
        scanText(node.get(i), path + "[" + i + "]", errors);
      }
    } else if (node.isObject()) {
      for (Iterator<Map.Entry<String, JsonNode>> it = node.fields(); it.hasNext(); ) {
        Map.Entry<String, JsonNode> f = it.next();
        scanText(f.getValue(), path + "." + f.getKey(), errors);
      }
    }
  }

  private void checkLinksAndRefs(Block block, String at, List<FieldError> errors) {
    switch (block) {
      case Block.Paragraph p -> {
        for (int j = 0; j < p.inlines().size(); j++) {
          Block.Inline in = p.inlines().get(j);
          if (in != null && in.href() != null && !safeHref(in.href(), true)) {
            errors.add(new FieldError(at + ".inlines[" + j + "].href", "LINK_INVALID",
                "Link phải là https hoặc đường dẫn nội bộ."));
          }
        }
      }
      case Block.Citation c -> {
        if (c.url() != null && !safeHref(c.url(), false)) {
          errors.add(new FieldError(at + ".url", "LINK_INVALID", "Link nguồn phải là https."));
        }
      }
      case Block.ProductRef r -> checkProductRef(r, at, errors);
      case Block.Image img -> {
        if (!exists("SELECT EXISTS (SELECT 1 FROM media_asset WHERE id = ? AND status = 'READY')", img.mediaId())) {
          errors.add(new FieldError(at + ".mediaId", "MEDIA_NOT_READY", "Ảnh chưa sẵn sàng hoặc không tồn tại."));
        }
      }
      case Block.CollectionRef c -> {
        if (!exists("SELECT EXISTS (SELECT 1 FROM collection WHERE id = ?)", c.collectionId())) {
          errors.add(new FieldError(at + ".collectionId", "NOT_FOUND", "Không tìm thấy bộ sưu tập."));
        }
      }
      default -> { }
    }
  }

  private void checkProductRef(Block.ProductRef r, String at, List<FieldError> errors) {
    if (!exists("SELECT EXISTS (SELECT 1 FROM product WHERE id = ?)", r.productId())) {
      errors.add(new FieldError(at + ".productId", "NOT_FOUND", "Không tìm thấy sản phẩm."));
      return;
    }
    if (r.variantId() == null) {
      if (r.selection() == Block.Selection.LOCKED) {
        errors.add(new FieldError(at + ".variantId", "VARIANT_REQUIRED", "Khóa biến thể cần chọn biến thể."));
      }
      return;
    }
    Optional<Long> owner = jdbc.sql("SELECT product_id FROM variant WHERE id = ?").param(r.variantId())
        .query(Long.class).optional();
    if (owner.isEmpty() || owner.get() != r.productId()) {
      errors.add(new FieldError(at + ".variantId", "VARIANT_NOT_OF_PRODUCT", "Biến thể không thuộc sản phẩm này."));
    }
  }

  /** https with a host and no userinfo, or (where allowed) an internal path such as {@code /bai-viet/x}. */
  static boolean safeHref(String href, boolean allowInternal) {
    if (allowInternal && INTERNAL.matcher(href).matches()) {
      return true; // no whitespace or control chars: browsers strip tab/newline, so "/\t/x" would become "//x"
    }
    try {
      URI uri = new URI(href);
      return "https".equalsIgnoreCase(uri.getScheme()) && uri.getHost() != null && uri.getRawUserInfo() == null;
    } catch (URISyntaxException e) {
      return false;
    }
  }

  private boolean exists(String sql, long id) {
    return jdbc.sql(sql).param(id).query(Boolean.class).single();
  }

  private static String path(ConstraintViolation<?> v) {
    return v.getPropertyPath().toString().replace(".<list element>", "").replace("<list element>", "");
  }

  private static String constraint(ConstraintViolation<?> v) {
    return v.getConstraintDescriptor().getAnnotation().annotationType().getSimpleName();
  }

  private static DomainException invalid(List<FieldError> errors) {
    return new DomainException("BLOCKS_INVALID", "Nội dung bài có khối không hợp lệ.", errors);
  }
}
