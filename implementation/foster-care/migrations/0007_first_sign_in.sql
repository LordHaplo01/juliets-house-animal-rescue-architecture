-- When a record is moved from one computer to a server, its foster has no account
-- there yet. The first sign-in is linked to this person, once. There is never more
-- than one row, and only the move adds it.

CREATE TABLE platform.first_sign_in (
    only_one   boolean PRIMARY KEY DEFAULT true CHECK (only_one),
    person_id  uuid NOT NULL REFERENCES platform.person (id),
    created_at timestamptz NOT NULL DEFAULT now(),
    used_at    timestamptz
);

GRANT SELECT ON platform.first_sign_in TO foster_care_app;
GRANT UPDATE (used_at) ON platform.first_sign_in TO foster_care_app;
