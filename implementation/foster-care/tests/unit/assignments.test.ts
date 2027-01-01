import { randomUUID } from 'node:crypto';
import { expect, test } from 'vitest';
import { getAnimalPage } from '../../src/lib/server/foster-care/animals.ts';
import { getFosterForm, setFoster } from '../../src/lib/server/foster-care/assignments.ts';
import { getHome } from '../../src/lib/server/foster-care/home.ts';
import { NotAllowedError } from '../../src/lib/server/foster-care/permissions.ts';
import { ChangedElsewhereError, InputError, NotFoundError } from '../../src/lib/server/foster-care/problems.ts';
import { history } from '../support/database.ts';
import { useFosterCare } from '../support/foster-care.ts';

const care = useFosterCare();
const { resources } = care;

test('an animal without a foster is assigned, then moved, and every assignment is kept', async () => {
	const administrator = await care.person('administrator');
	const first = await care.person('foster');
	const second = await care.person('foster');
	const id = await care.animal(administrator, { foster: 'none' });

	expect(await getAnimalPage(resources, administrator, id)).toMatchObject({ canChange: true, fosterChange: 'Assign a foster', details: [{ label: 'Foster', value: 'No foster yet' }] });
	expect(await getAnimalPage(resources, first, id)).toMatchObject({ canChange: false, fosterChange: null });
	expect((await getAnimalPage(resources, await care.person('health_director'), id)).canChange).toBe(true);
	const waiting = await getHome(resources, administrator);
	expect(waiting.needsFoster.map((card) => card.id)).toContain(id);
	expect(waiting.others.map((card) => card.id)).not.toContain(id);
	const seen = await getHome(resources, first);
	expect(seen.needsFoster).toEqual([]);
	expect(seen.others.find((card) => card.id === id)).toMatchObject({ needsFoster: true });

	const form = await getFosterForm(resources, administrator, id);
	expect(form).toMatchObject({ current: null, assignment: '' });
	await setFoster(resources, administrator, id, { foster: first.id, assignment: '' });
	expect((await getHome(resources, administrator)).needsFoster.map((card) => card.id)).not.toContain(id);
	expect((await getAnimalPage(resources, first, id)).canChange).toBe(true);
	expect((await getAnimalPage(resources, administrator, id)).fosterChange).toBe('Change foster');

	const { current, assignment } = await getFosterForm(resources, administrator, id);
	expect(current).toEqual({ id: first.id, name: first.name });
	// The same foster again changes nothing.
	await setFoster(resources, administrator, id, { foster: first.id, assignment });
	await setFoster(resources, administrator, id, { foster: second.id, assignment });
	expect((await getAnimalPage(resources, first, id)).canChange).toBe(false);
	expect((await getAnimalPage(resources, second, id)).canChange).toBe(true);

	const { rows } = await resources.database.query(
		`SELECT person_id AS id, ended_at IS NULL AS current FROM foster_care.foster_assignment WHERE animal_id = $1 ORDER BY started_at`, [id]
	);
	expect(rows).toEqual([{ id: first.id, current: false }, { id: second.id, current: true }]);
	expect((await history(resources.database, id)).slice(1)).toMatchObject([
		{ action: 'foster assigned', actor_person_id: administrator.id, after: { personId: first.id } },
		{ action: 'foster changed', actor_person_id: administrator.id, before: { personId: first.id }, after: { personId: second.id } }
	]);
});

test('a change by another Administrator is not overwritten', async () => {
	const administrator = await care.person('administrator');
	const [first, second, third] = [await care.person('foster'), await care.person('foster'), await care.person('foster')];
	const id = await care.animal(first);
	const { assignment } = await getFosterForm(resources, administrator, id);
	const both = await Promise.allSettled([second, third].map((foster) => setFoster(resources, administrator, id, { foster: foster.id, assignment })));
	expect(both.map((result) => result.status).sort()).toEqual(['fulfilled', 'rejected']);
	await expect(setFoster(resources, administrator, id, { foster: first.id, assignment })).rejects.toBeInstanceOf(ChangedElsewhereError);
	await expect(setFoster(resources, administrator, id, { foster: first.id, assignment: '' })).rejects.toBeInstanceOf(ChangedElsewhereError);
});

test('only an Administrator can choose, and only an active foster can be chosen', async () => {
	const administrator = await care.person('administrator');
	const foster = await care.person('foster');
	const id = await care.animal(foster);
	const { assignment } = await getFosterForm(resources, administrator, id);
	for (const person of [foster, await care.person('foster'), await care.person('health_director'), await care.person(), null]) {
		await expect(getFosterForm(resources, person, id)).rejects.toBeInstanceOf(NotAllowedError);
		await expect(setFoster(resources, person, id, { foster: foster.id, assignment })).rejects.toBeInstanceOf(NotAllowedError);
	}
	const inactive = await care.person('foster');
	await care.asOwner(`UPDATE platform.person SET active = false WHERE id = $1`, [inactive.id]);
	for (const chosen of ['', 'none', administrator.id, inactive.id, randomUUID()]) {
		await expect(setFoster(resources, administrator, id, { foster: chosen, assignment }), chosen).rejects.toBeInstanceOf(InputError);
	}
	await expect(getFosterForm(resources, administrator, randomUUID())).rejects.toBeInstanceOf(NotFoundError);
	await expect(setFoster(resources, administrator, randomUUID(), { foster: foster.id, assignment: '' })).rejects.toBeInstanceOf(NotFoundError);
	expect((await getAnimalPage(resources, foster, id)).canChange).toBe(true);
});

test('the application can end an assignment and change nothing else about it', async () => {
	const id = await care.animal(await care.person('foster'));
	for (const change of ['person_id = person_id', 'started_at = now()', 'animal_id = animal_id']) {
		await expect(resources.database.query(`UPDATE foster_care.foster_assignment SET ${change} WHERE animal_id = $1`, [id]), change).rejects.toMatchObject({ code: '42501' });
	}
	for (const sql of ['DELETE FROM foster_care.foster_assignment', 'UPDATE foster_care.intake_report SET notes = notes', 'DELETE FROM foster_care.intake_animal']) {
		await expect(resources.database.query(sql), sql).rejects.toMatchObject({ code: '42501' });
	}
});
