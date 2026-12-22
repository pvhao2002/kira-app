package com.db.kiragateway.config.security;

import com.db.kiragateway.auth.service.AuthService;
import com.db.kiragateway.rest.InternalAuthController;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.autoconfigure.EnableAutoConfiguration;
import org.springframework.boot.autoconfigure.jdbc.DataSourceAutoConfiguration;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.client.TestRestTemplate;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.security.oauth2.jwt.JwsHeader;
import org.springframework.security.oauth2.jwt.JwtClaimsSet;
import org.springframework.security.oauth2.jwt.JwtEncoder;
import org.springframework.security.oauth2.jwt.JwtEncoderParameters;
import org.springframework.test.context.bean.override.mockito.MockitoBean;

import java.time.Instant;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

/** These two endpoints can take over any account: they must stay ADMIN only. */
@SpringBootTest(classes = InternalAuthAccessTest.Web.class, webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class InternalAuthAccessTest {

    @Configuration
    @EnableAutoConfiguration(exclude = DataSourceAutoConfiguration.class)
    @Import({SecurityConfig.class, InternalAuthController.class})
    static class Web {
    }

    private static final String RESET = "/internal/auth/password";
    private static final String REGISTER = "/internal/auth/register";

    @Autowired
    private TestRestTemplate http;
    @Autowired
    private JwtEncoder jwtEncoder;
    @Autowired
    private AppSecurityProperties props;
    @MockitoBean
    private AuthService authService;

    @Test
    void anonymousCannotResetPasswordOrRegister() {
        assertThat(post(RESET, null)).isIn(401, 403);
        assertThat(post(REGISTER, null)).isIn(401, 403);
        verifyNoInteractions(authService);
    }

    @Test
    void ordinaryUserCannotResetPasswordOrRegister() {
        assertThat(post(RESET, "user")).isEqualTo(403);
        assertThat(post(REGISTER, "user")).isEqualTo(403);
        verifyNoInteractions(authService);
    }

    @Test
    void adminCanResetPassword() {
        when(authService.resetPasswordByUsername("someone", "Str0ng-pass-1")).thenReturn(true);

        assertThat(post(RESET, "admin")).isEqualTo(200);

        verify(authService).resetPasswordByUsername("someone", "Str0ng-pass-1");
    }

    private int post(String path, String role) {
        var headers = new HttpHeaders();
        headers.setContentType(MediaType.APPLICATION_JSON);
        if (role != null) {
            var now = Instant.now();
            headers.setBearerAuth(jwtEncoder.encode(JwtEncoderParameters.from(
                    JwsHeader.with(MacAlgorithm.HS256).build(),
                    JwtClaimsSet.builder().issuer(props.getJwt().getIssuer()).subject("1").claim("role", role)
                            .issuedAt(now).expiresAt(now.plusSeconds(60)).build())).getTokenValue());
        }
        var body = "{\"username\":\"someone\",\"password\":\"Str0ng-pass-1\",\"role\":\"admin\"}";
        return http.postForEntity(path, new HttpEntity<>(body, headers), String.class).getStatusCode().value();
    }
}
