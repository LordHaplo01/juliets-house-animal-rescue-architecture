-- Lists every table with its number of rows and a fingerprint of everything in it.
-- Two databases with the same list have the same contents.
SET TimeZone = 'UTC';
SET DateStyle = 'ISO';
SELECT format(
    'SELECT %L, count(*), md5(coalesce(string_agg(md5(t::text), '''' ORDER BY md5(t::text) COLLATE "C"), '''')) FROM %I.%I t',
    n.nspname || '.' || c.relname, n.nspname, c.relname)
FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE c.relkind = 'r' AND n.nspname IN ('platform', 'foster_care')
ORDER BY n.nspname COLLATE "C", c.relname COLLATE "C"
\gexec
