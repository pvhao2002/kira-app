-- E2E fixture for the dev stack (Task 3.6). Only ids 9000-9999 and "e2e-" slugs: rerunnable, leaves other dev rows alone.
-- Clock is the real one: the fresh offer is 1 h old, the expired one 72 h (SL_PRICE_MAX_AGE = PT24H).
BEGIN;
DELETE FROM placement WHERE article_id BETWEEN 9000 AND 9999;
DELETE FROM content_category WHERE article_id BETWEEN 9000 AND 9999;
DELETE FROM slug_redirect WHERE old_path LIKE '/bai-viet/e2e-%';
UPDATE article SET published_revision_id = NULL, state = 'DRAFT' WHERE id BETWEEN 9000 AND 9999;
DELETE FROM article_revision WHERE article_id BETWEEN 9000 AND 9999;
DELETE FROM article WHERE id BETWEEN 9000 AND 9999;
DELETE FROM author_profile WHERE id BETWEEN 9000 AND 9999;
DELETE FROM affiliate_link WHERE id BETWEEN 9000 AND 9999;
DELETE FROM offer WHERE id BETWEEN 9000 AND 9999;
DELETE FROM product_category WHERE product_id BETWEEN 9000 AND 9999;
DELETE FROM variant WHERE id BETWEEN 9000 AND 9999;
DELETE FROM product WHERE id BETWEEN 9000 AND 9999;
DELETE FROM category WHERE id BETWEEN 9000 AND 9999;
DELETE FROM shop WHERE id BETWEEN 9000 AND 9999;

INSERT INTO shop (id, platform, external_id, display_name) OVERRIDING SYSTEM VALUE VALUES (9001, 'shopee', 'e2e-shop', 'Shop E2E');
INSERT INTO category (id, slug, name, intro) OVERRIDING SYSTEM VALUE
VALUES (9011, 'e2e-goc-hoc', 'Góc học tập E2E', 'Đồ dùng cho bàn học, chọn theo nhu cầu đọc và viết.');

INSERT INTO product (id, slug, name, brand, description, limitations, visibility, verified_at) OVERRIDING SYSTEM VALUE VALUES
  (9101, 'e2e-den-ban', 'Đèn bàn E2E chống chói', 'Rạng Đông', 'Đèn bàn ánh sáng đều cho bàn học.', 'Chân đế hơi nặng.', 'PUBLIC', now()),
  (9104, 'e2e-ke-cu', 'Kệ sách E2E giá cũ', NULL, NULL, NULL, 'PUBLIC', NULL);
INSERT INTO product_category (product_id, category_id, is_primary) VALUES (9101, 9011, true), (9104, 9011, true);

INSERT INTO variant (id, product_id, code, label, spec_json, is_default) OVERRIDING SYSTEM VALUE VALUES
  (9201, 9101, 'default', NULL, '{"Công suất": "8 W"}', true),
  (9204, 9104, 'default', NULL, '{}', true);

INSERT INTO offer (id, variant_id, product_id, shop_id, source, external_ref, price_vnd, stock, checked_at)
OVERRIDING SYSTEM VALUE VALUES
  (9401, 9201, 9101, 9001, 'MANUAL', 'e2e-9401', 459000, 'IN_STOCK', now() - interval '1 hour'),
  (9404, 9204, 9104, 9001, 'MANUAL', 'e2e-9404', 399000, 'IN_STOCK', now() - interval '72 hours');

INSERT INTO affiliate_link (id, offer_id, campaign_id, url, seq, starts_at) OVERRIDING SYSTEM VALUE
SELECT 9600 + o.id - 9400, o.id, c.id, 'https://s.shopee.vn/e2e' || o.id, 1, now() - interval '30 days'
  FROM offer o, campaign c WHERE c.code = 'DEFAULT' AND o.id IN (9401, 9404);

INSERT INTO author_profile (id, slug, display_name, bio) OVERRIDING SYSTEM VALUE
VALUES (9001, 'e2e-tac-gia', 'Tác giả E2E', 'Viết bài kiểm thử.');

INSERT INTO article (id, slug, type, author_id) OVERRIDING SYSTEM VALUE VALUES
  (9301, 'e2e-chon-den', 'GUIDE', 9001),
  (9302, 'e2e-bai-da-go', 'GUIDE', 9001);

INSERT INTO article_revision (id, article_id, seq, workflow_state, title, summary, blocks_json, seo_json, created_by)
OVERRIDING SYSTEM VALUE
SELECT r.id, r.article_id, 1, 'PUBLISHED', r.title, r.summary, r.blocks::jsonb, '{}'::jsonb,
       (SELECT min(id) FROM admin_user)
  FROM (VALUES
    (9701, 9301, 'Chọn đèn bàn học E2E', 'Ánh sáng đều, không nhấp nháy khi đọc lâu.',
     '[{"type":"paragraph","blockId":"p1","inlines":[{"text":"Đèn tốt cần sáng đều và không nhấp nháy."}]},
       {"type":"heading","blockId":"h1","level":2,"text":"Gợi ý"},
       {"type":"product","blockId":"pick-1","productId":9101,"variantId":9201,"selection":"BEST_ELIGIBLE","note":"Hợp bàn học sâu 60 cm."},
       {"type":"faq","blockId":"f1","items":[{"question":"Đèn có nhấp nháy không?","answer":"Không, dùng driver dòng ổn định."}]}]'),
    (9702, 9302, 'Bài đã gỡ E2E', 'Đã gỡ.', '[]')
  ) AS r(id, article_id, title, summary, blocks);

INSERT INTO content_category (article_id, category_id, is_primary) VALUES (9301, 9011, true), (9302, 9011, true);
INSERT INTO placement (revision_id, article_id, block_id, position, product_id, variant_id, campaign_id)
SELECT 9701, 9301, 'pick-1', 0, 9101, 9201, c.id FROM campaign c WHERE c.code = 'DEFAULT';

UPDATE article SET published_revision_id = id + 400, published_at = now() - interval '1 day',
       first_published_at = now() - interval '1 day',
       state = CASE WHEN id = 9302 THEN 'ARCHIVED' ELSE 'PUBLISHED' END
 WHERE id IN (9301, 9302);

INSERT INTO slug_redirect (old_path, new_path) VALUES ('/bai-viet/e2e-slug-cu', '/bai-viet/e2e-chon-den');
COMMIT;
