-- Spec §15.1 fixture. Clock: 2026-12-18T03:00:00Z; prices are fresh from 2026-12-17T03:00Z (PT24H) and bands from
-- 2026-11-18T03:00Z (P30D). Articles 301 and 302 are published and both reference 101; 303 is an unreviewed draft.
DELETE FROM search_document;
DELETE FROM event_delivery;
DELETE FROM outbox_event;
DELETE FROM placement;
DELETE FROM collection_item;
DELETE FROM collection;
DELETE FROM content_category;
DELETE FROM slug_redirect;
UPDATE article SET published_revision_id = NULL, state = 'DRAFT';
DELETE FROM article_revision;
DELETE FROM article;
DELETE FROM author_profile;
DELETE FROM affiliate_link;
DELETE FROM offer;
DELETE FROM product_category;
DELETE FROM variant;
DELETE FROM product;
DELETE FROM category;
DELETE FROM shop;
DELETE FROM import_batch;

INSERT INTO shop (id, platform, external_id, display_name) OVERRIDING SYSTEM VALUE
VALUES (1, 'shopee', 'shop-1', 'Shop Một');

INSERT INTO category (id, slug, name) OVERRIDING SYSTEM VALUE VALUES (11, 'goc-lam-viec', 'Góc làm việc');

INSERT INTO product (id, slug, name, brand, model_code, visibility) OVERRIDING SYSTEM VALUE VALUES
  (101, 'den-ban-led-chong-can', 'Đèn bàn LED chống cận', 'Xiaomi', NULL, 'PUBLIC'),
  (102, 'quat-de-ban-mini', 'Quạt để bàn mini', 'Sunhouse', NULL, 'PUBLIC'),
  (103, 'chuot-khong-day-hai-mau', 'Chuột không dây hai màu', 'Rapoo', NULL, 'PUBLIC'),
  (104, 'ke-man-hinh-go', 'Kệ màn hình gỗ', NULL, NULL, 'PUBLIC'),
  (105, 'tham-lot-chuot-da', 'Thảm lót chuột da', NULL, NULL, 'PUBLIC'),
  (106, 'ban-gap-go-mini', 'Bàn gấp gỗ mini', NULL, NULL, 'PUBLIC'),
  (107, 'logitech-g304', 'Chuột Logitech G304', 'Logitech', 'G304', 'PUBLIC'),
  (108, 'logitech-g3040', 'Bàn phím Logitech G3040', 'Logitech', 'G3040', 'PUBLIC'),
  (109, 'gia-do-laptop', 'Giá đỡ laptop nhôm', NULL, NULL, 'PUBLIC');

INSERT INTO product_category (product_id, category_id, is_primary)
SELECT id, 11, true FROM product WHERE id BETWEEN 101 AND 109;

INSERT INTO variant (id, product_id, code, label, spec_json, is_default,
                     price_band_min_vnd, price_band_max_vnd, price_band_verified_at) OVERRIDING SYSTEM VALUE VALUES
  (201, 101, 'default', NULL, '{}', true, NULL, NULL, NULL),
  (202, 102, 'default', NULL, '{}', true, NULL, NULL, NULL),
  (203, 103, 'trang', 'Trắng', '{"color": "trắng"}', false, NULL, NULL, NULL),
  (213, 103, 'den', 'Đen', '{"color": "đen"}', true, NULL, NULL, NULL),
  (204, 104, 'default', NULL, '{}', true, NULL, NULL, NULL),
  (205, 105, 'default', NULL, '{}', true, 350000, 420000, '2026-12-12T03:00:00Z'),
  (206, 106, 'default', NULL, '{}', true, NULL, NULL, NULL),
  (207, 107, 'default', NULL, '{}', true, NULL, NULL, NULL),
  (208, 108, 'default', NULL, '{}', true, NULL, NULL, NULL),
  (209, 109, 'default', NULL, '{}', true, NULL, NULL, NULL);

INSERT INTO offer (id, variant_id, product_id, shop_id, source, external_ref, price_vnd, stock, checked_at)
OVERRIDING SYSTEM VALUE VALUES
  (401, 201, 101, 1, 'FIXTURE', '401', 459000, 'IN_STOCK', '2026-12-18T02:00:00Z'),
  (402, 202, 102, 1, 'FIXTURE', '402', 500000, 'IN_STOCK', '2026-12-18T02:00:00Z'),
  (403, 203, 103, 1, 'FIXTURE', '403', 459000, 'OUT_OF_STOCK', '2026-12-18T02:00:00Z'),
  (413, 213, 103, 1, 'FIXTURE', '413', 529000, 'IN_STOCK', '2026-12-18T02:00:00Z'),
  (404, 204, 104, 1, 'FIXTURE', '404', 399000, 'IN_STOCK', '2026-12-15T03:00:00Z'),  -- 72 h old
  (405, 205, 105, 1, 'FIXTURE', '405', NULL, 'UNKNOWN', '2026-12-12T03:00:00Z'),      -- price unknown
  (407, 207, 107, 1, 'FIXTURE', '407', 690000, 'IN_STOCK', '2026-12-18T02:00:00Z'),
  (408, 208, 108, 1, 'FIXTURE', '408', 790000, 'IN_STOCK', '2026-12-18T02:00:00Z'),
  (409, 209, 109, 1, 'FIXTURE', '409', 300000, 'IN_STOCK', '2026-12-13T03:00:00Z');   -- stale

