package kira.schema.entity;

import jakarta.persistence.Column;
import jakarta.persistence.EmbeddedId;
import jakarta.persistence.Entity;
import jakarta.persistence.Table;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.math.BigDecimal;
import java.time.LocalDateTime;

/** ~500M rows, always accessed by event_id: the clustered primary key is deliberately the only index. */
@Entity
@Table(name = "event_odds_timeline")
@Getter
@Setter
@NoArgsConstructor
public class EventOddsTimeline {

    @EmbeddedId
    private EventOddsTimelineId id;

    /** hdc: home handicap (-0.75 = home gives 0.5/1). ou, corner: total. */
    @Column(precision = 5, scale = 2)
    private BigDecimal line;

    @Column(name = "price_a", precision = 6, scale = 2)
    private BigDecimal priceA;

    @Column(name = "price_b", precision = 6, scale = 2)
    private BigDecimal priceB;

    @Column(length = 25)
    private String goal;

    @Column(name = "match_minute", length = 10)
    private String matchMinute;

    @Column(name = "crawled_at")
    private LocalDateTime crawledAt;
}
