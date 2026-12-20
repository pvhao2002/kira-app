package com.kira.smartlife.support;

import com.kira.smartlife.media.ImageProcessor;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.stream.Stream;
import org.testcontainers.containers.Container.ExecResult;
import org.testcontainers.containers.GenericContainer;
import org.testcontainers.images.builder.ImageFromDockerfile;
import org.testcontainers.utility.MountableFile;

/**
 * Runs the vips CLI in Ubuntu 24.04 with {@code libvips-tools}, the same package the API image installs, so tests
 * need no local libvips. The container starts on first use only.
 */
public class VipsContainerRunner implements ImageProcessor.VipsRunner {

  private static GenericContainer<?> container;

  private static synchronized GenericContainer<?> container() {
    if (container == null) {
      ImageFromDockerfile image = new ImageFromDockerfile("smart-life-vips-test", false)
          .withDockerfileFromBuilder(b -> b.from("ubuntu:24.04")
              .run("apt-get update && apt-get install -y --no-install-recommends libvips-tools"
                  + " && rm -rf /var/lib/apt/lists/*")
              .build());
      container = new GenericContainer<>(image).withCommand("sleep", "infinity");
      container.start();
    }
    return container;
  }

  @Override
  public String run(Path dir, List<String> argv) throws IOException {
    GenericContainer<?> c = container();
    String remote = "/work/" + UUID.randomUUID();
    try {
      exec(c, "mkdir", "-p", remote);
      try (Stream<Path> files = Files.list(dir)) {
        for (Path p : files.toList()) {
          c.copyFileToContainer(MountableFile.forHostPath(p), remote + "/" + p.getFileName());
        }
      }
      List<String> cmd = new ArrayList<>(List.of("sh", "-c", "cd \"$0\" && exec \"$@\"", remote));
      cmd.addAll(argv);
      ExecResult result = c.execInContainer(cmd.toArray(String[]::new));
      if (result.getExitCode() != 0) {
        throw new ImageProcessor.VipsFailed(argv.get(0) + " exited " + result.getExitCode());
      }
      for (String name : exec(c, "ls", "-1", remote).getStdout().split("\n")) {
        if (!name.isBlank()) {
          c.copyFileFromContainer(remote + "/" + name, dir.resolve(name.strip()).toString());
        }
      }
      return result.getStdout();
    } catch (InterruptedException e) {
      Thread.currentThread().interrupt();
      throw new ImageProcessor.VipsFailed("interrupted");
    } finally {
      try {
        exec(c, "rm", "-rf", remote);
      } catch (InterruptedException e) {
        Thread.currentThread().interrupt();
      }
    }
  }

  private static ExecResult exec(GenericContainer<?> c, String... cmd) throws IOException, InterruptedException {
    return c.execInContainer(cmd);
  }
}
