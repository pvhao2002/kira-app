package com.kira.smartlife.jobs;

import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Configuration;
import org.springframework.scheduling.annotation.EnableScheduling;

/** Background jobs; tests turn them off with {@code sl.jobs.scheduling-enabled=false} and drive workers by hand. */
@Configuration
@EnableScheduling
@ConditionalOnProperty(name = "sl.jobs.scheduling-enabled", matchIfMissing = true)
class SchedulingConfig {}
