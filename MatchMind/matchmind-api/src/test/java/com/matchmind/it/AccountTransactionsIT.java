package com.matchmind.it;

import java.util.UUID;
import java.util.Map;
import java.util.List;
import org.junit.jupiter.api.Test;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

class AccountTransactionsIT extends IntegrationTestBase {
    @Test void sheetRetriesAreAtomicAndTheReportStaysWithTheImageOwner() throws Exception {
        UUID image = UUID.randomUUID();
        db.update("INSERT INTO account_images(id,user_id,object_key) SELECT ?,id,? FROM users WHERE username=?",
            image, image.toString(), ADMIN);
        String payload = """
            {"importId":"%s","transactions":[
            {"reference":"d","type":"CREDIT","status":"SUCCESS","amount":80,"occurredAt":"2026-11-01T18:00:00Z"},
            {"reference":"w","type":"DEBIT","status":"SUCCESS","amount":90,"occurredAt":"2026-11-20T10:00:00+07:00"},
            {"reference":"wp","type":"DEBIT","status":"PENDING","amount":60,"occurredAt":"2026-11-20T11:00:00+07:00"},
            {"reference":"wc","type":"DEBIT","status":"CANCELLED","amount":70,"occurredAt":"2026-11-21T10:00:00+07:00"}]}
            """.formatted(image);
        String endpoint = "account/transactions";
        assertThat(external("other", endpoint, payload).getResponse().getStatus()).isEqualTo(403);
        assertThat(external("sheet", endpoint, payload.replace("\"amount\":90", "\"amount\":0")).getResponse().getStatus()).isEqualTo(400);
        // Bonuses are no longer a transaction type.
        assertThat(external("sheet", endpoint, payload.replace("\"type\":\"CREDIT\"", "\"type\":\"REWARD\"")).getResponse().getStatus()).isEqualTo(400);
        assertThat(db.queryForObject("SELECT count(*) FROM account_transactions WHERE import_id=?", Integer.class, image)).isZero();
        String providerId = adminPost("/api/v1/providers", Map.of("name", "Account sheet", "code", "account-sheet")).path("id").asText();
        String keys = "/api/v1/providers/" + providerId + "/keys";
        String ordinary = adminPost(keys, Map.of("label", "ordinary")).path("apiKey").asText();
        assertThat(externalWith(Map.of("X-Api-Key", ordinary), endpoint, payload).getResponse().getStatus()).isEqualTo(403);
        String scoped = adminPost(keys, Map.of("label", "sheet", "scopes", List.of("ACCOUNT_IMPORT"))).path("apiKey").asText();
        assertThat(externalWith(Map.of("X-Api-Key", scoped), endpoint, payload).getResponse().getStatus()).isEqualTo(200);
        assertThat(read(external("sheet", endpoint, payload)).path("duplicate").asBoolean()).isTrue();
        assertThat(external("sheet", endpoint, payload.replace("\"amount\":90", "\"amount\":95")).getResponse().getStatus()).isEqualTo(409);
        var account = adminGet("/api/v1/account/transactions?size=1");
        assertThat(account.path("transactions").size()).isOne();
        // Pending and cancelled withdrawals are not stored.
        assertThat(account.at("/meta/totalElements").asInt()).isEqualTo(2);
        assertThat(account.at("/transactions/0/status").isMissingNode()).isTrue();
        assertThat(account.at("/reports/allTime/profit").asInt()).isEqualTo(10);
        assertThat(account.at("/reports/allTime/withdrawals").asInt()).isEqualTo(90);
        assertThat(account.at("/reports/allTime/depositCount").asInt()).isEqualTo(1);
        assertThat(account.at("/reports/allTime/withdrawalCount").asInt()).isEqualTo(1);
        assertThat(account.at("/reports/allTime/rewards").isMissingNode()).isTrue();
        assertThat(account.at("/reports/weekly/0/periodStart").asText()).isEqualTo("2026-11-16");
        assertThat(account.at("/reports/weekly/0/depositCount").asInt()).isZero();
        assertThat(account.at("/reports/weekly/0/withdrawalCount").asInt()).isEqualTo(1);
        assertThat(account.at("/reports/weekly/1/depositCount").asInt()).isEqualTo(1);
        assertThat(account.at("/reports/weekly/1/periodStart").asText()).isEqualTo("2026-11-02");
        assertThat(account.at("/reports/weekly/1/profit").asInt()).isEqualTo(-80);
        assertThat(account.at("/reports/monthly/0/deposits").asInt()).isEqualTo(80);
        adminPost("/api/v1/users", Map.of("username","accountviewer","password","viewer-password-987","role","VIEWER"));
        String viewer = login("accountviewer","viewer-password-987");
        var other = read(mvc.perform(get("/api/v1/account/transactions").header("Authorization","Bearer " + viewer)).andReturn());
        assertThat(other.path("transactions").isArray()).isTrue();
        assertThat(other.path("transactions").size()).isZero();
        assertThat(other.at("/reports/allTime/profit").asInt()).isZero();
        assertThat(other.at("/reports/allTime/withdrawalCount").asInt()).isZero();
    }

