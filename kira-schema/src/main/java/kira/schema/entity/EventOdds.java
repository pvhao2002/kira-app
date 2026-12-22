package kira.schema.entity;

import jakarta.persistence.Column;
import jakarta.persistence.EmbeddedId;
import jakarta.persistence.Entity;
import jakarta.persistence.Index;
import jakarta.persistence.Table;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.math.BigDecimal;

@Entity
@Table(
        name = "event_odds",
        indexes = @Index(name = "idx_event_odds_line_price", columnList = "market, type, line, price_a, price_b"))
@Getter
@Setter
@NoArgsConstructor
public class EventOdds {

    @EmbeddedId
    private EventOddsId id;

    /** hdc: home handicap (-0.75 = home gives 0.5/1). ou, corner: total. */
    @Column(precision = 5, scale = 2)
    private BigDecimal line;

    @Column(name = "price_a", precision = 6, scale = 2)
    private BigDecimal priceA;

    @Column(name = "price_b", precision = 6, scale = 2)
    private BigDecimal priceB;
}
