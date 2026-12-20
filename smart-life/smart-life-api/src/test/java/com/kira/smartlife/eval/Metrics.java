package com.kira.smartlife.eval;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Map;

/** Ranking metrics for the search eval (spec §8.4). Relevance 0..3; an id without a label counts as 0. */
final class Metrics {

  private Metrics() {}

  /** Share of relevant (label ≥ 1) ids found in the first k. */
  static double recallAt(int k, List<Long> ranked, Map<Long, Integer> labels) {
    long relevant = labels.values().stream().filter(v -> v > 0).count();
    if (relevant == 0) return 0;
    long hit = ranked.stream().limit(k).filter(id -> labels.getOrDefault(id, 0) > 0).count();
    return (double) hit / relevant;
  }

  /** NDCG@k with gain 2^rel − 1 and discount log2(rank + 1); 0 when nothing is relevant. */
  static double ndcgAt(int k, List<Long> ranked, Map<Long, Integer> labels) {
    List<Integer> ideal = new ArrayList<>(labels.values());
    ideal.sort(Comparator.reverseOrder());
    double idcg = dcg(ideal.stream().limit(k).toList());
    if (idcg == 0) return 0;
    return dcg(ranked.stream().limit(k).map(id -> labels.getOrDefault(id, 0)).toList()) / idcg;
  }

  private static double dcg(List<Integer> rels) {
    double sum = 0;
    for (int i = 0; i < rels.size(); i++) {
      sum += (Math.pow(2, rels.get(i)) - 1) / (Math.log(i + 2) / Math.log(2));
    }
    return sum;
  }

  /** Nearest-rank 95th percentile. */
  static long p95(List<Long> values) {
    List<Long> s = values.stream().sorted().toList();
    return s.get((int) Math.ceil(0.95 * s.size()) - 1);
  }
}
