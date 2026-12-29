\set ON_ERROR_STOP on
\if :{?expected_database}
\else
    \echo 'Supply expected_database for the explicitly approved target.'
    \quit 3
\endif
\if :{?expected_role}
\else
    \echo 'Supply expected_role for the explicitly approved target.'
    \quit 3
\endif
SELECT current_database() = :'expected_database'
   AND current_user = :'expected_role' AS target_matches \gset
\if :target_matches
\else
    \echo 'Connected database/role did not match the explicitly approved target.'
    DO $guard$ BEGIN RAISE EXCEPTION 'Schema installation target check failed'; END; $guard$;
\endif

BEGIN;

CREATE SCHEMA IF NOT EXISTS task_coordination AUTHORIZATION CURRENT_USER;
REVOKE ALL ON SCHEMA task_coordination FROM PUBLIC;

CREATE TABLE IF NOT EXISTS task_coordination.principals (
    authentik_uid text PRIMARY KEY CHECK (btrim(authentik_uid) <> ''),
    display_name text NOT NULL CHECK (btrim(display_name) <> ''),
    can_view_tasks boolean NOT NULL DEFAULT false,
    can_create_laundry boolean NOT NULL DEFAULT false,
    can_commit boolean NOT NULL DEFAULT false,
    can_withdraw boolean NOT NULL DEFAULT false,
    can_coordinate boolean NOT NULL DEFAULT false,
    laundry_eligible boolean NOT NULL DEFAULT false,
    enabled boolean NOT NULL DEFAULT true,
    configured_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

CREATE TABLE IF NOT EXISTS task_coordination.approved_task_types (
    task_type text PRIMARY KEY,
    enabled boolean NOT NULL DEFAULT true,
    CHECK (task_type = 'laundry')
);

INSERT INTO task_coordination.approved_task_types (task_type, enabled)
VALUES ('laundry', true)
ON CONFLICT (task_type) DO UPDATE SET enabled = EXCLUDED.enabled;

CREATE TABLE IF NOT EXISTS task_coordination.tasks (
    task_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    task_type text NOT NULL REFERENCES task_coordination.approved_task_types(task_type),
    description text NOT NULL CHECK (btrim(description) <> ''),
    minimum_coverage integer NOT NULL CHECK (minimum_coverage > 0),
    capacity integer NOT NULL CHECK (capacity >= minimum_coverage),
    status text NOT NULL DEFAULT 'open'
        CHECK (status IN ('open', 'closed', 'canceled')),
    created_by text NOT NULL REFERENCES task_coordination.principals(authentik_uid),
    created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    ended_by text REFERENCES task_coordination.principals(authentik_uid),
    ended_at timestamptz,
    CHECK (
        (status = 'open' AND ended_by IS NULL AND ended_at IS NULL)
        OR
        (status IN ('closed', 'canceled') AND ended_by IS NOT NULL AND ended_at IS NOT NULL)
    )
);

CREATE TABLE IF NOT EXISTS task_coordination.commitments (
    commitment_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    task_id uuid NOT NULL REFERENCES task_coordination.tasks(task_id) ON DELETE RESTRICT,
    volunteer_uid text NOT NULL REFERENCES task_coordination.principals(authentik_uid),
    status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'withdrawn')),
    committed_by text NOT NULL REFERENCES task_coordination.principals(authentik_uid),
    created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    withdrawn_by text REFERENCES task_coordination.principals(authentik_uid),
    withdrawn_at timestamptz,
    CHECK (
        (status = 'active' AND withdrawn_by IS NULL AND withdrawn_at IS NULL)
        OR
        (status = 'withdrawn' AND withdrawn_by IS NOT NULL AND withdrawn_at IS NOT NULL)
    )
);

CREATE UNIQUE INDEX IF NOT EXISTS commitments_one_active_per_volunteer_and_task
    ON task_coordination.commitments (task_id, volunteer_uid)
    WHERE status = 'active';

CREATE INDEX IF NOT EXISTS commitments_by_task_and_status
    ON task_coordination.commitments (task_id, status);

