-- One record for each animal, with an identifier from this platform (ADR-007).

CREATE TABLE platform.animal (
    id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    -- A name or a temporary label. Everything else is optional.
    name                 text NOT NULL CHECK (btrim(name) <> '' AND char_length(name) <= 60),
    species              text CHECK (species IN ('cat', 'dog', 'rabbit', 'guinea_pig', 'bird', 'other')),
    sex                  text CHECK (sex IN ('female', 'male')),
    markings             text CHECK (btrim(markings) <> '' AND char_length(markings) <= 100),
    birth_date           date,
    birth_date_estimated boolean NOT NULL DEFAULT false,
    birth_date_set_at    timestamptz,
    -- Goes up with every edit, so a save based on an older copy is refused.
    version              integer NOT NULL DEFAULT 1,
    created_at           timestamptz NOT NULL DEFAULT now(),
    CHECK ((birth_date IS NULL) = (birth_date_set_at IS NULL)),
    CHECK (birth_date IS NOT NULL OR NOT birth_date_estimated)
);

GRANT SELECT, INSERT ON platform.animal TO foster_care_app;
GRANT UPDATE (name, species, sex, markings, birth_date, birth_date_estimated, birth_date_set_at, version)
    ON platform.animal TO foster_care_app;

-- Files kept by the Document Service (ADR-005). The files are on storage, named by
-- these identifiers. The name a file had on someone's phone is never kept.
CREATE TABLE platform.document (
    id               uuid PRIMARY KEY,
    original_type    text NOT NULL,
    byte_size        bigint NOT NULL CHECK (byte_size > 0),
    checksum         text NOT NULL CHECK (checksum ~ '^[0-9a-f]{64}$'),
    -- unsupported: kept, but there is no way to show it yet, such as HEIC.
    processing_state text NOT NULL CHECK (processing_state IN ('waiting', 'ready', 'failed', 'unsupported')),
    uploaded_by      uuid NOT NULL REFERENCES platform.person (id),
    uploaded_at      timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX document_waiting ON platform.document (uploaded_at) WHERE processing_state = 'waiting';

-- The copies people see. They are newly made, without embedded information.
CREATE TABLE platform.document_version (
    document_id uuid NOT NULL REFERENCES platform.document (id),
    size        text NOT NULL CHECK (size IN ('small', 'medium', 'large')),
    width       integer NOT NULL CHECK (width > 0),
    height      integer NOT NULL CHECK (height > 0),
    checksum    text NOT NULL CHECK (checksum ~ '^[0-9a-f]{64}$'),
    PRIMARY KEY (document_id, size)
);

GRANT SELECT, INSERT ON platform.document TO foster_care_app;
GRANT UPDATE (processing_state) ON platform.document TO foster_care_app;
GRANT SELECT, INSERT ON platform.document_version TO foster_care_app;
