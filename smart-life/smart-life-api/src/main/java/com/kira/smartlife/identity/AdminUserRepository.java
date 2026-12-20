package com.kira.smartlife.identity;

import java.util.Optional;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

@Repository
public class AdminUserRepository {

  public record AdminUser(long id, String emailNorm, String passwordHash, Role role, boolean enabled, long version) {}

  private static final String COLUMNS = "id, email_norm, password_hash, role, enabled, version";

  private final JdbcClient jdbc;

  public AdminUserRepository(JdbcClient jdbc) {
    this.jdbc = jdbc;
  }

  public Optional<AdminUser> findByEmail(String emailNorm) {
    return jdbc.sql("SELECT " + COLUMNS + " FROM admin_user WHERE email_norm = ?").param(emailNorm)
        .query(AdminUser.class).optional();
  }

  public Optional<AdminUser> findById(long id) {
    return jdbc.sql("SELECT " + COLUMNS + " FROM admin_user WHERE id = ?").param(id).query(AdminUser.class).optional();
  }

  public long count() {
    return jdbc.sql("SELECT count(*) FROM admin_user").query(Long.class).single();
  }

  public void insert(String emailNorm, String passwordHash, Role role) {
    jdbc.sql("INSERT INTO admin_user (email_norm, password_hash, role) VALUES (?, ?, ?)")
        .params(emailNorm, passwordHash, role.name()).update();
  }

  /** Optimistic update; 0 rows means a stale version or a missing user. Null fields are left unchanged. */
  public int update(long id, long expectedVersion, Role role, Boolean enabled) {
    return jdbc.sql("""
            UPDATE admin_user
               SET role = coalesce(?, role), enabled = coalesce(?, enabled), version = version + 1, updated_at = now()
             WHERE id = ? AND version = ?""")
        .params(role == null ? null : role.name(), enabled, id, expectedVersion).update();
  }

  public static String normalizeEmail(String email) {
    return email == null ? "" : email.strip().toLowerCase(java.util.Locale.ROOT);
  }
}
