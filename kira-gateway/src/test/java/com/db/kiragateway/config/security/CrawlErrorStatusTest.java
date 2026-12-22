package com.db.kiragateway.config.security;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.autoconfigure.EnableAutoConfiguration;
import org.springframework.boot.autoconfigure.jdbc.DataSourceAutoConfiguration;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.client.TestRestTemplate;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Import;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RestController;

import static org.assertj.core.api.Assertions.assertThat;

/** A failed save must tell the crawler what went wrong, not "401 not logged in". */
@SpringBootTest(classes = CrawlErrorStatusTest.Web.class, webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class CrawlErrorStatusTest {

    @Configuration
    @EnableAutoConfiguration(exclude = DataSourceAutoConfiguration.class)
    @Import({SecurityConfig.class, Failing.class})
    static class Web {
    }

    @RestController
    static class Failing {
        @PostMapping("/crawl/test/{id}")
        void fail(@PathVariable long id) {
            throw new IllegalStateException("secret detail");
        }
    }

    @Autowired
    private TestRestTemplate http;

    @Test
    void failedSaveIsServerErrorWithoutInternals() {
        var res = http.postForEntity("/crawl/test/1", null, String.class);
        assertThat(res.getStatusCode().value()).isEqualTo(500);
        assertThat(res.getBody()).doesNotContain("secret detail");
    }

    @Test
    void badInputIsClientError() {
        assertThat(http.postForEntity("/crawl/test/abc", null, String.class).getStatusCode().value()).isEqualTo(400);
    }

    @Test
    void otherPathsStillNeedLogin() {
        assertThat(http.getForEntity("/users", String.class).getStatusCode().value()).isEqualTo(401);
        assertThat(http.getForEntity("/error", String.class).getStatusCode().value()).isEqualTo(401);
    }
}
