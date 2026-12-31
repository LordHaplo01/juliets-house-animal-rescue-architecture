-- Who changed what, when, and the earlier value.

CREATE TABLE platform.change_event (
    id              bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    occurred_at     timestamptz NOT NULL DEFAULT now(),
    -- person: someone signed in. operator: a command. system: the application itself.
    actor_kind      text NOT NULL CHECK (actor_kind IN ('person', 'operator', 'system')),
    actor_person_id uuid REFERENCES platform.person (id),
    entity          text NOT NULL,
    entity_id       text NOT NULL,
    action          text NOT NULL,
    before          jsonb,
    after           jsonb,
    CHECK ((actor_kind = 'person') = (actor_person_id IS NOT NULL))
);

CREATE INDEX change_event_entity ON platform.change_event (entity, entity_id, id);

-- The application can add history but cannot edit or delete it. The time and
-- order come from the database and cannot be supplied by the application.
GRANT SELECT ON platform.change_event TO foster_care_app;
GRANT INSERT (actor_kind, actor_person_id, entity, entity_id, action, before, after)
    ON platform.change_event TO foster_care_app;