CREATE OR REPLACE FUNCTION task_coordination._task_summary(p_task_id uuid)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, task_coordination, pg_temp
AS $function$
    SELECT jsonb_build_object(
        'task', jsonb_build_object(
            'id', t.task_id,
            'type', t.task_type,
            'description', t.description,
            'minimumCoverage', t.minimum_coverage,
            'capacity', t.capacity,
            'status', t.status,
            'createdBy', t.created_by,
            'createdByName', creator.display_name,
            'createdAt', t.created_at,
            'updatedAt', t.updated_at,
            'endedBy', t.ended_by,
            'endedByName', ender.display_name,
            'endedAt', t.ended_at
        ),
        'activeCommitments', coverage.active_count,
        'needsCoverage', (t.status = 'open' AND coverage.active_count < t.minimum_coverage),
        'availablePositions', CASE
            WHEN t.status = 'open' THEN GREATEST(t.capacity - coverage.active_count, 0)
            ELSE 0
        END
    )
    FROM task_coordination.tasks AS t
    JOIN task_coordination.principals AS creator
      ON creator.authentik_uid = t.created_by
    LEFT JOIN task_coordination.principals AS ender
      ON ender.authentik_uid = t.ended_by
    CROSS JOIN LATERAL (
        SELECT count(*)::integer AS active_count
        FROM task_coordination.commitments AS c
        WHERE c.task_id = t.task_id AND c.status = 'active'
    ) AS coverage
    WHERE t.task_id = p_task_id
$function$;

CREATE OR REPLACE FUNCTION task_coordination._commitment_view(p_commitment_id uuid)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, task_coordination, pg_temp
AS $function$
    SELECT jsonb_build_object(
        'id', c.commitment_id,
        'taskId', c.task_id,
        'volunteerId', c.volunteer_uid,
        'volunteerName', volunteer.display_name,
        'status', c.status,
        'committedBy', c.committed_by,
        'committedByName', committer.display_name,
        'createdAt', c.created_at,
        'withdrawnBy', c.withdrawn_by,
        'withdrawnByName', withdrawer.display_name,
        'withdrawnAt', c.withdrawn_at
    )
    FROM task_coordination.commitments AS c
    JOIN task_coordination.principals AS volunteer
      ON volunteer.authentik_uid = c.volunteer_uid
    JOIN task_coordination.principals AS committer
      ON committer.authentik_uid = c.committed_by
    LEFT JOIN task_coordination.principals AS withdrawer
      ON withdrawer.authentik_uid = c.withdrawn_by
    WHERE c.commitment_id = p_commitment_id
$function$;

