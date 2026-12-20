package com.kira.smartlife.common;

import java.time.Duration;
import java.util.List;
import org.springframework.http.HttpStatus;

/** A business error with a stable code; the message is shown to users, so it is Vietnamese and leaks nothing. */
public class DomainException extends RuntimeException {

  private final HttpStatus status;
  private final String code;
  private final Duration retryAfter;
  private final Object current;
  private final List<ApiError.FieldError> fieldErrors;

  public DomainException(HttpStatus status, String code, String message) {
    this(status, code, message, null, null);
  }

  public DomainException(HttpStatus status, String code, String message, Duration retryAfter, Object current) {
    super(message, null, false, false);
    this.status = status;
    this.code = code;
    this.retryAfter = retryAfter;
    this.current = current;
    this.fieldErrors = List.of();
  }

  /** 422 with per-field problems, for validation done in code (block JSON, cross-row checks). */
  public DomainException(String code, String message, List<ApiError.FieldError> fieldErrors) {
    super(message, null, false, false);
    this.status = HttpStatus.UNPROCESSABLE_ENTITY;
    this.code = code;
    this.retryAfter = null;
    this.current = null;
    this.fieldErrors = List.copyOf(fieldErrors);
  }

  public HttpStatus status() { return status; }
  public String code() { return code; }
  public Duration retryAfter() { return retryAfter; }
  public Object current() { return current; }
  public List<ApiError.FieldError> fieldErrors() { return fieldErrors; }
}
