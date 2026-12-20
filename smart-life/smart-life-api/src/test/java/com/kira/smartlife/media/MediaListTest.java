package com.kira.smartlife.media;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.kira.smartlife.support.PostgresTestBase;
import org.junit.jupiter.api.Test;

class MediaListTest extends PostgresTestBase {

  @Test
  void pagesNewestFirstAndFiltersStatus() throws Exception {
    long user = createUser("media-list-" + System.nanoTime() + "@smartlife.test", "EDITOR");
    String insert = "INSERT INTO media_asset (provider, object_key, status, mime_type, created_by, created_at) "
        + "VALUES ('LOCAL', ?, ?, 'image/png', ?, ?::timestamptz) RETURNING id";
    long older = jdbc.sql(insert).params("tmp/a" + System.nanoTime() + ".png", "PENDING", user, "2099-01-01T00:00:00Z")
        .query(Long.class).single();
    long newer = jdbc.sql(insert).params("tmp/b" + System.nanoTime() + ".png", "PENDING", user, "2099-01-02T00:00:00Z")
        .query(Long.class).single();
    jdbc.sql(insert).params("tmp/c" + System.nanoTime() + ".png", "DELETED", user, "2099-01-03T00:00:00Z")
        .query(Long.class).single();

    mvc.perform(get("/api/v1/admin/media?status=PENDING&size=2").with(loginAs("EDITOR")))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.items.length()").value(2))
        .andExpect(jsonPath("$.items[0].id").value(newer))
        .andExpect(jsonPath("$.items[1].id").value(older))
        .andExpect(jsonPath("$.size").value(2));
    mvc.perform(get("/api/v1/admin/media?status=NOPE").with(loginAs("EDITOR"))).andExpect(status().isUnprocessableEntity());
  }
}
