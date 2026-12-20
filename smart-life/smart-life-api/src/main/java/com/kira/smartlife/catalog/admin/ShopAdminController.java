package com.kira.smartlife.catalog.admin;

import java.util.List;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** Shops, read-only: rows come from CSV imports. The offer form picks one by name. */
@RestController
@RequestMapping("/api/v1/admin/shops")
@PreAuthorize("hasRole('EDITOR')")
public class ShopAdminController {

  public record ShopDto(long id, String platform, String externalId, String displayName, String status) {}

  private final JdbcClient jdbc;

  public ShopAdminController(JdbcClient jdbc) {
    this.jdbc = jdbc;
  }

  // ponytail: unpaged; page it once shops number in the thousands.
  @GetMapping
  List<ShopDto> list() {
    return jdbc.sql("SELECT id, platform, external_id, display_name, status FROM shop ORDER BY display_name, id")
        .query(ShopDto.class).list();
  }
}
