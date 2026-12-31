-- The issuer and subject together identify an account. Email is never used.

CREATE TABLE platform.sign_in_identity (
    issuer    text NOT NULL,
    subject   text NOT NULL,
    person_id uuid NOT NULL REFERENCES platform.person (id),
    linked_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (issuer, subject)
);

CREATE INDEX sign_in_identity_person ON platform.sign_in_identity (person_id);

-- Accounts that signed in but are not linked to a person yet. The short code is
-- shown to the person, so an operator can link the account without seeing it.
CREATE TABLE platform.unlinked_sign_in (
    issuer         text NOT NULL,
    subject        text NOT NULL,
    reference_code text NOT NULL UNIQUE,
    expires_at     timestamptz NOT NULL,
    PRIMARY KEY (issuer, subject)
);

-- Only a hash of the browser's session value is stored. Ending a session
-- deletes its row.
CREATE TABLE platform.session (
    id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    token_hash   bytea NOT NULL UNIQUE CHECK (octet_length(token_hash) = 32),
    person_id    uuid NOT NULL REFERENCES platform.person (id),
    created_at   timestamptz NOT NULL,
    last_used_at timestamptz NOT NULL
);

CREATE INDEX session_person ON platform.session (person_id);

GRANT SELECT, INSERT ON platform.sign_in_identity TO foster_care_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON platform.unlinked_sign_in TO foster_care_app;
GRANT SELECT, INSERT, DELETE ON platform.session TO foster_care_app;
GRANT UPDATE (last_used_at) ON platform.session TO foster_care_app;
