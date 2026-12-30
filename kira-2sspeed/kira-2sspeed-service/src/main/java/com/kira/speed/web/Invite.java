package com.kira.speed.web;

import com.kira.speed.race.Streets;
import com.kira.speed.store.Run;
import com.kira.speed.store.Runs;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.MediaType;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.util.HtmlUtils;

import java.io.IOException;

/**
 * The link of a challenge. Chat apps read the tags for their preview and run no script; a browser runs {@code vao.js} of
 * the client, which goes on into the game.
 */
@RestController
class Invite {
    private static final String PAGE = """
            <!doctype html>
            <html lang="vi">
            <head>
            <meta charset="utf-8">
            <meta name="viewport" content="width=device-width, initial-scale=1">
            <title>%1$s</title>
            <meta name="robots" content="noindex">
            <meta name="description" content="%2$s">
            <meta property="og:type" content="website">
            <meta property="og:site_name" content="Kira 2S Speed">
            <meta property="og:title" content="%1$s">
            <meta property="og:description" content="%2$s">
            <meta property="og:image" content="%3$s">
            <meta property="og:image:width" content="1200">
            <meta property="og:image:height" content="630">
            <meta name="twitter:card" content="summary_large_image">
            <script src="/vao.js"></script>
            </head>
            <body><p><a href="/">Vào Kira 2S Speed</a></p></body>
            </html>
            """;

    private final Runs runs;
    private final String site;

    /** @param site where the pictures are: a preview needs whole addresses */
    Invite(Runs runs, @Value("${app.site}") String site) {
        this.runs = runs;
        this.site = site;
    }

    @GetMapping(path = "/thach-dau/{id}", produces = MediaType.TEXT_HTML_VALUE + ";charset=UTF-8")
    String page(@PathVariable String id) throws IOException {
        Run run = runs.peek(id);
        if (run == null) return fill("Kira 2S Speed", "Đua xe 3D ngay trên trình duyệt. Gõ tên là chơi, không cần đăng ký.", "game");
        Streets.Street street = Streets.ALL.get(run.map());
        return fill("%s thách bạn: %s, %s".formatted(run.name(), street.name(), time(run.ms())),
                "Chạy nhanh hơn được không? Mở link là đua, không cần đăng ký.", street.id());
    }

    private String fill(String title, String text, String picture) {
        return PAGE.formatted(HtmlUtils.htmlEscape(title, "UTF-8"), HtmlUtils.htmlEscape(text, "UTF-8"), HtmlUtils.htmlEscape(site + "/xem-truoc/" + picture + ".jpg", "UTF-8"));
    }

    /** 65123 → 1:05.123 */
    private static String time(int ms) {
        return "%d:%02d.%03d".formatted(ms / 60_000, ms / 1000 % 60, ms % 1000);
    }
}
