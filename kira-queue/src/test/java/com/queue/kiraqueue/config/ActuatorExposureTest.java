package com.queue.kiraqueue.config;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.autoconfigure.EnableAutoConfiguration;
import org.springframework.boot.autoconfigure.jdbc.DataSourceAutoConfiguration;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.client.TestRestTemplate;
import org.springframework.context.annotation.Configuration;

import static org.assertj.core.api.Assertions.assertThat;

/** nginx proxies all of /queue/ and there is no login here, so whatever actuator exposes is public. */
@SpringBootTest(classes = ActuatorExposureTest.WebOnly.class, webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
        properties = {"KIRA_QUEUE_CONSUMER_ENABLED=false", "spring.rabbitmq.port=1"}) // nothing listens there: no broker
class ActuatorExposureTest {

    @Configuration
    @EnableAutoConfiguration(exclude = DataSourceAutoConfiguration.class)
    static class WebOnly {
    }

    @Autowired
    private TestRestTemplate http;

    @Test
    void healthIsUpWithoutABrokerWhenConsumersAreOff() {
        assertThat(http.getForEntity("/actuator/health", String.class).getStatusCode().value()).isEqualTo(200);
    }

    @ParameterizedTest
    @ValueSource(strings = {"env", "beans", "configprops", "loggers", "metrics", "threaddump", "mappings"})
    void nothingElseIsExposed(String endpoint) {
        assertThat(http.getForEntity("/actuator/" + endpoint, String.class).getStatusCode().value()).isEqualTo(404);
    }

    @Test
    void onlyHealthIsLinkedSoHeapdumpAndShutdownAreGone() {
        assertThat(http.getForObject("/actuator", String.class))
                .contains("/actuator/health").doesNotContain("heapdump", "shutdown");
    }
}
