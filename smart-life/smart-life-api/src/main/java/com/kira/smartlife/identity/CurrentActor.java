package com.kira.smartlife.identity;

import java.io.Serializable;
import java.util.List;
import org.springframework.security.core.AuthenticatedPrincipal;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.core.authority.SimpleGrantedAuthority;

/**
 * The logged-in admin, stored in the session. {@link #getName()} is the user id, which Spring Session indexes as the
 * principal name, so all sessions of a user can be found and revoked.
 */
public record CurrentActor(long id, Role role) implements AuthenticatedPrincipal, Serializable {

  @Override
  public String getName() {
    return Long.toString(id);
  }

  public List<GrantedAuthority> authorities() {
    return List.of(new SimpleGrantedAuthority("ROLE_" + role.name()));
  }
}
