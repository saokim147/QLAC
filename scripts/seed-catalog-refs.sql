-- Seed reference tables required by CatalogDbContext foreign keys
-- Idempotent: safe to run multiple times after QLAC.Server applies EF Core migrations
-- Also embedded in QLAC.Server and executed by CatalogSeeder on startup; keep the ids in
-- sync with frontend/src/lib/reference-data.ts, which resolves them statically

INSERT INTO packaging_unit (id, name) OVERRIDING SYSTEM VALUE VALUES
    (1, 'Quyển'),
    (2, 'Tập'),
    (3, 'Tờ'),
    (4, 'Thùng'),
    (5, 'Thẻ')
ON CONFLICT (id) DO NOTHING;

SELECT setval(pg_get_serial_sequence('packaging_unit', 'id'),
              GREATEST((SELECT COALESCE(MAX(id), 1) FROM packaging_unit), 5));

-- Seed multiple serial schemas because each ACTIVE SERIALIZED template requires an exclusive serial_schema_id
INSERT INTO serial_schema (id, kind, prefix, suffix, sequence_length, barcode_type, has_voluntary_serial, voluntary_prefix)
OVERRIDING SYSTEM VALUE VALUES
    (1, 'PLAIN',    '25',      NULL,      7, NULL,    FALSE, NULL),       -- e.g. 250000001..250020000
    (2, 'PREFIXED', 'OTO-',    '/25',     6, NULL,    TRUE,  'H3A/25'),   -- e.g. OTO-000001/25
    (3, 'PLAIN',    NULL,      NULL,      6, NULL,    FALSE, NULL),       -- e.g. 000001..000800
    (4, 'PREFIXED', NULL,      '/IE 15',  6, NULL,    FALSE, NULL),       -- e.g. 000001/IE 15
    (5, 'EAN13',    '8934081', NULL,      6, 'EAN13', TRUE,  'H2A/25'),   -- e.g. 8934081000001
    (6, 'PREFIXED', 'AC-',     NULL,      5, NULL,    FALSE, NULL),       -- spare schema for new templates
    (7, 'PREFIXED', 'BM-',     NULL,      5, NULL,    FALSE, NULL)        -- spare schema for new templates
ON CONFLICT (id) DO NOTHING;

SELECT setval(pg_get_serial_sequence('serial_schema', 'id'),
              GREATEST((SELECT COALESCE(MAX(id), 1) FROM serial_schema), 7));

INSERT INTO printer (id, name, tax_code, address, business_line) OVERRIDING SYSTEM VALUE VALUES
    (1, 'Công ty CP In Tài Chính', '0301234567', 'TP. Hồ Chí Minh', 'In ấn chỉ bảo hiểm & hóa đơn'),
    (2, 'Xí nghiệp In Tổng hợp Bảo Minh Đối tác', '0307654321', 'TP. Hồ Chí Minh', 'In ấn phẩm văn phòng'),
    (3, 'Công ty TNHH In Ấn Miền Tây', '1600987654', 'An Giang', 'In biểu mẫu chi nhánh')
ON CONFLICT (id) DO NOTHING;

SELECT setval(pg_get_serial_sequence('printer', 'id'),
              GREATEST((SELECT COALESCE(MAX(id), 1) FROM printer), 3));
