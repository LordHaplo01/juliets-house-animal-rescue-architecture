\set ON_ERROR_STOP on
\if :{?expected_database}
\else
    \echo 'Supply expected_database for the explicitly approved test target.'
    \quit 3
\endif
\if :{?expected_role}
\else
    \echo 'Supply expected_role for the explicitly approved test target.'
    \quit 3
\endif
SELECT current_database() = :'expected_database'
   AND current_user = :'expected_role' AS target_matches \gset
\if :target_matches
\else
    \echo 'Connected database/role did not match the explicitly approved test target.'
    DO $guard$ BEGIN RAISE EXCEPTION 'Smoke-test target check failed'; END; $guard$;
\endif

BEGIN;

DO $test$
DECLARE
    v_coordinator text := 'task-coord-smoke-coordinator-' || gen_random_uuid()::text;
    v_volunteer text := 'task-coord-smoke-volunteer-' || gen_random_uuid()::text;
    v_second_volunteer text := 'task-coord-smoke-volunteer-' || gen_random_uuid()::text;
    v_third_volunteer text := 'task-coord-smoke-volunteer-' || gen_random_uuid()::text;
    v_ineligible text := 'task-coord-smoke-ineligible-' || gen_random_uuid()::text;
    v_task_id uuid;
    v_commitment_id uuid;
    v_result jsonb;
    v_active_count integer;
    v_history_count integer;
