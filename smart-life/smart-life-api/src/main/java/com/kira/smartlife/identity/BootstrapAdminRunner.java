package com.kira.smartlife.identity;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;

/** Creates the first ADMIN from SL_BOOTSTRAP_EMAIL / SL_BOOTSTRAP_PASSWORD_FILE, only while admin_user is empty. */
@Component
public class BootstrapAdminRunner implements ApplicationRunner {

  private static final Logger log = LoggerFactory.getLogger(BootstrapAdminRunner.class);

  private final AdminUserRepository users;
  private final PasswordEncoder encoder;
  private final String email;
  private final String passwordFile;

  public BootstrapAdminRunner(AdminUserRepository users, PasswordEncoder encoder,
                              @Value("${sl.bootstrap-email:}") String email,
                              @Value("${sl.bootstrap-password-file:}") String passwordFile) {
    this.users = users;
    this.encoder = encoder;
    this.email = email;
    this.passwordFile = passwordFile;
  }

  @Override
  public void run(ApplicationArguments args) throws IOException {
    if (email.isBlank() || passwordFile.isBlank() || users.count() > 0) {
      return;
    }
    String password = Files.readAllLines(Path.of(passwordFile)).stream().findFirst().orElse("").strip();
    if (password.length() < 12) {
      throw new IllegalStateException("SL_BOOTSTRAP_PASSWORD_FILE must hold a password of at least 12 characters");
    }
    users.insert(AdminUserRepository.normalizeEmail(email), encoder.encode(password), Role.ADMIN);
    log.info("Bootstrap admin created");
  }
}
