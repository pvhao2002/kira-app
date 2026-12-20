package com.kira.smartlife.audit;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.kira.smartlife.common.TraceIdFilter;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.Map;
import org.slf4j.MDC;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/**
 * Who changed what (spec §7.2, §13.3). Written in the caller's transaction so an audit row exists exactly when the
 * change does. Callers pass DTOs only, never secrets.
 */
@Component
public class AuditLog {

  private final JdbcClient jdbc;
  private final ObjectMapper json;

  public AuditLog(JdbcClient jdbc, ObjectMapper json) {
    this.jdbc = jdbc;
    this.json = json;
  }

  @Transactional(propagation = Propagation.MANDATORY)
  public void record(long actorId, String action, String entityType, long entityId, Object before, Object after) {
    Map<String, Object> details = new LinkedHashMap<>();
    details.put("before", before);
    details.put("after", after);
    jdbc.sql("""
            INSERT INTO audit_log (actor_id, action, entity_type, entity_id, before_hash, after_hash, details, trace_id)
            VALUES (?, ?, ?, ?, ?, ?, ?::jsonb, ?)""")
        .params(actorId, action, entityType, entityId, hash(before), hash(after), write(details),
            MDC.get(TraceIdFilter.MDC_KEY))
        .update();
  }

  private String hash(Object value) {
    if (value == null) {
      return null;
    }
    try {
      byte[] digest = MessageDigest.getInstance("SHA-256").digest(write(value).getBytes(StandardCharsets.UTF_8));
      return HexFormat.of().formatHex(digest);
    } catch (NoSuchAlgorithmException e) {
      throw new IllegalStateException(e);
    }
  }

  private String write(Object value) {
    try {
      return json.writeValueAsString(value);
    } catch (JsonProcessingException e) {
      throw new IllegalArgumentException("Audit details are not serializable", e);
    }
  }
}
