INSERT INTO packaging_unit (id, name) OVERRIDING SYSTEM VALUE VALUES
    (1, 'Quyển'),
    (2, 'Tập'),
    (3, 'Tờ'),
    (4, 'Thùng'),
    (5, 'Thẻ')
ON CONFLICT (id) DO NOTHING;

SELECT setval(pg_get_serial_sequence('packaging_unit', 'id'),
              GREATEST((SELECT COALESCE(MAX(id), 1) FROM packaging_unit), 5));

INSERT INTO serial_schema (id, kind, prefix, suffix, sequence_length, barcode_type, has_voluntary_serial, voluntary_prefix)
OVERRIDING SYSTEM VALUE VALUES
    (1, 'PLAIN',    '25',      NULL,      7, NULL,    FALSE, NULL),
    (2, 'PREFIXED', 'OTO-',    '/25',     6, NULL,    TRUE,  'H3A/25'),
    (3, 'PLAIN',    NULL,      NULL,      6, NULL,    FALSE, NULL),
    (4, 'PREFIXED', NULL,      '/IE 15',  6, NULL,    FALSE, NULL),
    (5, 'EAN13',    '8934081', NULL,      6, 'EAN13', TRUE,  'H2A/25'),
    (6, 'PREFIXED', 'AC-',     NULL,      5, NULL,    FALSE, NULL),
    (7, 'PREFIXED', 'BM-',     NULL,      5, NULL,    FALSE, NULL)
ON CONFLICT (id) DO NOTHING;

SELECT setval(pg_get_serial_sequence('serial_schema', 'id'),
              GREATEST((SELECT COALESCE(MAX(id), 1) FROM serial_schema), 7));

INSERT INTO printer (id, name, tax_code, address, business_line, status) OVERRIDING SYSTEM VALUE VALUES
    (1, 'Công ty CP In Tài Chính', '0301234567', 'TP. Hồ Chí Minh', 'In ấn chỉ bảo hiểm & hóa đơn', 'ACTIVE'),
    (2, 'Xí nghiệp In Tổng hợp Bảo Minh Đối tác', '0307654321', 'TP. Hồ Chí Minh', 'In ấn phẩm văn phòng', 'ACTIVE'),
    (3, 'Công ty TNHH In Ấn Miền Tây', '1600987654', 'An Giang', 'In biểu mẫu chi nhánh', 'ACTIVE')
ON CONFLICT (id) DO NOTHING;

SELECT setval(pg_get_serial_sequence('printer', 'id'),
              GREATEST((SELECT COALESCE(MAX(id), 1) FROM printer), 3));
