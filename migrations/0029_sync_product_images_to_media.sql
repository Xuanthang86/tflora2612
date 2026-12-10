-- Migration 0029: Backfill existing product, product_images, and active Google Sheets product images into the media library
INSERT INTO media(url, filename, mime, size, alt, caption, storage, external_id, uploaded_by, category_id, tags, keywords, usage_type, is_owner_photo, sha256)
SELECT
  TRIM(p.image) AS url,
  CASE
    WHEN TRIM(p.image) LIKE '/api/media/gdrive?id=%' THEN 'gdrive-' || substr(replace(TRIM(p.image), '/api/media/gdrive?id=', ''), 1, 16) || '.jpg'
    WHEN TRIM(p.image) LIKE 'data:image/%' THEN 'product-' || MIN(p.id) || '.jpg'
    ELSE COALESCE(NULLIF(substr(TRIM(p.image), length(rtrim(TRIM(p.image), replace(TRIM(p.image), '/', ''))) + 1), ''), 'product-' || MIN(p.id) || '.jpg')
  END AS filename,
  CASE
    WHEN lower(TRIM(p.image)) LIKE '%.png%' OR lower(TRIM(p.image)) LIKE 'data:image/png%' THEN 'image/png'
    WHEN lower(TRIM(p.image)) LIKE '%.webp%' OR lower(TRIM(p.image)) LIKE 'data:image/webp%' THEN 'image/webp'
    WHEN lower(TRIM(p.image)) LIKE '%.svg%' OR lower(TRIM(p.image)) LIKE 'data:image/svg%' THEN 'image/svg+xml'
    ELSE 'image/jpeg'
  END AS mime,
  0 AS size,
  MAX(p.name) AS alt,
  '' AS caption,
  CASE
    WHEN lower(TRIM(p.image)) LIKE 'https://ik.imagekit.io/%' THEN 'imagekit'
    WHEN TRIM(p.image) LIKE '/api/media/gdrive%' THEN 'gdrive'
    WHEN TRIM(p.image) LIKE '/assets/%' THEN 'asset'
    WHEN TRIM(p.image) LIKE 'data:image/%' THEN 'inline'
    ELSE 'external'
  END AS storage,
  CASE
    WHEN TRIM(p.image) LIKE '/api/media/gdrive?id=%' THEN substr(TRIM(p.image), instr(TRIM(p.image), 'id=') + 3)
    ELSE ''
  END AS external_id,
  'product-sync' AS uploaded_by,
  MIN(p.category_id) AS category_id,
  '' AS tags,
  '' AS keywords,
  'product' AS usage_type,
  1 AS is_owner_photo,
  '' AS sha256
FROM products p
WHERE COALESCE(TRIM(p.deleted_at), '') = ''
  AND COALESCE(TRIM(p.image), '') != ''
  AND NOT EXISTS (
    SELECT 1 FROM media m WHERE m.url = TRIM(p.image)
  )
GROUP BY TRIM(p.image);

INSERT INTO media(url, filename, mime, size, alt, caption, storage, external_id, uploaded_by, category_id, tags, keywords, usage_type, is_owner_photo, sha256)
SELECT
  TRIM(pi.url) AS url,
  CASE
    WHEN TRIM(pi.url) LIKE '/api/media/gdrive?id=%' THEN 'gdrive-' || substr(replace(TRIM(pi.url), '/api/media/gdrive?id=', ''), 1, 16) || '.jpg'
    WHEN TRIM(pi.url) LIKE 'data:image/%' THEN 'product-gal-' || MIN(pi.id) || '.jpg'
    ELSE COALESCE(NULLIF(substr(TRIM(pi.url), length(rtrim(TRIM(pi.url), replace(TRIM(pi.url), '/', ''))) + 1), ''), 'product-gal-' || MIN(pi.id) || '.jpg')
  END AS filename,
  CASE
    WHEN lower(TRIM(pi.url)) LIKE '%.png%' OR lower(TRIM(pi.url)) LIKE 'data:image/png%' THEN 'image/png'
    WHEN lower(TRIM(pi.url)) LIKE '%.webp%' OR lower(TRIM(pi.url)) LIKE 'data:image/webp%' THEN 'image/webp'
    WHEN lower(TRIM(pi.url)) LIKE '%.svg%' OR lower(TRIM(pi.url)) LIKE 'data:image/svg%' THEN 'image/svg+xml'
    ELSE 'image/jpeg'
  END AS mime,
  0 AS size,
  MAX(COALESCE(NULLIF(TRIM(pi.alt), ''), p.name)) AS alt,
  MAX(COALESCE(TRIM(pi.caption), '')) AS caption,
  CASE
    WHEN lower(TRIM(pi.url)) LIKE 'https://ik.imagekit.io/%' THEN 'imagekit'
    WHEN TRIM(pi.url) LIKE '/api/media/gdrive%' THEN 'gdrive'
    WHEN TRIM(pi.url) LIKE '/assets/%' THEN 'asset'
    WHEN TRIM(pi.url) LIKE 'data:image/%' THEN 'inline'
    ELSE 'external'
  END AS storage,
  CASE
    WHEN TRIM(pi.url) LIKE '/api/media/gdrive?id=%' THEN substr(TRIM(pi.url), instr(TRIM(pi.url), 'id=') + 3)
    ELSE ''
  END AS external_id,
  'product-sync' AS uploaded_by,
  MIN(p.category_id) AS category_id,
  '' AS tags,
  '' AS keywords,
  'product' AS usage_type,
  1 AS is_owner_photo,
  '' AS sha256
FROM product_images pi
JOIN products p ON p.id = pi.product_id
WHERE COALESCE(TRIM(p.deleted_at), '') = ''
  AND COALESCE(TRIM(pi.url), '') != ''
  AND NOT EXISTS (
    SELECT 1 FROM media m WHERE m.url = TRIM(pi.url)
  )
GROUP BY TRIM(pi.url);
