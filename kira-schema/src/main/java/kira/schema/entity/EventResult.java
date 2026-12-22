package kira.schema.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import kira.schema.entity.enums.MatchOutcome;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.time.LocalDateTime;

@Entity
@Table(name = "event_result")
@Getter
@Setter
@NoArgsConstructor
public class EventResult {

    @Id
    @Column(name = "event_id")
    private Long eventId;

    @Enumerated(EnumType.STRING)
    @Column(name = "ht_result", columnDefinition = "enum('H','D','A','None')")
    private MatchOutcome htResult;

    @Column(name = "ht_goal_str", length = 10)
    private String htGoalStr;

    @Enumerated(EnumType.STRING)
    @Column(name = "ft_result", columnDefinition = "enum('H','D','A','None')")
    private MatchOutcome ftResult;

    @Column(name = "ft_goal_str", length = 10)
    private String ftGoalStr;

    @Column(name = "ht_home_goal")
    private Integer htHomeGoal;

    @Column(name = "ht_away_goal")
    private Integer htAwayGoal;

    @Column(name = "ft_home_goal")
    private Integer ftHomeGoal;

    @Column(name = "ft_away_goal")
    private Integer ftAwayGoal;

    @Column(name = "ht_total_goal", columnDefinition = "tinyint unsigned generated always as (ht_home_goal + ht_away_goal) stored", insertable = false, updatable = false)
    private Integer htTotalGoal;

    @Column(name = "ft_total_goal", columnDefinition = "tinyint unsigned generated always as (ft_home_goal + ft_away_goal) stored", insertable = false, updatable = false)
    private Integer ftTotalGoal;

    @Column(name = "ht_home_corner")
    private Integer htHomeCorner;

    @Column(name = "ht_away_corner")
    private Integer htAwayCorner;

    @Column(name = "ft_home_corner")
    private Integer ftHomeCorner;

    @Column(name = "ft_away_corner")
    private Integer ftAwayCorner;

    @Column(name = "ht_total_corner", columnDefinition = "tinyint unsigned generated always as (ht_home_corner + ht_away_corner) stored", insertable = false, updatable = false)
    private Integer htTotalCorner;

    @Column(name = "ft_total_corner", columnDefinition = "tinyint unsigned generated always as (ft_home_corner + ft_away_corner) stored", insertable = false, updatable = false)
    private Integer ftTotalCorner;

    @Column(name = "ht_home_yellow_card")
    private Integer htHomeYellowCard;

    @Column(name = "ht_away_yellow_card")
    private Integer htAwayYellowCard;

    @Column(name = "ft_home_yellow_card")
    private Integer ftHomeYellowCard;

    @Column(name = "ft_away_yellow_card")
    private Integer ftAwayYellowCard;

    @Column(name = "ht_total_yellow_card", columnDefinition = "tinyint unsigned generated always as (ht_home_yellow_card + ht_away_yellow_card) stored", insertable = false, updatable = false)
    private Integer htTotalYellowCard;

    @Column(name = "ft_total_yellow_card", columnDefinition = "tinyint unsigned generated always as (ft_home_yellow_card + ft_away_yellow_card) stored", insertable = false, updatable = false)
    private Integer ftTotalYellowCard;

    @Column(name = "ht_home_foul")
    private Integer htHomeFoul;

    @Column(name = "ht_away_foul")
    private Integer htAwayFoul;

    @Column(name = "ft_home_foul")
    private Integer ftHomeFoul;

    @Column(name = "ft_away_foul")
    private Integer ftAwayFoul;

    @Column(name = "ht_total_foul", columnDefinition = "tinyint unsigned generated always as (ht_home_foul + ht_away_foul) stored", insertable = false, updatable = false)
    private Integer htTotalFoul;

    @Column(name = "ft_total_foul", columnDefinition = "tinyint unsigned generated always as (ft_home_foul + ft_away_foul) stored", insertable = false, updatable = false)
    private Integer ftTotalFoul;

    @Column(name = "ht_home_offside")
    private Integer htHomeOffside;

    @Column(name = "ht_away_offside")
    private Integer htAwayOffside;

    @Column(name = "ft_home_offside")
    private Integer ftHomeOffside;

    @Column(name = "ft_away_offside")
    private Integer ftAwayOffside;

    @Column(name = "ht_total_offside", columnDefinition = "tinyint unsigned generated always as (ht_home_offside + ht_away_offside) stored", insertable = false, updatable = false)
    private Integer htTotalOffside;

    @Column(name = "ft_total_offside", columnDefinition = "tinyint unsigned generated always as (ft_home_offside + ft_away_offside) stored", insertable = false, updatable = false)
    private Integer ftTotalOffside;

    @Column(name = "ht_home_total_shot")
    private Integer htHomeTotalShot;

    @Column(name = "ht_away_total_shot")
    private Integer htAwayTotalShot;

    @Column(name = "ft_home_total_shot")
    private Integer ftHomeTotalShot;

    @Column(name = "ft_away_total_shot")
    private Integer ftAwayTotalShot;

    @Column(name = "ht_total_shot", columnDefinition = "tinyint unsigned generated always as (ht_home_total_shot + ht_away_total_shot) stored", insertable = false, updatable = false)
    private Integer htTotalShot;

    @Column(name = "ft_total_shot", columnDefinition = "tinyint unsigned generated always as (ft_home_total_shot + ft_away_total_shot) stored", insertable = false, updatable = false)
    private Integer ftTotalShot;

    @Column(name = "ht_home_shot_on_target")
    private Integer htHomeShotOnTarget;

    @Column(name = "ht_away_shot_on_target")
    private Integer htAwayShotOnTarget;

    @Column(name = "ft_home_shot_on_target")
    private Integer ftHomeShotOnTarget;

    @Column(name = "ft_away_shot_on_target")
    private Integer ftAwayShotOnTarget;

    @Column(name = "ht_total_shot_on_target", columnDefinition = "tinyint unsigned generated always as (ht_home_shot_on_target + ht_away_shot_on_target) stored", insertable = false, updatable = false)
    private Integer htTotalShotOnTarget;

    @Column(name = "ft_total_shot_on_target", columnDefinition = "tinyint unsigned generated always as (ft_home_shot_on_target + ft_away_shot_on_target) stored", insertable = false, updatable = false)
    private Integer ftTotalShotOnTarget;

    @Column(name = "created_at", columnDefinition = "DATETIME DEFAULT CURRENT_TIMESTAMP")
    private LocalDateTime createdAt;

    @Column(name = "updated_at", columnDefinition = "DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP")
    private LocalDateTime updatedAt;
}
