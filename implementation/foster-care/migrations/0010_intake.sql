-- Intake reports and the animals that came from them (ADR-012). Everything here is new,
-- so animals, updates, and assignments stay exactly as they are.

CREATE TABLE foster_care.intake_report (
    id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    -- The signed-in person, from their account. Nobody else's details have a place here.
    recorded_by uuid NOT NULL REFERENCES platform.person (id),
    -- Sent with the form, so saving again after a lost connection adds nothing.
    request_key uuid NOT NULL UNIQUE,
    recorded_at timestamptz NOT NULL DEFAULT now(),
    -- Blank means "not recorded" in every column below.
    found_where text CHECK (btrim(found_where) <> '' AND char_length(found_where) <= 200),
    -- In the person's own words, such as "this morning"
    found_when  text CHECK (btrim(found_when) <> '' AND char_length(found_when) <= 200),
    found_on    date,
    notes       text CHECK (btrim(notes) <> '' AND char_length(notes) <= 2000),
    description text CHECK (btrim(description) <> '' AND char_length(description) <= 4000)
);

CREATE INDEX intake_report_newest ON foster_care.intake_report (recorded_at DESC);

-- An animal comes from at most one report. Its details are only on the animal itself.
CREATE TABLE foster_care.intake_animal (
    animal_id uuid PRIMARY KEY REFERENCES platform.animal (id),
    intake_id uuid NOT NULL REFERENCES foster_care.intake_report (id),
    position  integer NOT NULL CHECK (position > 0),
    UNIQUE (intake_id, position)
);

-- A saved report can't be changed.
GRANT SELECT, INSERT ON foster_care.intake_report TO foster_care_app;
GRANT SELECT, INSERT ON foster_care.intake_animal TO foster_care_app;
-- Moving an animal to another foster ends the current assignment. Nothing else in it can change.
GRANT UPDATE (ended_at) ON foster_care.foster_assignment TO foster_care_app;
