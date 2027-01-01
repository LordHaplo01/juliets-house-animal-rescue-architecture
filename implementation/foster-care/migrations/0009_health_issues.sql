-- Health issues, such as an injury, and the updates that are about them. Everything
-- here is new, so animals, photos, and updates stay exactly as they are.

CREATE TABLE foster_care.health_issue (
    id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    animal_id   uuid NOT NULL REFERENCES platform.animal (id),
    recorded_by uuid NOT NULL REFERENCES platform.person (id),
    -- Sent with the form, so saving again after a lost connection adds nothing.
    request_key uuid NOT NULL UNIQUE,
    recorded_at timestamptz NOT NULL DEFAULT now(),
    title       text NOT NULL CHECK (btrim(title) <> '' AND char_length(title) <= 60),
    status      text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'watching', 'resolved')),
    -- Blank means "not recorded" in every column below.
    started_on  date,
    body_area   text CHECK (btrim(body_area) <> '' AND char_length(body_area) <= 60),
    description text CHECK (btrim(description) <> '' AND char_length(description) <= 2000),
    seen_by_vet boolean,
    vet_seen_on date CHECK (vet_seen_on IS NULL OR seen_by_vet IS TRUE),
    contagious  text CHECK (contagious IN ('yes', 'no', 'not_sure')),
    version     integer NOT NULL DEFAULT 1,
    -- A removed issue is hidden and can be restored.
    removed_at  timestamptz,
    removed_by  uuid REFERENCES platform.person (id),
    CHECK ((removed_at IS NULL) = (removed_by IS NULL)),
    UNIQUE (id, animal_id)
);

CREATE INDEX health_issue_animal ON foster_care.health_issue (animal_id);

-- An update can be about several issues, always of the same animal.
CREATE TABLE foster_care.issue_update (
    issue_id  uuid NOT NULL,
    update_id uuid NOT NULL,
    animal_id uuid NOT NULL,
    PRIMARY KEY (issue_id, update_id),
    FOREIGN KEY (issue_id, animal_id) REFERENCES foster_care.health_issue (id, animal_id),
    FOREIGN KEY (update_id, animal_id) REFERENCES foster_care.care_update (id, animal_id)
);

CREATE INDEX issue_update_update ON foster_care.issue_update (update_id);

-- Taking a link away removes only the link. The change history keeps it.
GRANT SELECT, INSERT ON foster_care.health_issue TO foster_care_app;
GRANT UPDATE (title, status, started_on, body_area, description, seen_by_vet, vet_seen_on, contagious, version, removed_at, removed_by)
    ON foster_care.health_issue TO foster_care_app;
GRANT SELECT, INSERT, DELETE ON foster_care.issue_update TO foster_care_app;
