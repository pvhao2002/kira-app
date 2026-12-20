package com.kira.smartlife.config;

import static org.assertj.core.api.Assertions.assertThat;

import jakarta.validation.Validation;
import jakarta.validation.Validator;
import java.util.HashMap;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;
import org.junit.jupiter.api.Test;
import org.springframework.boot.context.properties.bind.Binder;
import org.springframework.boot.context.properties.source.MapConfigurationPropertySource;

class SlPropertiesTest {

  private final Validator validator = Validation.buildDefaultValidatorFactory().getValidator();

  private Set<String> violations(Map<String, String> props) {
    SlProperties bound = new Binder(new MapConfigurationPropertySource(props))
        .bindOrCreate("sl", SlProperties.class);
    return validator.validate(bound).stream().map(v -> v.getMessage()).collect(Collectors.toSet());
  }

  private Map<String, String> minimal() {
    Map<String, String> props = new HashMap<>();
    props.put("sl.db-url", "jdbc:postgresql://localhost/smartlife");
    return props;
  }

  @Test
  void missingDbUrlFailsWithReadableMessage() {
    assertThat(violations(Map.of())).anyMatch(m -> m.contains("SL_DB_URL"));
  }

  @Test
  void adapterSecretsNotRequiredInManualMode() {
    Map<String, String> props = minimal();
    props.put("sl.affiliate-mode", "MANUAL");
    assertThat(violations(props)).isEmpty();
  }

  @Test
  void adapterModeIsRejectedUntilTheAdapterExists() {
    Map<String, String> props = minimal();
    props.put("sl.affiliate-mode", "ADAPTER");
    assertThat(violations(props)).anyMatch(m -> m.contains("SL_AFFILIATE_MODE"));
  }

  @Test
  void embeddingUrlNotRequiredWhenSemanticDisabled() {
    assertThat(violations(minimal())).isEmpty();

    Map<String, String> semantic = minimal();
    semantic.put("sl.semantic-enabled", "true");
    assertThat(violations(semantic)).anyMatch(m -> m.contains("SL_EMBEDDING_URL"));
  }
}
