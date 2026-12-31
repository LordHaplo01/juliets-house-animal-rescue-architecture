-- The platform-wide list of people and the roles they hold (ADR-008).
-- A person may hold several roles or none.

CREATE TABLE platform.person (
    id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    name       text NOT NULL CHECK (btrim(name) <> ''),
    email      text CHECK (btrim(email) <> ''),
    active     boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX person_email_once ON platform.person (lower(email));

CREATE TABLE platform.person_role (
    person_id uuid NOT NULL REFERENCES platform.person (id),
    role      text NOT NULL CHECK (role IN ('foster', 'health_director', 'administrator')),
    given_at  timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (person_id, role)
);

GRANT USAGE ON SCHEMA platform TO foster_care_app;
GRANT SELECT, INSERT ON platform.person TO foster_care_app;
GRANT SELECT, INSERT ON platform.person_role TO foster_care_app;
