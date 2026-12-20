package com.kira.smartlife.identity;

import com.kira.smartlife.common.DomainException;
import com.kira.smartlife.identity.AdminUserRepository.AdminUser;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.servlet.http.HttpSession;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.time.Clock;
import java.util.Optional;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.core.context.SecurityContext;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.context.SecurityContextRepository;
import org.springframework.security.web.csrf.CsrfAuthenticationStrategy;
import org.springframework.security.web.csrf.CsrfToken;
import org.springframework.security.web.csrf.CsrfTokenRepository;
import org.springframework.security.web.csrf.CsrfTokenRequestAttributeHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/admin/auth")
public class AuthController {

  static final String BAD_CREDENTIALS = "Email hoặc mật khẩu không đúng.";

  public record LoginRequest(@NotBlank @Size(max = 254) String email, @NotBlank @Size(max = 200) String password) {}

  public record Me(long id, String email, Role role, String csrfToken) {}

  public record Csrf(String headerName, String token) {}

  private final AdminUserRepository users;
  private final PasswordEncoder encoder;
  private final LoginRateLimiter limiter;
  private final SecurityContextRepository contextRepo;
  private final CsrfAuthenticationStrategy csrfRotation;
  private final Clock clock;
  /** Compared against when the email is unknown, so both failures take the same time. */
  private final String dummyHash;

  public AuthController(AdminUserRepository users, PasswordEncoder encoder, LoginRateLimiter limiter,
                        SecurityContextRepository contextRepo, CsrfTokenRepository csrfRepo, Clock clock) {
    this.users = users;
    this.encoder = encoder;
    this.limiter = limiter;
    this.contextRepo = contextRepo;
    this.clock = clock;
    this.csrfRotation = new CsrfAuthenticationStrategy(csrfRepo);
    this.csrfRotation.setRequestHandler(new CsrfTokenRequestAttributeHandler());
    this.dummyHash = encoder.encode(UUID.randomUUID().toString());
  }

  /** Issues the XSRF-TOKEN cookie before login. Creates no session. */
  @GetMapping("/csrf")
  Csrf csrf(HttpServletRequest req) {
    CsrfToken token = (CsrfToken) req.getAttribute(CsrfToken.class.getName());
    return new Csrf(token.getHeaderName(), token.getToken());
  }

  @PostMapping("/login")
  Me login(@Valid @RequestBody LoginRequest body, HttpServletRequest req, HttpServletResponse res) {
    String email = AdminUserRepository.normalizeEmail(body.email());
    String limitKey = email + "|" + req.getRemoteAddr();
    limiter.reserveAttempt(limitKey);

    Optional<AdminUser> found = users.findByEmail(email);
    boolean passwordOk = encoder.matches(body.password(), found.map(AdminUser::passwordHash).orElse(dummyHash));
    if (found.isEmpty() || !found.get().enabled() || !passwordOk) {
      throw new DomainException(HttpStatus.UNAUTHORIZED, "INVALID_CREDENTIALS", BAD_CREDENTIALS);
    }
    limiter.reset(limitKey);
    AdminUser user = found.get();

    // New session id on every login (session fixation), even when the browser brought one.
    if (req.getSession(false) != null) {
      req.changeSessionId();
    }
    HttpSession session = req.getSession(true);
    CurrentActor actor = new CurrentActor(user.id(), user.role());
    Authentication auth = UsernamePasswordAuthenticationToken.authenticated(actor, null, actor.authorities());
    SecurityContext ctx = SecurityContextHolder.createEmptyContext();
    ctx.setAuthentication(auth);
    SecurityContextHolder.setContext(ctx);
    contextRepo.saveContext(ctx, req, res);
    session.setAttribute(SecurityConfig.LOGIN_AT, clock.instant());
    csrfRotation.onAuthentication(auth, req, res);

    return new Me(user.id(), user.emailNorm(), user.role(), currentCsrf(req));
  }

  @PostMapping("/logout")
  ResponseEntity<Void> logout(HttpServletRequest req) {
    HttpSession session = req.getSession(false);
    if (session != null) {
      session.invalidate(); // deletes the spring_session row
    }
    SecurityContextHolder.clearContext();
    return ResponseEntity.noContent().build();
  }

  @GetMapping("/me")
  Me me(@AuthenticationPrincipal CurrentActor actor, HttpServletRequest req) {
    AdminUser user = users.findById(actor.id())
        .orElseThrow(() -> new DomainException(HttpStatus.UNAUTHORIZED, "UNAUTHENTICATED", "Bạn cần đăng nhập."));
    return new Me(user.id(), user.emailNorm(), user.role(), currentCsrf(req));
  }

  private static String currentCsrf(HttpServletRequest req) {
    CsrfToken token = (CsrfToken) req.getAttribute(CsrfToken.class.getName());
    return token == null ? null : token.getToken();
  }
}
