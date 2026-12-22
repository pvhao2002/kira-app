package kira.schema.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Embeddable;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import kira.schema.entity.enums.OddsMarket;
import lombok.EqualsAndHashCode;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.io.Serializable;

@Embeddable
@Getter
@Setter
@NoArgsConstructor
@EqualsAndHashCode
public class EventOddsTimelineId implements Serializable {

    @Column(name = "event_id", nullable = false)
    private Long eventId;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, columnDefinition = "enum('hdc','ou','corner')")
    private OddsMarket market;

    /** Row number inside the event; only makes the key unique. Order by crawled_at. */
    @Column(nullable = false, columnDefinition = "smallint unsigned")
    private Integer seq;
}
