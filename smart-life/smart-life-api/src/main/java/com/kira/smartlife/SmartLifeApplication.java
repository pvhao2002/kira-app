package com.kira.smartlife;

import java.time.Clock;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.context.properties.ConfigurationPropertiesScan;
import org.springframework.context.annotation.Bean;

@SpringBootApplication
@ConfigurationPropertiesScan
public class SmartLifeApplication {

  public static void main(String[] args) {
    SpringApplication.run(SmartLifeApplication.class, args);
  }

  /** Every "now" goes through this bean so tests can pin 2026-12-18T03:00:00Z. */
  @Bean
  Clock clock() {
    return Clock.systemUTC();
  }
}
