package com.db.kiragateway.util;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

import java.math.BigDecimal;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** event_odds.line is a number: the home handicap for hdc, the total for ou and corner. */
class OddsLineTest {

    @ParameterizedTest
    @CsvSource({
            "-0.75, -0.75", "+0.5, 0.5", "2.5, 2.5", "10.25, 10.25", "0, 0", "-0, 0",
            // the label older crawlers send: home#away, quarter lines as two halves
            "-0.5#+0.5, -0.5", "-0.5/1#+0.5/1, -0.75", "+1.5/2#-1.5/2, 1.75", "-0/0.5#+0/0.5, -0.25", "0#0, 0",
            "2.5/3, 2.75"
    })
    void readsNumbersAndTheOldLabel(String line, BigDecimal expected) {
        assertThat(OddsLine.parse(line)).isEqualByComparingTo(expected);
    }

    @Test
    void missingLineStaysUnknown() {
        assertThat(OddsLine.parse(null)).isNull();
        assertThat(OddsLine.parse(" ")).isNull();
    }

    @ParameterizedTest
    @ValueSource(strings = {"abc", "1e3", "1000", "0.5/1/1.5", "#", "-0.5#", "-0.5#-0.5", "-0.5#+1", "1,5"})
    void rejectsAnythingElseInsteadOfLosingTheRow(String line) {
        assertThatThrownBy(() -> OddsLine.parse(line))
                .isInstanceOfSatisfying(ResponseStatusException.class,
                        ex -> assertThat(ex.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST));
    }
}