    @Test void adminsAddUpdateAndDeleteTheirOwnTransactions() throws Exception {
        String ref = "manual-" + UUID.randomUUID();
        String base = "/api/v1/account/transactions";
        String body = """
            {"reference":"%s","type":"CREDIT","amount":1500000,"occurredAt":"2025-11-25T02:25:00+07:00"}""".formatted(ref);
        var added = send(post(base), body);
        assertThat(added.getStatus()).isEqualTo(201);
        assertThat(json.readTree(added.getContentAsString()).path("amount").asInt()).isEqualTo(1500000);
        assertThat(send(post(base), body).getStatus()).isEqualTo(409);
        assertThat(send(post(base), body.replace("CREDIT", "REWARD")).getStatus()).isEqualTo(400);
        assertThat(send(post(base), body.replace("1500000", "0")).getStatus()).isEqualTo(400);

        String fixed = ref + "-fixed";
        var updated = send(put(base + "/CREDIT/" + ref), """
            {"reference":"%s","amount":1000000,"occurredAt":"2025-11-25T03:25:00+07:00"}""".formatted(fixed));
        assertThat(updated.getStatus()).isEqualTo(200);
        assertThat(db.queryForMap("SELECT amount, occurred_at, import_id FROM account_transactions WHERE reference=?", fixed))
            .containsEntry("amount", new java.math.BigDecimal("1000000.0000"))
            .containsEntry("import_id", null);
        assertThat(db.queryForObject("SELECT occurred_at FROM account_transactions WHERE reference=?", java.time.OffsetDateTime.class, fixed)
            .toInstant()).isEqualTo(java.time.Instant.parse("2025-11-24T20:25:00Z"));
        assertThat(send(put(base + "/CREDIT/" + ref), updated.getContentAsString()).getStatus()).isEqualTo(404);
        assertThat(send(put(base + "/DEBIT/" + fixed), updated.getContentAsString()).getStatus()).isEqualTo(404);

        // Another user's transaction is invisible: same path, not found.
        adminPost("/api/v1/users", Map.of("username","ledgerviewer","password","viewer-password-987","role","VIEWER"));
        String viewer = login("ledgerviewer","viewer-password-987");
        assertThat(mvc.perform(delete(base + "/CREDIT/" + fixed).header("Authorization","Bearer " + viewer))
            .andReturn().getResponse().getStatus()).isEqualTo(403);

        assertThat(send(delete(base + "/CREDIT/" + fixed), null).getStatus()).isEqualTo(204);
        assertThat(send(delete(base + "/CREDIT/" + fixed), null).getStatus()).isEqualTo(404);
        assertThat(db.queryForObject("SELECT count(*) FROM account_transactions WHERE reference LIKE ?", Integer.class, ref + "%")).isZero();
        // Every manual change is traceable to the admin.
        assertThat(db.queryForObject("SELECT count(*) FROM external_api_requests WHERE actor = 'admin' "
            + "AND endpoint LIKE ? AND http_status = 204", Integer.class, "/api/v1/account/transactions/CREDIT/" + ref + "%")).isOne();
    }

    private org.springframework.mock.web.MockHttpServletResponse send(
        org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder request, String body) throws Exception {
        if (body != null) request.contentType(org.springframework.http.MediaType.APPLICATION_JSON).content(body);
        return mvc.perform(asAdmin(request)).andReturn().getResponse();
    }

    @Test void signedInUsersCreateImportsAndAnonymousCannot() throws Exception {
        var created = mvc.perform(asAdmin(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post("/api/v1/account/imports")))
            .andReturn().getResponse();
        assertThat(created.getStatus()).isEqualTo(201);
        String importId = json.readTree(created.getContentAsString()).path("importId").asText();
        assertThat(db.queryForObject("SELECT count(*) FROM account_images WHERE id=?::uuid AND object_key IS NULL", Integer.class, importId)).isOne();
        assertThat(mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post("/api/v1/account/imports"))
            .andReturn().getResponse().getStatus()).isEqualTo(401);
    }
}
