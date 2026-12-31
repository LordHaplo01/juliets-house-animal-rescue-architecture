-- Every photo file the database lists, in the form that sha256sum reads.
SELECT checksum || '  originals/' || id FROM platform.document
UNION ALL
SELECT checksum || '  display/' || document_id || '-' || size || '.webp' FROM platform.document_version
ORDER BY 1;
