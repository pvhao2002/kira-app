package com.kira.smartlife.jobs;

import java.util.Set;

/**
 * A subscriber to outbox events. Delivery is at-least-once: {@link #handle} must be idempotent and should compare the
 * event's aggregate version with what it already applied. Exception messages are stored as {@code last_error}, so they
 * must not contain secrets or full URLs.
 */
public interface Consumer {

  /** Stable id stored in {@code event_delivery.consumer}; renaming it orphans pending deliveries. */
  String name();

  Set<String> types();

  void handle(OutboxEvent e) throws RetryableException, PermanentException;
}