INSERT INTO affiliate_link (id, offer_id, campaign_id, url, seq, starts_at, ends_at) OVERRIDING SYSTEM VALUE
SELECT 600 + (o.id - 400), o.id, c.id, 'https://s.shopee.vn/fixture' || o.id, 1, '2026-11-01T00:00:00Z',
       CASE WHEN o.id = 409 THEN '2026-12-17T00:00:00Z'::timestamptz END  -- 609 has ended
  FROM offer o, campaign c WHERE c.code = 'DEFAULT';  -- link id = 600 + offer id - 400, so 401 -> 601, 413 -> 613

INSERT INTO admin_user (email_norm, password_hash, role)
VALUES ('fixture@smartlife.test', '$2a$04$fixturefixturefixturefixturefixturefixturefixturefixt', 'REVIEWER')
ON CONFLICT (email_norm) DO NOTHING;

INSERT INTO author_profile (id, slug, display_name, bio) OVERRIDING SYSTEM VALUE
VALUES (1, 'lan-anh', 'Lan Anh', 'Biên tập góc làm việc, đã dùng thử đèn bàn trong 3 tháng.');

INSERT INTO article (id, slug, type, author_id) OVERRIDING SYSTEM VALUE VALUES
  (301, 'chon-den-ban-hoc', 'GUIDE', 1),
  (302, 'goc-lam-viec-gon', 'GUIDE', 1),
  (303, 'ban-nhap-chua-duyet', 'GUIDE', 1);

INSERT INTO article_revision (id, article_id, seq, workflow_state, title, summary, blocks_json, seo_json, created_by)
OVERRIDING SYSTEM VALUE
SELECT r.id, r.article_id, 1, r.state, r.title, r.summary, r.blocks::jsonb, '{}'::jsonb, u.id
  FROM (VALUES
    (701, 301, 'PUBLISHED', 'Chọn đèn bàn học cho mắt', 'Ánh sáng đều, không nhấp nháy.',
     '[{"type":"paragraph","blockId":"p1","inlines":[{"text":"Đèn tốt cần sáng đều và không nhấp nháy."}]},
       {"type":"product","blockId":"desk-choice-01","productId":101,"variantId":201,"selection":"BEST_ELIGIBLE","note":"Kiểm tra chiều sâu chân đế trước khi đặt trên bàn 50 cm."}]'),
    (702, 302, 'PUBLISHED', 'Góc làm việc gọn', 'Ít đồ, đủ dùng.',
     '[{"type":"product","blockId":"lamp","productId":101,"selection":"BEST_ELIGIBLE","note":"Đèn gọn."}]'),
    (703, 303, 'DRAFT', 'Bản nháp chưa duyệt', 'Chưa duyệt.', '[]')
  ) AS r(id, article_id, state, title, summary, blocks)
  CROSS JOIN admin_user u WHERE u.email_norm = 'fixture@smartlife.test';

INSERT INTO content_category (article_id, category_id, is_primary) VALUES (301, 11, true), (302, 11, true), (303, 11, true);

INSERT INTO placement (revision_id, article_id, block_id, position, product_id, variant_id, campaign_id)
SELECT p.revision_id, p.article_id, p.block_id, 0, 101, p.variant_id, c.id
  FROM (VALUES (701, 301, 'desk-choice-01', 201), (702, 302, 'lamp', NULL::bigint)) AS p(revision_id, article_id, block_id, variant_id),
       campaign c WHERE c.code = 'DEFAULT';

UPDATE article SET state = 'PUBLISHED', published_revision_id = id + 400,  -- 301 -> 701, 302 -> 702
       published_at = '2026-12-10T03:00:00Z', first_published_at = '2026-12-10T03:00:00Z'
 WHERE id IN (301, 302);

ALTER TABLE shop ALTER COLUMN id RESTART WITH 10000;
ALTER TABLE category ALTER COLUMN id RESTART WITH 10000;
ALTER TABLE product ALTER COLUMN id RESTART WITH 10000;
ALTER TABLE variant ALTER COLUMN id RESTART WITH 10000;
ALTER TABLE offer ALTER COLUMN id RESTART WITH 10000;
ALTER TABLE affiliate_link ALTER COLUMN id RESTART WITH 10000;
ALTER TABLE author_profile ALTER COLUMN id RESTART WITH 10000;
ALTER TABLE article ALTER COLUMN id RESTART WITH 10000;
ALTER TABLE article_revision ALTER COLUMN id RESTART WITH 10000;
