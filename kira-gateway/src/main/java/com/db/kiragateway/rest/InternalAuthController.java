package com.db.kiragateway.rest;

import com.db.kiragateway.auth.dto.PasswordResetRequest;
import com.db.kiragateway.auth.dto.RegisterRequest;
import com.db.kiragateway.auth.service.AuthService;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.HashMap;
import java.util.Map;

@RestController
@RequestMapping("/internal/auth")
@PreAuthorize("hasRole('ADMIN')")
public class InternalAuthController {

    private final AuthService authService;

    public InternalAuthController(AuthService authService) {
        this.authService = authService;
    }

    @PostMapping("/password")
    public ResponseEntity<?> resetPassword(@Valid @RequestBody PasswordResetRequest request) {
        var ok = authService.resetPasswordByUsername(request.username(), request.password());
        if (!ok) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of(
                    "status", "error",
                    "message", "User not found"
            ));
        }
        return ResponseEntity.ok(Map.of("status", "ok"));
    }

    @PostMapping("/register")
    public ResponseEntity<?> register(@Valid @RequestBody RegisterRequest request) {
        try {
            var created = authService.registerInternal(request.username(), request.password(), request.role());
            return ResponseEntity.status(HttpStatus.CREATED).body(Map.of(
                    "status", "ok",
                    "data", buildUserData(created.userId(), created.username(), created.role(), created.avatar())
            ));
        } catch (IllegalStateException ex) {
            return ResponseEntity.status(HttpStatus.CONFLICT).body(Map.of(
                    "status", "error",
                    "message", ex.getMessage()
            ));
        } catch (IllegalArgumentException ex) {
            return ResponseEntity.badRequest().body(Map.of(
                    "status", "error",
                    "message", ex.getMessage()
            ));
        }
    }

    private Map<String, Object> buildUserData(int userId, String username, String role, String avatar) {
        var data = new HashMap<String, Object>();
        data.put("userId", userId);
        data.put("username", username);
        data.put("role", role);
        data.put("avatar", avatar);
        return data;
    }
}