CREATE OR REPLACE FUNCTION task_coordination.handle_request(
    p_authentik_uid text,
    p_request jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, task_coordination, pg_temp
AS $function$
DECLARE
    v_actor task_coordination.principals%ROWTYPE;
    v_task task_coordination.tasks%ROWTYPE;
    v_commitment task_coordination.commitments%ROWTYPE;
    v_operation text;
    v_task_id uuid;
    v_commitment_id uuid;
    v_description text;
    v_minimum integer;
    v_capacity integer;
    v_active_count integer;
    v_items jsonb;
BEGIN
    IF p_authentik_uid IS NULL OR btrim(p_authentik_uid) = '' THEN
        RETURN jsonb_build_object(
            'statusCode', 401,
            'body', jsonb_build_object('error', 'Authenticated Authentik identity is required')
        );
    END IF;

    IF p_request IS NULL OR jsonb_typeof(p_request) <> 'object' THEN
        RETURN jsonb_build_object(
            'statusCode', 400,
            'body', jsonb_build_object('error', 'Request body must be a JSON object')
        );
    END IF;

    SELECT * INTO v_actor
    FROM task_coordination.principals
    WHERE authentik_uid = p_authentik_uid AND enabled;

    IF NOT FOUND THEN
        RETURN jsonb_build_object(
            'statusCode', 403,
            'body', jsonb_build_object('error', 'Authenticated identity is not authorized for Task Coordination')
        );
    END IF;

    v_operation := p_request->>'operation';

    IF v_operation = 'bootstrap' THEN
        IF NOT v_actor.can_view_tasks THEN
            RETURN jsonb_build_object(
                'statusCode', 403,
                'body', jsonb_build_object('error', 'Task viewing is not authorized')
            );
        END IF;
        RETURN jsonb_build_object(
            'statusCode', 200,
            'body', jsonb_build_object(
                'displayName', v_actor.display_name,
                'canView', v_actor.can_view_tasks,
                'canCreateLaundry', v_actor.can_create_laundry,
                'canCommit', v_actor.can_commit AND v_actor.laundry_eligible,
                'canWithdraw', v_actor.can_withdraw,
                'canCoordinate', v_actor.can_coordinate,
                'laundryEligible', v_actor.laundry_eligible
            )
        );
    ELSIF v_operation = 'list_available' THEN
        IF NOT v_actor.can_view_tasks OR NOT v_actor.laundry_eligible THEN
            RETURN jsonb_build_object(
                'statusCode', 403,
                'body', jsonb_build_object('error', 'Laundry Task viewing is not authorized')
            );
        END IF;

        SELECT COALESCE(
            jsonb_agg(task_coordination._task_summary(t.task_id) ORDER BY t.created_at, t.task_id),
            '[]'::jsonb
        )
        INTO v_items
        FROM task_coordination.tasks AS t
        WHERE t.task_type = 'laundry'
          AND t.status = 'open'
          AND EXISTS (
              SELECT 1
              FROM task_coordination.approved_task_types AS approved
              WHERE approved.task_type = t.task_type AND approved.enabled
          )
          AND (
              SELECT count(*)
              FROM task_coordination.commitments AS c
              WHERE c.task_id = t.task_id AND c.status = 'active'
          ) < t.capacity;

        RETURN jsonb_build_object(
            'statusCode', 200,
            'body', jsonb_build_object('tasks', v_items)
        );
    ELSIF v_operation = 'my_commitments' THEN
        IF NOT v_actor.can_view_tasks THEN
            RETURN jsonb_build_object(
                'statusCode', 403,
                'body', jsonb_build_object('error', 'Task viewing is not authorized')
            );
        END IF;

        SELECT COALESCE(
            jsonb_agg(task_coordination._commitment_view(c.commitment_id) ORDER BY c.created_at, c.commitment_id),
            '[]'::jsonb
        )
        INTO v_items
        FROM task_coordination.commitments AS c
        WHERE c.volunteer_uid = p_authentik_uid;

        RETURN jsonb_build_object(
            'statusCode', 200,
            'body', jsonb_build_object('commitments', v_items)
        );
    ELSIF v_operation = 'create_laundry_task' THEN
        IF NOT v_actor.can_create_laundry THEN
            RETURN jsonb_build_object(
                'statusCode', 403,
                'body', jsonb_build_object('error', 'Laundry Task creation is not authorized')
            );
        END IF;
        IF NOT EXISTS (
            SELECT 1
            FROM task_coordination.approved_task_types
            WHERE task_type = 'laundry' AND enabled
        ) THEN
            RETURN jsonb_build_object(
                'statusCode', 409,
                'body', jsonb_build_object('error', 'Laundry Task Type is not enabled')
            );
        END IF;

        v_description := NULLIF(btrim(p_request->>'description'), '');
        IF v_description IS NULL THEN
            RETURN jsonb_build_object(
                'statusCode', 400,
                'body', jsonb_build_object('error', 'Task description is required')
            );
        END IF;
        IF COALESCE(p_request->>'minimumCoverage', '') !~ '^[0-9]+$'
           OR COALESCE(p_request->>'capacity', '') !~ '^[0-9]+$' THEN
            RETURN jsonb_build_object(
                'statusCode', 400,
                'body', jsonb_build_object('error', 'Minimum coverage and capacity must be whole numbers')
            );
        END IF;
        v_minimum := (p_request->>'minimumCoverage')::integer;
        v_capacity := (p_request->>'capacity')::integer;
        IF v_minimum <= 0 OR v_capacity < v_minimum THEN
            RETURN jsonb_build_object(
                'statusCode', 400,
                'body', jsonb_build_object('error', 'Capacity must be at least the positive minimum coverage')
            );
        END IF;

        INSERT INTO task_coordination.tasks (
            task_type, description, minimum_coverage, capacity, created_by
        )
        VALUES ('laundry', v_description, v_minimum, v_capacity, p_authentik_uid)
        RETURNING * INTO v_task;

        RETURN jsonb_build_object(
            'statusCode', 201,
            'body', task_coordination._task_summary(v_task.task_id)
        );
    ELSIF v_operation = 'confirm_commitment' THEN
        IF NOT v_actor.can_view_tasks OR NOT v_actor.can_commit OR NOT v_actor.laundry_eligible THEN
            RETURN jsonb_build_object(
                'statusCode', 403,
                'body', jsonb_build_object('error', 'Laundry Commitment is not authorized')
            );
        END IF;
        IF jsonb_typeof(p_request->'confirmed') IS DISTINCT FROM 'boolean'
           OR p_request->'confirmed' IS DISTINCT FROM 'true'::jsonb THEN
            RETURN jsonb_build_object(
                'statusCode', 400,
                'body', jsonb_build_object('error', 'Explicit Commitment confirmation is required')
            );
        END IF;
        IF COALESCE(p_request->>'taskId', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
            RETURN jsonb_build_object(
                'statusCode', 400,
                'body', jsonb_build_object('error', 'A valid Task identifier is required')
            );
        END IF;
        v_task_id := (p_request->>'taskId')::uuid;

        SELECT * INTO v_task
        FROM task_coordination.tasks
        WHERE task_id = v_task_id
        FOR UPDATE;
        IF NOT FOUND THEN
            RETURN jsonb_build_object(
                'statusCode', 404,
                'body', jsonb_build_object('error', 'Task not found')
            );
        END IF;
        IF v_task.task_type <> 'laundry' OR v_task.status <> 'open' THEN
            RETURN jsonb_build_object(
                'statusCode', 409,
                'body', jsonb_build_object('error', 'Task is not open for new Commitments')
            );
        END IF;
        IF EXISTS (
            SELECT 1
            FROM task_coordination.commitments AS c
            WHERE c.task_id = v_task_id
              AND c.volunteer_uid = p_authentik_uid
              AND c.status = 'active'
        ) THEN
            RETURN jsonb_build_object(
                'statusCode', 409,
                'body', jsonb_build_object('error', 'An active Commitment already exists for this volunteer')
            );
        END IF;
        SELECT count(*)::integer INTO v_active_count
        FROM task_coordination.commitments AS c
        WHERE c.task_id = v_task_id AND c.status = 'active';
        IF v_active_count >= v_task.capacity THEN
            RETURN jsonb_build_object(
                'statusCode', 409,
                'body', jsonb_build_object('error', 'Task capacity has been reached')
            );
        END IF;

        INSERT INTO task_coordination.commitments (
            task_id, volunteer_uid, committed_by
        )
        VALUES (v_task_id, p_authentik_uid, p_authentik_uid)
        RETURNING * INTO v_commitment;

        RETURN jsonb_build_object(
            'statusCode', 201,
            'body', jsonb_build_object(
                'commitment', task_coordination._commitment_view(v_commitment.commitment_id),
                'task', task_coordination._task_summary(v_task_id)
            )
        );
    ELSIF v_operation = 'withdraw_commitment' THEN
        IF NOT v_actor.can_view_tasks OR NOT v_actor.can_withdraw THEN
            RETURN jsonb_build_object(
                'statusCode', 403,
                'body', jsonb_build_object('error', 'Commitment withdrawal is not authorized')
            );
        END IF;
        IF jsonb_typeof(p_request->'confirmed') IS DISTINCT FROM 'boolean'
           OR p_request->'confirmed' IS DISTINCT FROM 'true'::jsonb THEN
            RETURN jsonb_build_object(
                'statusCode', 400,
                'body', jsonb_build_object('error', 'Explicit withdrawal confirmation is required')
            );
        END IF;
        IF COALESCE(p_request->>'commitmentId', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
            RETURN jsonb_build_object(
                'statusCode', 400,
                'body', jsonb_build_object('error', 'A valid Commitment identifier is required')
            );
        END IF;
        v_commitment_id := (p_request->>'commitmentId')::uuid;

        SELECT * INTO v_commitment
        FROM task_coordination.commitments
        WHERE commitment_id = v_commitment_id;
        IF NOT FOUND THEN
            RETURN jsonb_build_object(
                'statusCode', 404,
                'body', jsonb_build_object('error', 'Commitment not found')
            );
        END IF;
        PERFORM 1
        FROM task_coordination.tasks
        WHERE task_id = v_commitment.task_id
        FOR UPDATE;
        SELECT * INTO v_commitment
        FROM task_coordination.commitments
        WHERE commitment_id = v_commitment_id
        FOR UPDATE;
        IF v_commitment.volunteer_uid <> p_authentik_uid THEN
            RETURN jsonb_build_object(
                'statusCode', 403,
                'body', jsonb_build_object('error', 'Volunteers may withdraw only their own Commitments')
            );
        END IF;
        IF v_commitment.status <> 'active' THEN
            RETURN jsonb_build_object(
                'statusCode', 409,
                'body', jsonb_build_object('error', 'Commitment is not active')
            );
        END IF;

        UPDATE task_coordination.commitments
        SET status = 'withdrawn',
            withdrawn_by = p_authentik_uid,
            withdrawn_at = clock_timestamp()
        WHERE commitment_id = v_commitment_id
        RETURNING * INTO v_commitment;

        RETURN jsonb_build_object(
            'statusCode', 200,
            'body', jsonb_build_object(
                'commitment', task_coordination._commitment_view(v_commitment_id),
                'task', task_coordination._task_summary(v_commitment.task_id)
            )
        );
    ELSIF v_operation = 'coordinator_tasks' THEN
        IF NOT v_actor.can_coordinate THEN
            RETURN jsonb_build_object(
                'statusCode', 403,
                'body', jsonb_build_object('error', 'Coordinator access is not authorized')
            );
        END IF;

        SELECT COALESCE(
            jsonb_agg(
                task_coordination._task_summary(t.task_id)
                || jsonb_build_object(
                    'commitments',
                    COALESCE((
                        SELECT jsonb_agg(
                            task_coordination._commitment_view(c.commitment_id)
                            ORDER BY c.created_at, c.commitment_id
                        )
                        FROM task_coordination.commitments AS c
                        WHERE c.task_id = t.task_id
                    ), '[]'::jsonb)
                )
                ORDER BY t.created_at, t.task_id
            ),
            '[]'::jsonb
        )
        INTO v_items
        FROM task_coordination.tasks AS t;

        RETURN jsonb_build_object(
            'statusCode', 200,
            'body', jsonb_build_object('tasks', v_items)
        );
    ELSIF v_operation IN ('close_task', 'cancel_task') THEN
        IF NOT v_actor.can_coordinate THEN
            RETURN jsonb_build_object(
                'statusCode', 403,
                'body', jsonb_build_object('error', 'Coordinator authority is required')
            );
        END IF;
        IF COALESCE(p_request->>'taskId', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
            RETURN jsonb_build_object(
                'statusCode', 400,
                'body', jsonb_build_object('error', 'A valid Task identifier is required')
            );
        END IF;
        v_task_id := (p_request->>'taskId')::uuid;
        SELECT * INTO v_task
        FROM task_coordination.tasks
        WHERE task_id = v_task_id
        FOR UPDATE;
        IF NOT FOUND THEN
            RETURN jsonb_build_object(
                'statusCode', 404,
                'body', jsonb_build_object('error', 'Task not found')
            );
        END IF;
        IF v_task.status <> 'open' THEN
            RETURN jsonb_build_object(
                'statusCode', 409,
                'body', jsonb_build_object('error', 'Task is already closed or canceled')
            );
        END IF;
        UPDATE task_coordination.tasks
        SET status = CASE v_operation
                WHEN 'close_task' THEN 'closed'
                ELSE 'canceled'
            END,
            ended_by = p_authentik_uid,
            ended_at = clock_timestamp(),
            updated_at = clock_timestamp()
        WHERE task_id = v_task_id
        RETURNING * INTO v_task;

        RETURN jsonb_build_object(
            'statusCode', 200,
            'body', jsonb_build_object(
                'task', task_coordination._task_summary(v_task_id),
                'notificationRequired', v_operation = 'cancel_task'
            )
        );
    ELSE
        RETURN jsonb_build_object(
            'statusCode', 400,
            'body', jsonb_build_object('error', 'Unsupported Task Coordination operation')
        );
    END IF;
EXCEPTION
    WHEN invalid_text_representation OR numeric_value_out_of_range THEN
        RETURN jsonb_build_object(
            'statusCode', 400,
            'body', jsonb_build_object('error', 'One or more request values are invalid')
        );
    WHEN unique_violation THEN
        RETURN jsonb_build_object(
            'statusCode', 409,
            'body', jsonb_build_object('error', 'An active Commitment already exists for this volunteer')
        );
END;
$function$;

REVOKE ALL ON ALL TABLES IN SCHEMA task_coordination FROM PUBLIC;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA task_coordination FROM PUBLIC;
-- Existing credential role owns the objects; no database roles are created or altered.

COMMIT;
