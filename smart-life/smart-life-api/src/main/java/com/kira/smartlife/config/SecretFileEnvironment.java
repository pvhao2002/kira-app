package com.kira.smartlife.config;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.env.EnvironmentPostProcessor;
import org.springframework.core.env.ConfigurableEnvironment;
import org.springframework.core.env.StandardEnvironment;
import org.springframework.core.env.SystemEnvironmentPropertySource;

/**
 * Turns the DB password files into properties: {@code SL_DB_PASSWORD_FILE} feeds {@code ${SL_DB_PASSWORD}} and
 * {@code SPRING_FLYWAY_PASSWORD_FILE} feeds {@code spring.flyway.password}. Other {@code *_FILE} vars (bootstrap,
 * revalidation, R2) are paths their own code reads when needed, so a missing file there never blocks startup and those
 * secrets never enter the Environment. Values are never logged.
 */
public class SecretFileEnvironment implements EnvironmentPostProcessor {

  static final List<String> NAMES = List.of("SL_DB_PASSWORD_FILE", "SPRING_FLYWAY_PASSWORD_FILE");

  @Override
  public void postProcessEnvironment(ConfigurableEnvironment env, SpringApplication app) {
    Map<String, Object> secrets = new HashMap<>();
    Map<String, Object> envVars = env.getSystemEnvironment();
    for (String name : NAMES) {
      if (envVars.get(name) instanceof String p && !p.isBlank()) {
        secrets.put(name.substring(0, name.length() - "_FILE".length()), firstLine(name, p));
      }
    }
    if (!secrets.isEmpty()) {
      env.getPropertySources().addAfter(StandardEnvironment.SYSTEM_ENVIRONMENT_PROPERTY_SOURCE_NAME,
          new SystemEnvironmentPropertySource("slSecretFiles", secrets));
    }
  }

  private static String firstLine(String name, String path) {
    try {
      return Files.readAllLines(Path.of(path)).stream().findFirst().orElse("").strip();
    } catch (IOException e) {
      throw new UncheckedIOException("Cannot read the file named by " + name, e);
    }
  }
}
