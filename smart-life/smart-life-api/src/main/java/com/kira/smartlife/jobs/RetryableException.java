package com.kira.smartlife.jobs;

import java.time.Duration;

/** A temporary failure (timeout, 5xx, 429). {@code retryAfter} (nullable) is a floor for the next attempt. */
public class RetryableException extends Exception {

  private final Duration retryAfter;

  public RetryableException(String message, Duration retryAfter) {
    super(message);
    this.retryAfter = retryAfter;
  }

  public Duration retryAfter() {
    return retryAfter;
  }
}
