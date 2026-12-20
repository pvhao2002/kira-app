package com.kira.smartlife.common;

import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.util.List;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.web.multipart.MaxUploadSizeExceededException;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.core.AuthenticationException;
import org.springframework.web.ErrorResponse;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.MissingRequestHeaderException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.method.annotation.HandlerMethodValidationException;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;
import org.springframework.web.servlet.resource.NoResourceFoundException;

/** Maps every failure to {@link ApiError}. Unexpected errors are logged with the trace id and returned blank. */
@RestControllerAdvice
public class GlobalExceptionHandler {

  private static final Logger log = LoggerFactory.getLogger(GlobalExceptionHandler.class);

  private final ObjectMapper json;

  public GlobalExceptionHandler(ObjectMapper json) {
    this.json = json;
  }

  @ExceptionHandler(DomainException.class)
  ResponseEntity<ApiError> domain(DomainException e) {
    ApiError base = ApiError.of(e.status().value(), e.code(), e.getMessage());
    ApiError body = new ApiError(base.status(), base.code(), base.message(), e.fieldErrors(), base.traceId(),
        e.current());
    ResponseEntity.BodyBuilder res = ResponseEntity.status(e.status());
    if (e.retryAfter() != null) {
      res.header(HttpHeaders.RETRY_AFTER, Long.toString(Math.max(1, e.retryAfter().toSeconds())));
    }
    return res.body(body);
  }

  @ExceptionHandler(MethodArgumentNotValidException.class)
  ResponseEntity<ApiError> invalid(MethodArgumentNotValidException e) {
    List<ApiError.FieldError> fields = e.getBindingResult().getFieldErrors().stream()
        .map(f -> new ApiError.FieldError(f.getField(), f.getCode(), f.getDefaultMessage()))
        .toList();
    ApiError base = ApiError.of(422, "VALIDATION_FAILED", "Dữ liệu không hợp lệ.");
    return ResponseEntity.unprocessableEntity()
        .body(new ApiError(422, base.code(), base.message(), fields, base.traceId(), null));
  }

  /** Invalid query/path parameters, e.g. a filter out of range (spec §9.1: 422 for a wrong filter). */
  @ExceptionHandler(HandlerMethodValidationException.class)
  ResponseEntity<ApiError> invalidParams(HandlerMethodValidationException e) {
    List<ApiError.FieldError> fields = e.getParameterValidationResults().stream()
        .flatMap(r -> r.getResolvableErrors().stream().map(err -> new ApiError.FieldError(
            r.getMethodParameter().getParameterName(),
            err.getCodes() == null || err.getCodes().length == 0 ? "Invalid" : err.getCodes()[err.getCodes().length - 1],
            err.getDefaultMessage())))
        .toList();
    ApiError base = ApiError.of(422, "VALIDATION_FAILED", "Dữ liệu không hợp lệ.");
    return ResponseEntity.unprocessableEntity()
        .body(new ApiError(422, base.code(), base.message(), fields, base.traceId(), null));
  }

  @ExceptionHandler({HttpMessageNotReadableException.class, MethodArgumentTypeMismatchException.class,
      MissingRequestHeaderException.class})
  ResponseEntity<ApiError> badRequest(Exception e) {
    return ResponseEntity.badRequest().body(ApiError.of(400, "BAD_REQUEST", "Yêu cầu không hợp lệ."));
  }

  /** A DB constraint caught what validation did not (unique slug, overlapping links...). The SQL is never echoed. */
  @ExceptionHandler(DataIntegrityViolationException.class)
  ResponseEntity<ApiError> constraint(DataIntegrityViolationException e) {
    String code = e instanceof DuplicateKeyException ? "DUPLICATE" : "CONSTRAINT_VIOLATION";
    return ResponseEntity.status(409).body(ApiError.of(409, code, "Dữ liệu bị trùng hoặc xung đột với dữ liệu hiện có."));
  }

  @ExceptionHandler(MaxUploadSizeExceededException.class)
  ResponseEntity<ApiError> tooLarge() {
    return ResponseEntity.status(413).body(ApiError.of(413, "PAYLOAD_TOO_LARGE", "Tệp quá lớn."));
  }

  @ExceptionHandler(NoResourceFoundException.class)
  ResponseEntity<ApiError> notFound() {
    return ResponseEntity.status(404).body(ApiError.of(404, "NOT_FOUND", "Không tìm thấy."));
  }

  // @PreAuthorize failures surface here, not in the security filter chain.
  @ExceptionHandler(AccessDeniedException.class)
  ResponseEntity<ApiError> forbidden() {
    return ResponseEntity.status(403).body(ApiError.of(403, "FORBIDDEN", "Bạn không có quyền thực hiện thao tác này."));
  }

  @ExceptionHandler(AuthenticationException.class)
  ResponseEntity<ApiError> unauthenticated() {
    return ResponseEntity.status(401).body(ApiError.of(401, "UNAUTHENTICATED", "Bạn cần đăng nhập."));
  }

  @ExceptionHandler(Exception.class)
  ResponseEntity<ApiError> unexpected(Exception e) {
    // Spring's own 4xx (wrong method, unsupported media type...) keep their status.
    if (e instanceof ErrorResponse er && er.getStatusCode().is4xxClientError()) {
      int status = er.getStatusCode().value();
      return ResponseEntity.status(status).body(ApiError.of(status, "BAD_REQUEST", "Yêu cầu không hợp lệ."));
    }
    log.error("Unexpected error", e);
    return ResponseEntity.status(500).body(ApiError.of(500, "INTERNAL_ERROR", "Đã có lỗi xảy ra, vui lòng thử lại."));
  }

  /** For the security filter chain, which runs before MVC. */
  public void write(HttpServletResponse res, HttpStatus status, String code, String message) throws IOException {
    res.setStatus(status.value());
    res.setContentType(MediaType.APPLICATION_JSON_VALUE);
    res.setCharacterEncoding("UTF-8");
    json.writeValue(res.getOutputStream(), ApiError.of(status.value(), code, message));
  }
}
