package com.kira.smartlife.common;

import com.fasterxml.jackson.annotation.JsonInclude;
import java.util.List;
import org.slf4j.MDC;

/**
 * The one error body (spec §9.1). {@code current} is only set on 412, carrying the server's version of the resource.
 */
public record ApiError(int status, String code, String message, List<FieldError> fieldErrors, String traceId,
                       @JsonInclude(JsonInclude.Include.NON_NULL) Object current) {

  public record FieldError(String field, String code, String message) {}

  public static ApiError of(int status, String code, String message) {
    return new ApiError(status, code, message, List.of(), MDC.get(TraceIdFilter.MDC_KEY), null);
  }
}
