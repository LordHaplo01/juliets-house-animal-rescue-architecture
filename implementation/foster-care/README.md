# Foster Care

The Foster Care web experience described in the [Solution Design](../../docs/solution-design/foster-care.md).

## Status

Pieces 1a, 2, 1b, 3, 4a, and 4c are released and running on the server as of 2027-01-01. A foster can sign in, add and edit animals, add photos, and adjust how photos are shown. Updates record weights, health choices, and notes, with history, corrections, and moving an update to the right animal.

Health issues can be followed with check-ins and photos, and the Animal Page has a desktop layout and a weight chart.

The redesign, piece 4c, is the current look, with a top bar, an account menu, and a three-column Animal Page.

[Intake](../../docs/solution-design/foster-care.md#intake), piece 4d, is built but not released. It records found animals and creates their records, and an Administrator can assign or change a foster. Care status and care schedules are not built yet.

## Try It

You need Windows and Node.js 26. In PowerShell, from this folder, `implementation/foster-care`:

```powershell
npm run try
```

1. Your browser opens <http://localhost:5173>. The first time takes about a minute.
2. The first time, type your rescue's name and what Foster Care should call you. The names stay in the private settings and the local database. Then select **Sign in** and add your first animal.
3. Press Ctrl+C in PowerShell to stop everything.

Run it as often as you like. It creates whatever is missing, and it never changes a private value that is already filled in. **Your animals and photos are kept**, including after updates. If something fails, it says what is wrong and what to do.

This uses a test sign-in that works only on this computer. It is not part of the production build. PostgreSQL 18 comes with the development packages, so nothing is installed as a Windows service and Docker is not used.

## Your Data and Its Copies

Animals and photos are in `_private/foster-care/data`, outside this repository, in the folders `database` and `photos`. They can be real records, so never delete that folder. Tests use their own database and photo folder.

Each start first saves a dated copy in `_private/foster-care/backups`, outside this repository, and keeps the last 10. The copies are on the same computer and are not encrypted, so they don't protect against losing it.

To go back to a copy, stop Foster Care, move the current `database` and `photos` folders out of `data`, and copy both folders from the dated copy into `data`.

To change the rescue's name later, edit `name` in `_private/foster-care/settings.yaml` and start again.

To delete every animal and photo, stop Foster Care and run `npm run try:reset`. It asks you to type `DELETE`, saves one more copy first, and keeps people.

## Move to the Server

Close Foster Care, then run:

```powershell
npm run move
```

It saves a dated copy, then packs your animals, photos, history, and settings into one file, `_private/foster-care/move/foster-care-record.gz`. The file is private and not encrypted. Nothing on this computer is removed.

This was used once, and the record is now on the server. **Nothing imports the file at present.** Import belongs to the later item [first install on a new server](../../backlog/003-foster-care-first-install.md).

## Server

The image is built on the server from a commit, by the [Dockerfile](Dockerfile). Every test runs during the build, and a failed test means there is no image. The server runs two containers: the application and its database. See [Build and Deployment](../../docs/solution-design/foster-care.md#build-and-deployment).

The accounts, database, passwords, and folders must already exist. The client secret can be given in `OIDC_CLIENT_SECRET`, or in a file named by `OIDC_CLIENT_SECRET_FILE`. The migration password is in the file named by `DATABASE_MIGRATION_PASSWORD_FILE`.

The [intake assistant](../workflows/intake-assist/README.md) is optional. It needs both `INTAKE_ASSISTANT_URL` and `INTAKE_ASSISTANT_SECRET`. If either is missing, its panel is hidden and everything else works.

| File in `server` | Purpose |
| --- | --- |
| `start.ts` | Waits up to 60 seconds for the database, applies new migrations, then starts the application. If a migration fails, the application does not start. |

## Manage People

These commands need the database, so keep `npm run try` running and use a second PowerShell window. Each one asks for what it needs. Changes are recorded in the change history.

| Command | Purpose |
| --- | --- |
| `npm run person:add` | Add a person |
| `npm run person:list` | List people, their roles, and whether a sign-in is linked |
| `npm run role:give` | Give a person a role |
| `npm run sign-in:link` | Link an account to a person, using the reference code shown on their screen |
| `npm run sessions:end` | Sign a person out everywhere, such as after a lost phone |

An account that is not linked to a person is refused and shown a reference code. The code works once, for 7 days. Confirm that it came from the right person before linking it.

## Settings

Check the settings file before using it:

```powershell
npm run settings:check
```

To check another file, add its path: `node scripts/check-settings.ts path\to\file.yaml`.

The application refuses to start if a setting is wrong. It names the setting but never prints the value. [The example](config/settings.example.yaml) has placeholders only. Restart the application after a change.

The example shows how to change health choices, units, and when the weight chart's line breaks, and how to mark a choice urgent. **No choice is urgent until the Health Director confirms it.** An urgent choice needs a contact with a phone number.

## Test

The server runs all of these while it builds the image. On a development computer, test only what changed, for example `node scripts/tool.ts vitest run tests/unit/move.test.ts`.

```powershell
npm test
npm run check
npm run build
npm run test:browser
npm run advisories
```

| Command | Checks |
| --- | --- |
| `npm test` | Sign-in, sessions, permissions, settings, migrations, change history, animals, photos, updates, health issues, the weight chart, intake, and assigning fosters |
| `npm run check` | Types and common accessibility mistakes |
| `npm run build` | The production build |
| `npm run test:browser` | The production build in Edge, at phone and desktop sizes, and the server's start command. Run the build first. |
| `npm run advisories` | Known security problems in the packages |

Tests use a temporary PostgreSQL and a small local sign-in provider. They never use the development database, the private files, or the real sign-in service. The temporary database is removed afterward. If a run is interrupted, the next one removes it.

## Reset

This deletes the whole local database and all photos, including real ones, after you type `DELETE`. It saves a copy first:

```powershell
npm run db:reset
npm run try
```

The private files are kept. To remove everything that was installed or built, stop the database, then delete `node_modules`, `build`, `.svelte-kit`, and `test-results`. Your animals and photos are not in this folder.

## Real Sign-In, for Later

Nobody needs this to try Foster Care. The real sign-in service is set up once, for the server. Its client ID and secret come from the application's entry in Authentik and are entered in the Komodo stack.

To use it on a development computer:

1. Create a confidential client in the sign-in service, only for local development. Allow exactly this return address: `http://localhost:5173/sign-in/callback`.
2. Run `npm run setup`. It creates any missing private files in `_private/foster-care`, outside this repository.
3. Fill in the private files:

   | File | What to enter |
   | --- | --- |
   | `local.env` | `OIDC_ISSUER` and `OIDC_CLIENT_ID` |
   | `secrets/oidc_client_secret` | The client secret, and nothing else |
   | `settings.yaml` | The organization's name and time zone. Replace the made-up name. |

   Leave the three `database_..._password` files alone. They are filled in automatically.

4. Start the database and the application:

   ```powershell
   npm run db:start
   npm run dev
   ```

5. Sign in. An account that is not linked is shown a reference code. Link it with `npm run sign-in:link`.
6. Press Ctrl+C to stop the application, then run `npm run db:stop`.

## Structure

| Location | Contents |
| --- | --- |
| `src/routes`, `src/lib/components` | Pages. No business rules. |
| `src/lib/server/foster-care` | Foster Care services and permission checks |
| `src/lib/server/platform` | Shared modules: people, sign-in, sessions, settings, database, and change history. They never use Foster Care code. |
| `static` | The icon, and the licenses of the two fonts. The fonts come from pinned packages, and the application serves them itself. |
| `migrations` | Numbered SQL files. Add a new one instead of changing one that has been applied. |
| `scripts` | Commands for this computer and for managing people |
| `server` | Programs that run only on the server |
| `tests` | Unit tests, browser tests, and the test sign-in provider |

## Database Accounts

| Account | Can |
| --- | --- |
| `foster_care_app` | Use the tables. It can add change history but cannot edit or delete it. |
| `platform_migration` | Create and change tables. Used only by migrations. |
| `platform_backup` | Read everything and change nothing. Only on the server, left from the earlier nightly copy. Nothing uses it now. |

The `postgres` account administers the database. The application never uses it.
