package com.kira.smartlife.discovery.search;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.kira.smartlife.common.DomainException;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;

class CursorCodecTest {

  static final Instant T0 = Instant.parse("2026-12-18T03:00:00Z");
  final CursorCodec codec = new CursorCodec(Clock.fixed(T0, ZoneOffset.UTC));

  @Test
  void roundTrip() {
    String c = codec.encode("qh", "fh", "relevance", 40, T0);
    CursorCodec.Cursor d = codec.decode(c, "qh", "fh", "relevance");
    assertThat(d.offset()).isEqualTo(40);
    assertThat(c).doesNotContain("=").doesNotContain("+").doesNotContain("/");
  }

  @Test
  void tamperedCursorRejected() {
    String c = codec.encode("qh", "fh", "relevance", 20, T0);
    String tampered = c.replaceFirst("^.", c.charAt(0) == 'A' ? "B" : "A");
    assertThatThrownBy(() -> codec.decode(tampered, "qh", "fh", "relevance"))
        .isInstanceOfSatisfying(DomainException.class, e -> {
          assertThat(e.status()).isEqualTo(HttpStatus.BAD_REQUEST);
          assertThat(e.code()).isEqualTo("CURSOR_INVALID");
        });
    assertThatThrownBy(() -> codec.decode("not-a-cursor", "qh", "fh", "relevance"))
        .isInstanceOf(DomainException.class);
  }

  @Test
  void mismatchIs400AndExpiredIs410() {
    String c = codec.encode("qh", "fh", "relevance", 20, T0);
    assertThatThrownBy(() -> codec.decode(c, "other", "fh", "relevance"))
        .isInstanceOfSatisfying(DomainException.class, e -> assertThat(e.code()).isEqualTo("CURSOR_MISMATCH"));
    assertThatThrownBy(() -> codec.decode(c, "qh", "fh", "price_asc"))
        .isInstanceOfSatisfying(DomainException.class, e -> assertThat(e.code()).isEqualTo("CURSOR_MISMATCH"));
    String old = codec.encode("qh", "fh", "relevance", 20, T0.minusSeconds(15 * 60 + 1));
    assertThatThrownBy(() -> codec.decode(old, "qh", "fh", "relevance"))
        .isInstanceOfSatisfying(DomainException.class, e -> {
          assertThat(e.status()).isEqualTo(HttpStatus.GONE);
          assertThat(e.code()).isEqualTo("CURSOR_EXPIRED");
        });
  }
}
