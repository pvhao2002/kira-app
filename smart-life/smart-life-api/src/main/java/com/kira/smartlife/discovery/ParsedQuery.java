package com.kira.smartlife.discovery;

import java.math.BigDecimal;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * A search query split into what the FTS sees ({@code lexicalTokens}), what embeddings would see
 * ({@code semanticText}) and the structured constraints read out of it (spec §8.3 A). {@code variantAttrs} and
 * {@code inStock} hold what the text itself asked for; request parameters may add to them.
 */
public record ParsedQuery(String rawTrimmed, List<String> lexicalTokens, String semanticText, BigDecimal minPrice,
                          boolean minExclusive, BigDecimal maxPrice, boolean maxExclusive, BigDecimal softPrice,
                          List<String> modelCodes, Set<Intent> intents, List<String> notes,
                          Map<String, String> variantAttrs, boolean inStock) {

  public enum Intent { GIFT }
}
