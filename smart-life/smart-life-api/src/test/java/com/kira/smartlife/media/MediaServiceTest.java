package com.kira.smartlife.media;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.kira.smartlife.support.PostgresTestBase;
import java.awt.Color;
import java.awt.Graphics2D;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.HexFormat;
import javax.imageio.ImageIO;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.core.io.ClassPathResource;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.ResultActions;

/** AC16 for media, plus the processing rules of spec §11. vips runs in a container (VipsContainerRunner). */
class MediaServiceTest extends PostgresTestBase {

  static final String RIGHTS = "Ảnh tự chụp, toàn quyền sử dụng";

  @Autowired ObjectMapper json;

  AdminSession editor;
  String lastTmpKey;

  @BeforeEach
  void login() throws Exception {
    editor = loginAs("EDITOR");
  }

  // --- helpers ---------------------------------------------------------------------------------------------------

  JsonNode createUpload(String mime, int size, String rights) throws Exception {
    java.util.Map<String, Object> req = new java.util.HashMap<>();
    req.put("mimeType", mime);
    req.put("sizeBytes", size);
    req.put("rights", rights);
    String body = json.writeValueAsString(req);
    String res = mvc.perform(post("/api/v1/admin/media/uploads").with(editor).contentType(MediaType.APPLICATION_JSON)
        .content(body)).andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
    return json.readTree(res);
  }

  /** Creates the asset, PUTs the bytes to its upload URL and returns the asset id. */
  long uploaded(String mime, byte[] bytes, String rights) throws Exception {
    JsonNode up = createUpload(mime, bytes.length, rights);
    lastTmpKey = up.get("objectKey").asText();
    mvc.perform(put(URI.create(up.get("uploadUrl").asText())).with(editor).content(bytes)
        .contentType(MediaType.APPLICATION_OCTET_STREAM)).andExpect(status().isNoContent());
    return up.get("assetId").asLong();
  }

  ResultActions complete(long id) throws Exception {
    return mvc.perform(post("/api/v1/admin/media/" + id + "/complete").with(editor));
  }

  JsonNode ready(String mime, byte[] bytes) throws Exception {
    long id = uploaded(mime, bytes, RIGHTS);
    String res = complete(id).andExpect(status().isOk()).andExpect(jsonPath("$.status").value("READY"))
        .andReturn().getResponse().getContentAsString();
    return json.readTree(res);
  }

  static byte[] image(String format, int w, int h) throws Exception {
    BufferedImage img = new BufferedImage(w, h, BufferedImage.TYPE_INT_RGB);
    Graphics2D g = img.createGraphics();
    g.setColor(new Color(40, 120, 200));
    g.fillRect(0, 0, w, h);
    g.setColor(Color.ORANGE);
    g.fillOval(w / 4, h / 4, w / 2, h / 2);
    g.dispose();
    ByteArrayOutputStream out = new ByteArrayOutputStream();
    ImageIO.write(img, format, out);
    return out.toByteArray();
  }

  /** A JPEG carrying an EXIF block with a GPS position (latitude 10°45'N), inserted right after SOI. */
  static byte[] jpegWithGps() throws Exception {
    byte[] jpeg = image("jpg", 900, 600);
    byte[] exif = HexFormat.of().parseHex("457869660000"                       // "Exif\0\0"
        + "4d4d002a00000008"                                                     // big-endian TIFF, IFD0 at 8
        + "0001" + "8825" + "0004" + "00000001" + "0000001a" + "00000000"        // GPSInfo -> 26
        + "0002" + "0001" + "0002" + "00000002" + "4e000000"                     // GPSLatitudeRef "N"
        + "0002" + "0005" + "00000003" + "00000038"                              // GPSLatitude -> 56
        + "00000000"
        + "0000000a00000001" + "0000002d00000001" + "0000000000000001");         // 10/1 45/1 0/1
    ByteArrayOutputStream out = new ByteArrayOutputStream();
    out.write(jpeg, 0, 2);                                                       // SOI
    int len = exif.length + 2;
    out.write(new byte[] {(byte) 0xFF, (byte) 0xE1, (byte) (len >> 8), (byte) len});
    out.write(exif);
    out.write(jpeg, 2, jpeg.length - 2);
    return out.toByteArray();
  }

  static boolean contains(byte[] haystack, String needle) {
    return new String(haystack, StandardCharsets.ISO_8859_1).contains(needle);
  }

  Path stored(String key) {
    return MEDIA_DIR.resolve(key);
  }

  // --- tests -----------------------------------------------------------------------------------------------------

  @Test
  void textFileRenamedJpgRejected() throws Exception {
    long id = uploaded("image/jpeg", "xin chào, tôi không phải ảnh".getBytes(StandardCharsets.UTF_8), RIGHTS);
    complete(id).andExpect(status().isUnprocessableEntity())
        .andExpect(jsonPath("$.code").value("MEDIA_TYPE_NOT_ALLOWED"));
    assertThat(jdbc.sql("SELECT status FROM media_asset WHERE id = ?").param(id).query(String.class).single())
        .isEqualTo("PENDING");
  }

  @Test
  void svgRejected() throws Exception {
    mvc.perform(post("/api/v1/admin/media/uploads").with(editor).contentType(MediaType.APPLICATION_JSON)
            .content("{\"mimeType\":\"image/svg+xml\",\"sizeBytes\":100,\"rights\":\"x\"}"))
        .andExpect(status().isUnprocessableEntity())
        .andExpect(jsonPath("$.code").value("MEDIA_TYPE_NOT_ALLOWED"));
    byte[] svg = new ClassPathResource("fixtures/media/script.svg").getContentAsByteArray();
    complete(uploaded("image/png", svg, RIGHTS)).andExpect(status().isUnprocessableEntity())
        .andExpect(jsonPath("$.code").value("MEDIA_TYPE_NOT_ALLOWED"));
  }

