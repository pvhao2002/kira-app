package com.kira.smartlife.jobs;

import java.time.Instant;
import java.util.UUID;

/** An event as consumers see it. {@code payloadJson} holds ids and versions only, never business data. */
public record OutboxEvent(UUID eventId, String type, long aggregateId, long aggregateVersion, String payloadJson,
                          Instant createdAt) {}
