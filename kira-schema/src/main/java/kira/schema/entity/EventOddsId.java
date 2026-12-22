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
public class EventOddsId implements Serializable {

    @Column(name = "event_id", nullable = false)
    private Long eventId;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, columnDefinition = "enum('hdc','ou','corner')")
    private OddsMarket market;

    /**
     * MySQL enum includes {@code pre-match}; stored as string literal matching the DB enum.
     */
    @Column(name = "type", nullable = false, columnDefinition = "enum('open','pre-match','half-time')")
    private String phaseType;
}