  @Test
  void declaredTypeMustMatchBytes() throws Exception {
    complete(uploaded("image/jpeg", image("png", 100, 100), RIGHTS)).andExpect(status().isUnprocessableEntity())
        .andExpect(jsonPath("$.code").value("MEDIA_TYPE_MISMATCH"));
  }

  @Test
  void truncatedImageRejected() throws Exception {
    byte[] jpeg = image("jpg", 400, 300);
    byte[] cut = java.util.Arrays.copyOf(jpeg, 40);
    complete(uploaded("image/jpeg", cut, RIGHTS)).andExpect(status().isUnprocessableEntity())
        .andExpect(jsonPath("$.code").value("MEDIA_INVALID"));
  }

  @Test
  void gpsExifRemovedAfterProcessing() throws Exception {
    byte[] input = jpegWithGps();
    assertThat(contains(input, "Exif")).isTrue();
    JsonNode a = ready("image/jpeg", input);

    byte[] original = Files.readAllBytes(stored(a.get("objectKey").asText()));
    assertThat(contains(original, "Exif")).isFalse();
    assertThat(contains(original, "EXIF")).isFalse(); // WebP's metadata chunk
    for (JsonNode w : a.get("widths")) {
      byte[] r = Files.readAllBytes(stored(MediaService.publicKey("2026/12", a.get("sha256").asText(), w.asInt())));
      assertThat(contains(r, "Exif") || contains(r, "EXIF")).isFalse();
    }
  }

  @Test
  void smallOriginalProducesOnlyFittingWidths() throws Exception {
    JsonNode a = ready("image/png", image("png", 800, 500));
    assertThat(a.get("width").asInt()).isEqualTo(800);
    assertThat(a.get("height").asInt()).isEqualTo(500);
    assertThat(a.get("widths").toString()).isEqualTo("[480,768]");
    String sha = a.get("sha256").asText();
    assertThat(stored(MediaService.publicKey("2026/12", sha, 480))).exists();
    assertThat(stored(MediaService.publicKey("2026/12", sha, 768))).exists();
    assertThat(stored(MediaService.publicKey("2026/12", sha, 1200))).doesNotExist();
    assertThat(a.get("objectKey").asText()).startsWith("originals/2026/12/" + sha);
    assertThat(stored(lastTmpKey)).doesNotExist(); // the upload is removed once processed
  }

  @Test
  void deleteWhileReferencedIs409() throws Exception {
    JsonNode a = ready("image/png", image("png", 500, 300));
    long id = a.get("id").asLong();
    jdbc.sql("INSERT INTO media_usage (media_id, target_type, target_id) VALUES (?, 'ARTICLE', 301)").param(id).update();
    String etag = "\"" + a.get("version").asLong() + "\"";
    mvc.perform(delete("/api/v1/admin/media/" + id).with(editor).header("If-Match", etag))
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.code").value("MEDIA_IN_USE"));

    // The emergency path still works while in use, and removes the public files.
    mvc.perform(post("/api/v1/admin/media/" + id + "/revoke").with(loginAs("ADMIN")).header("If-Match", etag)
            .contentType(MediaType.APPLICATION_JSON).content("{\"reason\":\"Chủ ảnh yêu cầu gỡ\"}"))
        .andExpect(status().isNoContent());
    assertThat(stored(MediaService.publicKey("2026/12", a.get("sha256").asText(), 480))).doesNotExist();
    assertThat(jdbc.sql("SELECT status FROM media_asset WHERE id = ?").param(id).query(String.class).single())
        .isEqualTo("REVOKED");
  }

  @Test
  void revokeIsAdminOnly() throws Exception {
    long id = uploaded("image/png", image("png", 100, 100), RIGHTS);
    mvc.perform(post("/api/v1/admin/media/" + id + "/revoke").with(loginAs("REVIEWER")).header("If-Match", "\"1\"")
            .contentType(MediaType.APPLICATION_JSON).content("{\"reason\":\"x\"}"))
        .andExpect(status().isForbidden());
  }

  @Test
  void assetWithoutRightsCannotBecomeReady() throws Exception {
    long id = uploaded("image/png", image("png", 200, 200), null);
    complete(id).andExpect(status().isUnprocessableEntity())
        .andExpect(jsonPath("$.code").value("MEDIA_RIGHTS_REQUIRED"));
    // The database refuses it too, whatever path tries.
    assertThatThrownBy(() -> jdbc.sql("""
            UPDATE media_asset SET status = 'READY', sha256 = repeat('a', 64), width = 1, height = 1 WHERE id = ?""")
        .param(id).update()).isInstanceOf(DataIntegrityViolationException.class);
  }

  @Test
  void tamperedUploadUrlRejected() throws Exception {
    JsonNode up = createUpload("image/png", 10, RIGHTS);
    String url = up.get("uploadUrl").asText().replaceAll("sig=[0-9a-f]+", "sig=" + "0".repeat(64));
    mvc.perform(put(URI.create(url)).with(editor).content(new byte[10])).andExpect(status().isForbidden())
        .andExpect(jsonPath("$.code").value("UPLOAD_URL_INVALID"));
    String otherKey = up.get("uploadUrl").asText().replace("key=tmp/", "key=public/");
    mvc.perform(put(URI.create(otherKey)).with(editor).content(new byte[10])).andExpect(status().isForbidden());
  }
}
