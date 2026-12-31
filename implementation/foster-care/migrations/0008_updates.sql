-- Health metrics and notes. Everything here is new and starts out blank, so animals,
-- photos, and earlier updates stay exactly as they are.

ALTER TABLE foster_care.care_update
    ADD COLUMN note text CHECK (btrim(note) <> '' AND char_length(note) <= 2000),
    -- A removed update is hidden and can be restored.
    ADD COLUMN removed_at timestamptz,
    ADD COLUMN removed_by uuid REFERENCES platform.person (id) CHECK ((removed_at IS NULL) = (removed_by IS NULL)),
    -- An update moved to the right animal is saved again there. This copy stays, hidden.
    -- It is checked at the end, so a whole record can be imported in any order.
    ADD COLUMN moved_to uuid UNIQUE REFERENCES foster_care.care_update (id) DEFERRABLE INITIALLY DEFERRED,
    ADD COLUMN moved_at timestamptz CHECK ((moved_to IS NULL) = (moved_at IS NULL)),
    ADD COLUMN moved_by uuid REFERENCES platform.person (id) CHECK ((moved_to IS NULL) = (moved_by IS NULL));

-- One row for each value or choice. A metric that was not answered has no row.
CREATE TABLE foster_care.metric_entry (
    id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    update_id       uuid NOT NULL,
    animal_id       uuid NOT NULL,
    metric          text NOT NULL CHECK (metric <> ''),
    -- Weights in grams and temperatures in Celsius
    value           numeric,
    choice          text CHECK (choice <> ''),
    words           text CHECK (btrim(words) <> '' AND char_length(words) <= 500),
    -- The number and unit that were typed, such as "2 lb 3.5 oz"
    as_entered      text,
    label_at_entry  text NOT NULL,
    urgent_at_entry boolean NOT NULL DEFAULT false,
    CHECK (num_nonnulls(value, choice, words) = 1),
    CHECK ((value IS NULL) = (as_entered IS NULL)),
    CHECK (metric <> 'weight' OR value > 0),
    FOREIGN KEY (update_id, animal_id) REFERENCES foster_care.care_update (id, animal_id),
    UNIQUE NULLS NOT DISTINCT (update_id, metric, choice)
);

CREATE INDEX metric_entry_animal ON foster_care.metric_entry (animal_id, metric);

-- Photos can belong to an update that is already saved, so each needs its own key.
ALTER TABLE foster_care.update_photo ADD COLUMN request_key uuid UNIQUE;

-- A correction replaces the entries. The earlier ones are kept in the change history.
GRANT SELECT, INSERT, DELETE ON foster_care.metric_entry TO foster_care_app;
GRANT UPDATE (occurred_at, note, version, removed_at, removed_by, moved_to, moved_at, moved_by)
    ON foster_care.care_update TO foster_care_app;
GRANT UPDATE (update_id, animal_id) ON foster_care.update_photo TO foster_care_app;
