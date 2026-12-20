package com.kira.smartlife.eval;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.math.BigDecimal;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;

/**
 * Manual search eval against a running API (spec §8.4). Not a test: CI never runs it.
 * <pre>
 *   ./mvnw.cmd -q test-compile exec:java -Dexec.classpathScope=test \
 *     -Dexec.mainClass=com.kira.smartlife.eval.SearchEvalRunner \
 *     -Dexec.args="../infra/search-eval/queries.example.jsonl http://localhost:8092 lexical"
 * </pre>
 * Prints Recall@20, NDCG@10, hard-filter violations, unique-code top-1 rate and p95 per group, and the go-live gate
 * (0 violations, 100% top-1 on unique codes). Modes semantic/hybrid arrive with Task 4.6.
 */
public final class SearchEvalRunner {

  private record Row(String query, String group, JsonNode constraints, Map<Long, Integer> labels) {}

  private record Result(Row row, List<Long> ids, int violations, long millis) {}

  public static void main(String[] args) throws Exception {
    Path file = Path.of(args.length > 0 ? args[0] : "../infra/search-eval/queries.example.jsonl");
    String api = args.length > 1 ? args[1] : "http://localhost:8092";
    String mode = args.length > 2 ? args[2] : "lexical";
    if (!mode.equals("lexical")) throw new IllegalArgumentException("Only lexical until Task 4.6");

    ObjectMapper json = new ObjectMapper();
    HttpClient http = HttpClient.newHttpClient();
    List<Result> results = new ArrayList<>();
    for (String line : Files.readAllLines(file, StandardCharsets.UTF_8)) {
      if (line.isBlank()) continue;
      JsonNode n = json.readTree(line);
      Map<Long, Integer> labels = new HashMap<>();
      n.path("labels").fields().forEachRemaining(e -> labels.put(Long.parseLong(e.getKey()), e.getValue().asInt()));
      Row row = new Row(n.get("query").asText(), n.get("group").asText(), n.path("constraints"), labels);

      StringBuilder url = new StringBuilder(api + "/api/v1/public/search?type=PRODUCT&size=50&q=")
          .append(URLEncoder.encode(row.query(), StandardCharsets.UTF_8));
      row.constraints().fields().forEachRemaining(e -> url.append('&').append(e.getKey()).append('=')
          .append(URLEncoder.encode(e.getValue().asText(), StandardCharsets.UTF_8)));
      long t0 = System.nanoTime();
      HttpResponse<String> res = http.send(HttpRequest.newBuilder(URI.create(url.toString())).GET().build(),
          HttpResponse.BodyHandlers.ofString());
      long ms = (System.nanoTime() - t0) / 1_000_000;
      JsonNode body = json.readTree(res.body());
      List<Long> ids = new ArrayList<>();
      int violations = 0;
      if (res.statusCode() == 200) {
        JsonNode fa = body.get("filtersApplied");
        for (JsonNode item : body.get("groups").get(0).get("items")) {
          ids.add(item.get("id").asLong());
          if (violates(item, fa)) violations++;
        }
      }
      results.add(new Result(row, ids, violations, ms));
    }
    report(results);
  }

  /** The item's fresh price, or else its whole band, must sit inside every applied bound. */
  static boolean violates(JsonNode item, JsonNode fa) {
    BigDecimal lo = item.hasNonNull("priceVnd") ? item.get("priceVnd").decimalValue()
        : item.hasNonNull("priceBand") ? item.get("priceBand").get("minVnd").decimalValue() : null;
    BigDecimal hi = item.hasNonNull("priceVnd") ? lo
        : item.hasNonNull("priceBand") ? item.get("priceBand").get("maxVnd").decimalValue() : null;
    boolean bounded = fa.hasNonNull("minPrice") || fa.hasNonNull("maxPrice");
    if (!bounded) return false;
    if (lo == null) return true; // a price-filtered result must have shown how it qualified
    if (fa.hasNonNull("maxPrice")) {
      int c = hi.compareTo(fa.get("maxPrice").decimalValue());
      if (c > 0 || (c == 0 && fa.get("maxExclusive").asBoolean())) return true;
    }
    if (fa.hasNonNull("minPrice")) {
      int c = lo.compareTo(fa.get("minPrice").decimalValue());
      if (c < 0 || (c == 0 && fa.get("minExclusive").asBoolean())) return true;
    }
    return false;
  }

  private static void report(List<Result> results) {
    Map<String, List<Result>> byGroup = new TreeMap<>();
    results.forEach(r -> byGroup.computeIfAbsent(r.row().group(), g -> new ArrayList<>()).add(r));
    int violations = results.stream().mapToInt(Result::violations).sum();
    long codeTotal = 0, codeTop1 = 0;
    System.out.printf("%-12s %5s %10s %9s %10s %7s%n", "group", "n", "Recall@20", "NDCG@10", "violations", "p95ms");
    for (var e : byGroup.entrySet()) {
      List<Result> rs = e.getValue();
      List<Result> labelled = rs.stream().filter(r -> r.row().labels().values().stream().anyMatch(v -> v > 0)).toList();
      double recall = labelled.stream().mapToDouble(r -> Metrics.recallAt(20, r.ids(), r.row().labels())).average().orElse(Double.NaN);
      double ndcg = labelled.stream().mapToDouble(r -> Metrics.ndcgAt(10, r.ids(), r.row().labels())).average().orElse(Double.NaN);
      System.out.printf("%-12s %5d %10.3f %9.3f %10d %7d%n", e.getKey(), rs.size(), recall, ndcg,
          rs.stream().mapToInt(Result::violations).sum(), Metrics.p95(rs.stream().map(Result::millis).toList()));
      if (e.getKey().equals("code")) {
        for (Result r : rs) {
          codeTotal++;
          long best = r.row().labels().entrySet().stream().filter(x -> x.getValue() == 3).map(Map.Entry::getKey)
              .findFirst().orElse(-1L);
          if (!r.ids().isEmpty() && r.ids().get(0) == best) codeTop1++;
        }
      }
    }
    double top1 = codeTotal == 0 ? Double.NaN : (double) codeTop1 / codeTotal;
    System.out.printf("hard-filter violations: %d, unique-code top-1: %.1f%%%n", violations, top1 * 100);
    System.out.println(violations == 0 && codeTop1 == codeTotal ? "GATE: PASS" : "GATE: FAIL");
  }
}
