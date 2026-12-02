-- Convert literal escaped \n sequences (from SQLite seed strings) into real newline characters
UPDATE posts
SET content = REPLACE(REPLACE(content, '\r\n', char(10)), '\n', char(10))
WHERE instr(content, '\n') > 0 OR instr(content, '\r\n') > 0;

UPDATE products
SET description = REPLACE(REPLACE(description, '\r\n', char(10)), '\n', char(10))
WHERE instr(description, '\n') > 0 OR instr(description, '\r\n') > 0;

UPDATE settings
SET v = REPLACE(REPLACE(v, '\r\n', char(10)), '\n', char(10))
WHERE instr(v, '\n') > 0 OR instr(v, '\r\n') > 0;
