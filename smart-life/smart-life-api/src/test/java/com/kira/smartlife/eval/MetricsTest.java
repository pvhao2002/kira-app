package com.kira.smartlife.eval;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.within;

import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;

class MetricsTest {

  @Test
  void ndcgMatchesHandComputedExample() {
    // Ranked [3, 2, 0, 1] against ideal [3, 2, 1, 0], gain 2^rel - 1, discount log2(rank + 1):
    // DCG  = 7/1 + 3/log2(3) + 0/2 + 1/log2(5) = 7 + 1.892789 + 0 + 0.430677 = 9.323466
    // IDCG = 7/1 + 3/log2(3) + 1/2 + 0         = 7 + 1.892789 + 0.5         = 9.392789
    Map<Long, Integer> labels = Map.of(1L, 3, 2L, 2, 3L, 0, 4L, 1);
    assertThat(Metrics.ndcgAt(10, List.of(1L, 2L, 3L, 4L), labels)).isCloseTo(0.992620, within(1e-6));
    assertThat(Metrics.ndcgAt(10, List.of(1L, 2L, 4L, 3L), labels)).isCloseTo(1.0, within(1e-9));
    assertThat(Metrics.ndcgAt(10, List.of(), Map.of())).isZero(); // no relevant answer: scored apart (§8.4)
  }

  @Test
  void recallCountsOnlyRelevantWithinK() {
    Map<Long, Integer> labels = Map.of(1L, 3, 2L, 1, 3L, 0);
    assertThat(Metrics.recallAt(1, List.of(2L, 1L), labels)).isEqualTo(0.5);
    assertThat(Metrics.recallAt(20, List.of(2L, 1L, 3L), labels)).isEqualTo(1.0);
  }

  @Test
  void p95IsNearestRank() {
    assertThat(Metrics.p95(List.of(5L, 1L, 3L, 2L, 4L))).isEqualTo(5L);
    assertThat(Metrics.p95(java.util.stream.LongStream.rangeClosed(1, 100).boxed().toList())).isEqualTo(95L);
  }
}
