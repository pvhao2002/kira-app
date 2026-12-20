package com.kira.smartlife.identity;

import com.kira.smartlife.common.GlobalExceptionHandler;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.servlet.http.HttpSession;
import java.io.IOException;
import java.time.Clock;
import java.time.Duration;
import java.util.stream.Stream;
import java.time.Instant;
import org.springframework.boot.actuate.autoconfigure.security.servlet.EndpointRequest;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.hierarchicalroles.RoleHierarchy;
import org.springframework.security.access.hierarchicalroles.RoleHierarchyImpl;
import org.springframework.security.config.annotation.method.configuration.EnableMethodSecurity;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configurers.AbstractHttpConfigurer;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.context.HttpSessionSecurityContextRepository;
import org.springframework.security.web.context.SecurityContextHolderFilter;
import org.springframework.security.web.context.SecurityContextRepository;
import org.springframework.security.web.csrf.CookieCsrfTokenRepository;
import org.springframework.security.web.csrf.CsrfException;
import org.springframework.security.web.csrf.CsrfTokenRepository;
import org.springframework.security.web.csrf.CsrfTokenRequestAttributeHandler;
import org.springframework.web.filter.OncePerRequestFilter;

/**
 * Admin session security (spec §13.1-13.3). Session cookie {@code SL_ADMIN} comes from Spring Session JDBC (see
 * application.yml). CSRF is double-submit: Angular reads the {@code XSRF-TOKEN} cookie and sends {@code X-XSRF-TOKEN}.
 */
@Configuration
@EnableMethodSecurity
public class SecurityConfig {

  public static final String LOGIN_AT = "SL_LOGIN_AT";
  private static final String[] CATALOG = Stream.of("categories", "products", "variants", "offers", "links",
      "campaigns").flatMap(r -> Stream.of("/api/v1/admin/" + r, "/api/v1/admin/" + r + "/**")).toArray(String[]::new);
  static final Duration ABSOLUTE_TIMEOUT = Duration.ofHours(12);

  @Bean
  static RoleHierarchy roleHierarchy() {
    return RoleHierarchyImpl.withDefaultRolePrefix()
        .role("ADMIN").implies("REVIEWER")
        .role("REVIEWER").implies("EDITOR")
        .build();
  }

  @Bean
  PasswordEncoder passwordEncoder() {
    return new BCryptPasswordEncoder(12);
  }

  @Bean
  SecurityContextRepository securityContextRepository() {
    return new HttpSessionSecurityContextRepository();
  }

  @Bean
  CsrfTokenRepository csrfTokenRepository() {
    CookieCsrfTokenRepository repo = CookieCsrfTokenRepository.withHttpOnlyFalse();
    repo.setCookieCustomizer(c -> c.secure(true).sameSite("Strict").path("/"));
    return repo;
  }

  @Bean
  SecurityFilterChain filterChain(HttpSecurity http, GlobalExceptionHandler errors, Clock clock,
                                  CsrfTokenRepository csrfRepo, SecurityContextRepository contextRepo) throws Exception {
    http
        .csrf(c -> c.csrfTokenRepository(csrfRepo)
            // Plain (non-XOR) handler: the SPA echoes the raw cookie value.
            .csrfTokenRequestHandler(new CsrfTokenRequestAttributeHandler())
            .ignoringRequestMatchers("/api/v1/public/**"))
        .securityContext(c -> c.securityContextRepository(contextRepo))
        .authorizeHttpRequests(a -> a
            .requestMatchers(EndpointRequest.toAnyEndpoint()).permitAll() // management port binds to 127.0.0.1
            .requestMatchers("/api/v1/public/**", "/error").permitAll()
            .requestMatchers(HttpMethod.GET, "/media/public/**").permitAll() // dev LocalMediaStore only
            .requestMatchers(HttpMethod.GET, "/api/v1/admin/auth/csrf").permitAll()
            .requestMatchers(HttpMethod.POST, "/api/v1/admin/auth/login", "/api/v1/admin/auth/logout").permitAll()
            // P0 catalog writes are REVIEWER+ (spec §9.2). Checked here, before the body is parsed or validated.
            .requestMatchers(HttpMethod.GET, CATALOG).hasRole("EDITOR")
            .requestMatchers(CATALOG).hasRole("REVIEWER")
            // Editors write article content and submit it; every other workflow step is a reviewer's (spec §2.1).
            .requestMatchers(HttpMethod.POST, "/api/v1/admin/articles/*/submit").hasRole("EDITOR")
            .requestMatchers(HttpMethod.POST, "/api/v1/admin/articles/*/*").hasRole("REVIEWER")
            .requestMatchers(HttpMethod.GET, "/api/v1/admin/collections/**", "/api/v1/admin/authors/**").hasRole("EDITOR")
            .requestMatchers("/api/v1/admin/collections/**").hasRole("REVIEWER")
            .requestMatchers("/api/v1/admin/authors/**").hasRole("ADMIN")
            .requestMatchers("/api/v1/admin/**").authenticated()
            .anyRequest().denyAll())
        .requestCache(c -> c.disable()) // no session for anonymous callers
        .formLogin(AbstractHttpConfigurer::disable)
        .httpBasic(AbstractHttpConfigurer::disable)
        .logout(AbstractHttpConfigurer::disable)
        .exceptionHandling(e -> e
            .authenticationEntryPoint((req, res, ex) ->
                errors.write(res, HttpStatus.UNAUTHORIZED, "UNAUTHENTICATED", "Bạn cần đăng nhập."))
            .accessDeniedHandler((req, res, ex) -> {
              if (ex instanceof CsrfException) {
                errors.write(res, HttpStatus.FORBIDDEN, "CSRF_INVALID", "Phiên làm việc không hợp lệ, hãy tải lại trang.");
              } else {
                errors.write(res, HttpStatus.FORBIDDEN, "FORBIDDEN", "Bạn không có quyền thực hiện thao tác này.");
              }
            }))
        .addFilterBefore(new AbsoluteTimeoutFilter(clock), SecurityContextHolderFilter.class);
    return http.build();
  }

  /** Spring Session only knows the 30-minute idle timeout; this ends any session 12 hours after login. */
  static class AbsoluteTimeoutFilter extends OncePerRequestFilter {
    private final Clock clock;

    AbsoluteTimeoutFilter(Clock clock) {
      this.clock = clock;
    }

    @Override
    protected void doFilterInternal(HttpServletRequest req, HttpServletResponse res, FilterChain chain)
        throws ServletException, IOException {
      HttpSession session = req.getSession(false);
      if (session != null && session.getAttribute(LOGIN_AT) instanceof Instant at
          && !clock.instant().isBefore(at.plus(ABSOLUTE_TIMEOUT))) {
        session.invalidate();
      }
      chain.doFilter(req, res);
    }
  }
}
