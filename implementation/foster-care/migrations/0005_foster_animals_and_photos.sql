-- Information that belongs to Foster Care.

CREATE SCHEMA foster_care;
GRANT USAGE ON SCHEMA foster_care TO foster_care_app;

CREATE TABLE foster_care.litter (
    id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    name       text NOT NULL CHECK (btrim(name) <> '' AND char_length(name) <= 60),
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX litter_name_once ON foster_care.litter (lower(name));

CREATE TABLE foster_care.foster_assignment (
    id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    animal_id  uuid NOT NULL REFERENCES platform.animal (id),
    person_id  uuid NOT NULL REFERENCES platform.person (id),
    started_at timestamptz NOT NULL DEFAULT now(),
    ended_at   timestamptz CHECK (ended_at >= started_at)
);

CREATE UNIQUE INDEX foster_assignment_one_current ON foster_care.foster_assignment (animal_id) WHERE ended_at IS NULL;
CREATE INDEX foster_assignment_latest ON foster_care.foster_assignment (animal_id, started_at DESC);

-- One saved form or message. Later pieces add health metrics and a note.
CREATE TABLE foster_care.care_update (
    id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    animal_id   uuid NOT NULL REFERENCES platform.animal (id),
    recorded_by uuid NOT NULL REFERENCES platform.person (id),
    -- Sent with the form, so saving again after a lost connection adds nothing.
    request_key uuid NOT NULL UNIQUE,
    occurred_at timestamptz NOT NULL,
    recorded_at timestamptz NOT NULL DEFAULT now(),
    version     integer NOT NULL DEFAULT 1,
    -- Not in the future, allowing for clocks that differ a little.
    CHECK (occurred_at <= recorded_at + interval '5 minutes'),
    UNIQUE (id, animal_id)
);

CREATE INDEX care_update_newest ON foster_care.care_update (animal_id, occurred_at DESC, recorded_at DESC);

CREATE TABLE foster_care.update_photo (
    id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    update_id   uuid NOT NULL,
    animal_id   uuid NOT NULL,
    document_id uuid NOT NULL UNIQUE REFERENCES platform.document (id),
    caption     text CHECK (btrim(caption) <> '' AND char_length(caption) <= 200),
    -- A removed photo is hidden and can be restored.
    removed_at  timestamptz,
    removed_by  uuid REFERENCES platform.person (id),
    CHECK ((removed_at IS NULL) = (removed_by IS NULL)),
    FOREIGN KEY (update_id, animal_id) REFERENCES foster_care.care_update (id, animal_id),
    UNIQUE (id, animal_id)
);

CREATE INDEX update_photo_animal ON foster_care.update_photo (animal_id);
CREATE INDEX update_photo_update ON foster_care.update_photo (update_id);

CREATE TABLE foster_care.foster_profile (
    animal_id       uuid PRIMARY KEY REFERENCES platform.animal (id),
    litter_id       uuid REFERENCES foster_care.litter (id),
    personal_line   text CHECK (btrim(personal_line) <> '' AND char_length(personal_line) <= 140),
    pinned_photo_id uuid,
    request_key     uuid NOT NULL UNIQUE,
    -- A pinned photo always belongs to the same animal.
    FOREIGN KEY (pinned_photo_id, animal_id) REFERENCES foster_care.update_photo (id, animal_id)
);

CREATE INDEX foster_profile_litter ON foster_care.foster_profile (litter_id);

GRANT SELECT, INSERT ON ALL TABLES IN SCHEMA foster_care TO foster_care_app;
GRANT UPDATE (removed_at, removed_by) ON foster_care.update_photo TO foster_care_app;
GRANT UPDATE (litter_id, personal_line, pinned_photo_id) ON foster_care.foster_profile TO foster_care_app;
