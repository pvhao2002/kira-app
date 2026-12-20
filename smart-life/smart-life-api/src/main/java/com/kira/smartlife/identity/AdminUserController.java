package com.kira.smartlife.identity;

import com.kira.smartlife.common.DomainException;
import com.kira.smartlife.common.ETags;
import com.kira.smartlife.identity.AdminUserRepository.AdminUser;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.session.FindByIndexNameSessionRepository;
import org.springframework.session.Session;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/admin/users")
@PreAuthorize("hasRole('ADMIN')")
public class AdminUserController {

  public record UserDto(long id, String email, Role role, boolean enabled, long version) {
    static UserDto of(AdminUser u) {
      return new UserDto(u.id(), u.emailNorm(), u.role(), u.enabled(), u.version());
    }
  }

  /** Only role and enabled can change here; anything else in the body is ignored. */
  public record UserPatch(Role role, Boolean enabled) {}

  private final AdminUserRepository users;
  private final FindByIndexNameSessionRepository<? extends Session> sessions;

  public AdminUserController(AdminUserRepository users, FindByIndexNameSessionRepository<? extends Session> sessions) {
    this.users = users;
    this.sessions = sessions;
  }

  @GetMapping("/{id}")
  ResponseEntity<UserDto> get(@PathVariable long id) {
    UserDto dto = UserDto.of(find(id));
    return ResponseEntity.ok().eTag(ETags.of(dto.version())).body(dto);
  }

  @PatchMapping("/{id}")
  ResponseEntity<UserDto> patch(@PathVariable long id, @RequestBody UserPatch body, HttpServletRequest req) {
    long expected = ETags.requireIfMatch(req);
    if (users.update(id, expected, body.role(), body.enabled()) == 0) {
      throw ETags.versionConflict(UserDto.of(find(id)));
    }
    // A changed role or a disabled account must not keep old sessions (spec §7.2, AC19).
    sessions.findByPrincipalName(Long.toString(id)).keySet().forEach(sessions::deleteById);
    UserDto dto = UserDto.of(find(id));
    return ResponseEntity.ok().eTag(ETags.of(dto.version())).body(dto);
  }

  private AdminUser find(long id) {
    return users.findById(id).orElseThrow(() -> new DomainException(HttpStatus.NOT_FOUND, "NOT_FOUND", "Không tìm thấy."));
  }
}
