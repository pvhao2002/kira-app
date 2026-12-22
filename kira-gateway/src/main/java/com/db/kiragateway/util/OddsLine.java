package com.db.kiragateway.util;

import org.springframework.http.HttpStatus;
import org.springframework.util.StringUtils;
import org.springframework.web.server.ResponseStatusException;

import java.math.BigDecimal;
import java.util.regex.Pattern;

/**
 * event_odds.line and event_odds_timeline.line are numbers: the home handicap for hdc ("-0.75"), the total for ou and
 * corner. Older crawlers send the label "home#away" with split quarter lines ("-0.5/1#+0.5/1"); it is accepted too.
 */
public final class OddsLine {

    private static final String SIDE = "([+-]?)(\\d{1,3}(?:\\.\\d{1,2})?)(?:/(\\d{1,3}(?:\\.\\d{1,2})?))?";
    private static final Pattern LINE = Pattern.compile(SIDE + "(?:#" + SIDE + ")?");

    private OddsLine() {
    }

    /** Null when missing. 400 when unreadable: the batch insert would otherwise drop the row without telling anyone. */
    public static BigDecimal parse(String line) {
        if (!StringUtils.hasText(line)) {
            return null;
        }
        var m = LINE.matcher(line.trim());
        if (!m.matches()) {
            throw invalid();
        }
        var home = value(m.group(1), m.group(2), m.group(3));
        if (m.group(5) != null && value(m.group(4), m.group(5), m.group(6)).compareTo(home.negate()) != 0) {
            throw invalid();
        }
        return home;
    }

    private static BigDecimal value(String sign, String first, String second) {
        var value = new BigDecimal(first);
        if (second != null) {
            value = value.add(new BigDecimal(second)).multiply(new BigDecimal("0.5")).stripTrailingZeros();
        }
        return "-".equals(sign) ? value.negate() : value;
    }

    private static ResponseStatusException invalid() {
        return new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid odds line");
    }
}