BEGIN
    INSERT INTO task_coordination.principals (
        authentik_uid, display_name, can_view_tasks, can_create_laundry,
        can_commit, can_withdraw, can_coordinate, laundry_eligible
    )
    VALUES
        (v_coordinator, 'Smoke Test Coordinator', true, true, false, false, true, false),
        (v_volunteer, 'Smoke Test Volunteer', true, true, true, true, false, true),
        (v_second_volunteer, 'Smoke Test Second Volunteer', true, true, true, true, false, true),
        (v_third_volunteer, 'Smoke Test Third Volunteer', true, true, true, true, false, true),
        (v_ineligible, 'Smoke Test Ineligible Volunteer', true, false, true, true, false, false);

    v_result := task_coordination.handle_request(v_volunteer, jsonb_build_object('operation', 'bootstrap'));
    IF (v_result->>'statusCode')::integer <> 200
       OR (v_result->'body'->>'canView')::boolean IS DISTINCT FROM true THEN
        RAISE EXCEPTION 'Bootstrap must expose canView for the deployed My Commitments interface: %', v_result;
    END IF;

    v_result := task_coordination.handle_request(v_ineligible, jsonb_build_object(
        'operation', 'create_laundry_task',
        'description', 'Unauthorized smoke-test Task',
        'minimumCoverage', 1,
        'capacity', 1
    ));
    IF (v_result->>'statusCode')::integer <> 403 THEN
        RAISE EXCEPTION 'Unauthorized Task creation was not rejected: %', v_result;
    END IF;

    v_result := task_coordination.handle_request(v_coordinator, jsonb_build_object(
        'operation', 'create_laundry_task',
        'description', 'Transactional smoke-test laundry',
        'minimumCoverage', 2,
        'capacity', 2
    ));
    IF (v_result->>'statusCode')::integer <> 201 THEN
        RAISE EXCEPTION 'Authorized Task creation failed: %', v_result;
    END IF;
    v_task_id := (v_result->'body'->'task'->>'id')::uuid;

    v_result := task_coordination.handle_request(v_volunteer, jsonb_build_object(
        'operation', 'list_available'
    ));
    IF (v_result->>'statusCode')::integer <> 200
       OR NOT (v_result->'body'->'tasks' @> jsonb_build_array(
            jsonb_build_object('task', jsonb_build_object('id', v_task_id))
       )) THEN
        RAISE EXCEPTION 'Eligible volunteer could not discover the open Task: %', v_result;
    END IF;

    v_result := task_coordination.handle_request(v_ineligible, jsonb_build_object(
        'operation', 'confirm_commitment', 'taskId', v_task_id, 'confirmed', true
    ));
    IF (v_result->>'statusCode')::integer <> 403 THEN
        RAISE EXCEPTION 'Ineligible volunteer was not rejected: %', v_result;
    END IF;

    v_result := task_coordination.handle_request(v_volunteer, jsonb_build_object(
        'operation', 'confirm_commitment', 'taskId', v_task_id
    ));
    IF (v_result->>'statusCode')::integer <> 400 THEN
        RAISE EXCEPTION 'Commitment without explicit confirmation was not rejected: %', v_result;
    END IF;

    v_result := task_coordination.handle_request(v_volunteer, jsonb_build_object(
        'operation', 'confirm_commitment', 'taskId', v_task_id, 'confirmed', false
    ));
    IF (v_result->>'statusCode')::integer <> 400 THEN
        RAISE EXCEPTION 'False Commitment confirmation was not rejected: %', v_result;
    END IF;

    v_result := task_coordination.handle_request(v_volunteer, jsonb_build_object(
        'operation', 'confirm_commitment', 'taskId', v_task_id, 'confirmed', true
    ));
    IF (v_result->>'statusCode')::integer <> 201 THEN
        RAISE EXCEPTION 'Eligible volunteer could not commit: %', v_result;
    END IF;
    v_commitment_id := (v_result->'body'->'commitment'->>'id')::uuid;
    IF (v_result->'body'->'task'->>'activeCommitments')::integer <> 1 THEN
        RAISE EXCEPTION 'Commitment response did not report updated coverage: %', v_result;
    END IF;

    v_result := task_coordination.handle_request(v_volunteer, jsonb_build_object(
        'operation', 'confirm_commitment', 'taskId', v_task_id, 'confirmed', true
    ));
    IF (v_result->>'statusCode')::integer <> 409 THEN
        RAISE EXCEPTION 'Duplicate active Commitment was not rejected: %', v_result;
    END IF;

    v_result := task_coordination.handle_request(v_volunteer, jsonb_build_object(
        'operation', 'withdraw_commitment', 'commitmentId', v_commitment_id, 'confirmed', true
    ));
    IF (v_result->>'statusCode')::integer <> 200
       OR (v_result->'body'->'task'->>'activeCommitments')::integer <> 0
       OR (v_result->'body'->'task'->>'needsCoverage')::boolean IS DISTINCT FROM true THEN
        RAISE EXCEPTION 'Withdrawal did not preserve/recalculate coverage: %', v_result;
    END IF;

    v_result := task_coordination.handle_request(v_volunteer, jsonb_build_object(
        'operation', 'confirm_commitment', 'taskId', v_task_id, 'confirmed', true
    ));
    IF (v_result->>'statusCode')::integer <> 201 THEN
        RAISE EXCEPTION 'Task did not become available after withdrawal: %', v_result;
    END IF;

    SELECT count(*) FILTER (WHERE status = 'active'),
           count(*)
    INTO v_active_count, v_history_count
    FROM task_coordination.commitments
    WHERE task_id = v_task_id AND volunteer_uid = v_volunteer;
    IF v_active_count <> 1 OR v_history_count <> 2 THEN
        RAISE EXCEPTION 'Withdrawal history was not preserved: active %, total %',
            v_active_count, v_history_count;
    END IF;

    v_result := task_coordination.handle_request(v_second_volunteer, jsonb_build_object(
        'operation', 'confirm_commitment', 'taskId', v_task_id, 'confirmed', true
    ));
    IF (v_result->>'statusCode')::integer <> 201
       OR (v_result->'body'->'task'->>'activeCommitments')::integer <> 2 THEN
        RAISE EXCEPTION 'Second volunteer could not fill the final position: %', v_result;
    END IF;

    v_result := task_coordination.handle_request(v_third_volunteer, jsonb_build_object(
        'operation', 'confirm_commitment', 'taskId', v_task_id, 'confirmed', true
    ));
    IF (v_result->>'statusCode')::integer <> 409 THEN
        RAISE EXCEPTION 'A full Task accepted an additional volunteer: %', v_result;
    END IF;

    v_result := task_coordination.handle_request(v_coordinator, jsonb_build_object(
        'operation', 'coordinator_tasks'
    ));
    IF (v_result->>'statusCode')::integer <> 200
       OR NOT (v_result->'body'->'tasks' @> jsonb_build_array(
            jsonb_build_object(
                'task', jsonb_build_object('id', v_task_id),
                'activeCommitments', 2,
                'commitments', jsonb_build_array(
                    jsonb_build_object('id', v_commitment_id, 'status', 'withdrawn')
                )
            )
       )) THEN
        RAISE EXCEPTION 'Coordinator view did not retain coverage and Commitment history: %', v_result;
    END IF;

    v_result := task_coordination.handle_request(v_coordinator, jsonb_build_object(
        'operation', 'close_task', 'taskId', v_task_id
    ));
    IF (v_result->>'statusCode')::integer <> 200 THEN
        RAISE EXCEPTION 'Coordinator could not close Task: %', v_result;
    END IF;
    v_result := task_coordination.handle_request(v_second_volunteer, jsonb_build_object(
        'operation', 'confirm_commitment', 'taskId', v_task_id, 'confirmed', true
    ));
    IF (v_result->>'statusCode')::integer <> 409 THEN
        RAISE EXCEPTION 'Commitment on closed Task was not rejected: %', v_result;
    END IF;

    v_result := task_coordination.handle_request(v_coordinator, jsonb_build_object(
        'operation', 'create_laundry_task',
        'description', 'Transactional smoke-test cancellation',
        'minimumCoverage', 1,
        'capacity', 1
    ));
    IF (v_result->>'statusCode')::integer <> 201 THEN
        RAISE EXCEPTION 'Cancellation test Task creation failed: %', v_result;
    END IF;
    v_task_id := (v_result->'body'->'task'->>'id')::uuid;

    v_result := task_coordination.handle_request(v_coordinator, jsonb_build_object(
        'operation', 'cancel_task', 'taskId', v_task_id
    ));
    IF (v_result->>'statusCode')::integer <> 200
       OR (v_result->'body'->>'notificationRequired')::boolean IS DISTINCT FROM true THEN
        RAISE EXCEPTION 'Coordinator could not cancel Task: %', v_result;
    END IF;
    v_result := task_coordination.handle_request(v_volunteer, jsonb_build_object(
        'operation', 'confirm_commitment', 'taskId', v_task_id, 'confirmed', true
    ));
    IF (v_result->>'statusCode')::integer <> 409 THEN
        RAISE EXCEPTION 'Commitment on canceled Task was not rejected: %', v_result;
    END IF;

    v_result := task_coordination.handle_request(NULL, jsonb_build_object('operation', 'bootstrap'));
    IF (v_result->>'statusCode')::integer <> 401 THEN
        RAISE EXCEPTION 'Missing authenticated identity was not rejected: %', v_result;
    END IF;

    RAISE NOTICE 'Task Coordination SQL smoke tests passed; transaction will roll back.';
END;
$test$;

ROLLBACK;
