package com.kira.smartlife.catalog;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.kira.smartlife.support.PostgresTestBase;
import org.junit.jupiter.api.Test;

class ShopAdminTest extends PostgresTestBase {

  @Test
  void listsShopsByName() throws Exception {
    String tag = "t" + System.nanoTime();
    jdbc.sql("INSERT INTO shop (platform, external_id, display_name) VALUES ('shopee', ?, ?), ('shopee', ?, ?)")
        .params(tag + "b", "Zeta " + tag, tag + "a", "Alpha " + tag).update();
    mvc.perform(get("/api/v1/admin/shops").with(loginAs("EDITOR")))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$[?(@.displayName == 'Alpha %s')].externalId".formatted(tag)).value(tag + "a"))
        .andExpect(jsonPath("$[?(@.displayName == 'Alpha %s')].status".formatted(tag)).value("APPROVED"));
    // Sorted by display name: Alpha comes before Zeta.
    String body = mvc.perform(get("/api/v1/admin/shops").with(loginAs("EDITOR"))).andReturn().getResponse()
        .getContentAsString();
    org.assertj.core.api.Assertions.assertThat(body.indexOf("Alpha " + tag)).isLessThan(body.indexOf("Zeta " + tag));
  }
}
