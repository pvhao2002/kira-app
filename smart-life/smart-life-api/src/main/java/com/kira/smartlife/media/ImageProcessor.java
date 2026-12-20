package com.kira.smartlife.media;

import com.kira.smartlife.common.DomainException;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.TimeUnit;
import java.util.stream.Stream;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;

/**
 * Decodes and re-encodes uploads with the libvips CLI (spec §11): pixels only, every metadata block dropped
 * ({@code keep=none}), EXIF orientation applied first. Re-encoding is the defence instead of a virus scan.
 */
// ponytail: gọi CLI vips ngay trong process API; tách sang worker nếu tranh CPU với request
@Component
public class ImageProcessor {

  public static final List<Integer> WIDTHS = List.of(480, 768, 1200);
  public static final long MAX_PIXELS = 40_000_000L;

  /** Runs a vips tool with {@code dir} as working directory and returns stdout; non-zero exit throws. */
  @FunctionalInterface
  public interface VipsRunner {
    String run(Path dir, List<String> argv) throws IOException;
  }

  public record Processed(int width, int height, byte[] original, Map<Integer, byte[]> renditions) {}

  private final VipsRunner runner;

  public ImageProcessor(VipsRunner runner) {
    this.runner = runner;
  }

  /** {@code ext} is jpg, png or webp, already proven by magic bytes. */
  public Processed process(byte[] input, String ext) {
    Path dir = null;
    try {
      dir = Files.createTempDirectory("sl-media-");
      String in = "in." + ext;
      Files.write(dir.resolve(in), input);
      // Header only: vips reads dimensions without decoding, so a pixel bomb is refused before it costs memory.
      long w = Long.parseLong(vips(dir, "vipsheader", "-f", "width", in).strip());
      long h = Long.parseLong(vips(dir, "vipsheader", "-f", "height", in).strip());
      if (w * h > MAX_PIXELS) {
        throw new DomainException(HttpStatus.UNPROCESSABLE_ENTITY, "MEDIA_TOO_MANY_PIXELS",
            "Ảnh vượt quá 40 megapixel.");
      }
      vips(dir, "vips", "autorot", in, "original.webp[Q=90,keep=none]");
      int width = Integer.parseInt(vips(dir, "vipsheader", "-f", "width", "original.webp").strip());
      int height = Integer.parseInt(vips(dir, "vipsheader", "-f", "height", "original.webp").strip());
      Map<Integer, byte[]> renditions = new LinkedHashMap<>();
      for (int target : WIDTHS) {
        if (target > width) {
          break; // never upscale
        }
        String out = "w" + target + ".webp";
        vips(dir, "vips", "thumbnail", "original.webp", out + "[Q=82,keep=none]", String.valueOf(target),
            "--height", "10000000", "--size", "down");
        renditions.put(target, Files.readAllBytes(dir.resolve(out)));
      }
      return new Processed(width, height, Files.readAllBytes(dir.resolve("original.webp")), renditions);
    } catch (VipsFailed | NumberFormatException e) {
      throw new DomainException(HttpStatus.UNPROCESSABLE_ENTITY, "MEDIA_INVALID", "Không đọc được ảnh.");
    } catch (IOException e) {
      throw new UncheckedIOException(e);
    } finally {
      deleteQuietly(dir);
    }
  }

  private String vips(Path dir, String... argv) throws IOException {
    return runner.run(dir, List.of(argv));
  }

  private static void deleteQuietly(Path dir) {
    if (dir == null) {
      return;
    }
    try (Stream<Path> files = Files.walk(dir)) {
      files.sorted(Comparator.reverseOrder()).forEach(p -> p.toFile().delete());
    } catch (IOException ignored) {
      // temp files are best effort
    }
  }

  /** vips exited non-zero or timed out: the file is not an image it accepts. */
  public static class VipsFailed extends IOException {
    public VipsFailed(String message) {
      super(message);
    }
  }

  /** Production runner: the tools on PATH ({@code libvips-tools}), 60 s per call. */
  @Component
  static class ProcessVipsRunner implements VipsRunner {
    @Override
    public String run(Path dir, List<String> argv) throws IOException {
      Path stdout = Files.createTempFile(dir, ".stdout-", ".txt");
      Process p = new ProcessBuilder(new ArrayList<>(argv)).directory(dir.toFile())
          .redirectOutput(stdout.toFile()).redirectError(ProcessBuilder.Redirect.DISCARD).start();
      try {
        if (!p.waitFor(60, TimeUnit.SECONDS)) {
          p.destroyForcibly();
          throw new VipsFailed(argv.get(0) + " timed out");
        }
        if (p.exitValue() != 0) {
          throw new VipsFailed(argv.get(0) + " exited " + p.exitValue());
        }
        return Files.readString(stdout, StandardCharsets.UTF_8);
      } catch (InterruptedException e) {
        p.destroyForcibly();
        Thread.currentThread().interrupt();
        throw new VipsFailed("interrupted");
      }
    }
  }
}
