# Foster Care Solution Design

## Purpose

Describe how step 1 of [Foster Care](../capabilities/foster-care.md) Version 1 will be built: the web experience and animal record. Steps 2 to 4 are outlined only enough to show that step 1 supports them.

The capability document is authoritative for business rules. This document covers how those rules are implemented.

## Status

Approved for step 1 on 2026-12-30. Pieces 1a, 2, 1b, and 3 are released and running on the server as of 2026-12-31: the foundation, animals and photos, the server version, and updates. Piece 4a, health issues, the desktop layout, and the weight chart, is built but not yet tested or deployed. All tests run in the server's image build. Steps 2 to 4 each need their own approved design.

## Audience

- Architects and developers
- Operators who will deploy and back up the application
- Reviewers from the organization, especially for [Screens](#screens), [Permissions](#permissions), and [Decisions and Open Items](#decisions-and-open-items)

## Contents

- [Design Summary](#design-summary)
- [Context](#context)
- [Containers](#containers)
- [Application Structure](#application-structure)
- [Screens](#screens)
- [Data Model](#data-model)
- [Permissions](#permissions)
- [Sign-In and Sessions](#sign-in-and-sessions)
- [Photo Handling](#photo-handling)
- [Care Schedule Calculation](#care-schedule-calculation)
- [Settings](#settings)
- [Change History](#change-history)
- [Security](#security)
- [Backup and Restore Test](#backup-and-restore-test)
- [Error Handling](#error-handling)
- [Testing Approach](#testing-approach)
- [Build and Deployment](#build-and-deployment)
- [Build Order](#build-order)
- [How Step 1 Supports Later Steps](#how-step-1-supports-later-steps)
- [Later](#later)
- [Decisions and Open Items](#decisions-and-open-items)
- [Sources](#sources)

---

# Design Summary

| Area | Choice |
| --- | --- |
| Application | One web application in its own container, written in TypeScript with SvelteKit |
| Address | Its own address on the platform's domain, kept in private configuration |
| Source location | `implementation/foster-care` |
| Database | A dedicated platform PostgreSQL database, separate from the one the Laundry proof of concept uses |
| Photos | Files on server storage, with details in the database |
| Sign-in | OpenID Connect directly in the application, using Authentik |
| Delivery in later steps | n8n sends and receives messages. The application owns all rules and data. |
| Settings | A private file outside the repository, with a placeholder example in the repository |

The application saves first. Anything that can be slow or fail, such as preparing a photo for display or sending an email, happens after the foster's information is safe.

## Versions

Current releases were checked in official sources on 2026-12-30. Check again when building starts, and pin exact versions.

| Component | Use | Reason |
| --- | --- | --- |
| Node.js | 26 | In long-term support, with an end date of April 2029. Version 24 is already in maintenance. |
| SvelteKit | 3 | Current major version. It requires Node 22.17, TypeScript 6, Svelte 5.57.1, and Vite 8.0.12, or later. |
| PostgreSQL | 18 | Supported until November 2030. Version 19 was released only in November 2026. |
| `openid-client` | 6 | Certified OpenID Connect client library |
| `sharp` | 0.35 | Resizes photos and removes embedded information by default |

**Local development.** PostgreSQL 18 comes from the `embedded-postgres` development package, which supplies the real PostgreSQL programs. Nothing is installed on the computer, and Docker is not used. The server runs the official PostgreSQL 18 container.

SvelteKit 3 differs from many published examples. Configuration is in `vite.config.js`, `$lib` is replaced by `#lib`, and environment variables are declared in `src/env.ts`.

---

# Context

The [README](../../README.md#platform-context) holds the only System Context diagram. For Foster Care:

- Fosters use the web experience on a phone or computer. The foster is the only signed-in user at first.
- The Health Director and Administrators have permissions from the start, but the Health Director is not invited until step 3 works.
- Pawlytics remains authoritative for official animal records. There is no Pawlytics integration in Version 1. An animal's Pawlytics identifier can be typed in and is optional.
- The Laundry proof of concept continues unchanged, with its own database and list of people.

---

# Containers

**Diagram status:** Draft. **Question answered:** What runs, and what talks to what? **Audience:** developers, architects, and operators.

```mermaid
flowchart LR
    Foster["Foster<br/>phone or computer"]
    Proxy["Reverse proxy<br/>Traefik"]
    Identity["Identity provider<br/>Authentik"]

    subgraph Platform["Volunteer Platform"]
        App["Foster Care application<br/>SvelteKit on Node.js"]
        Database[("Platform database<br/>PostgreSQL")]
        Photos[("Photo storage<br/>server volume")]
        Settings["Settings file<br/>private, read-only"]
        Delivery["Delivery workflows<br/>n8n, steps 2 to 4"]
    end

    Backup[("Encrypted backups<br/>existing backup tool")]
    Providers["Email and messaging providers<br/>steps 2 to 4"]

    Foster -->|"HTTPS"| Proxy
    Foster -->|"Signs in"| Identity
    Proxy -->|"Private network"| App
    App -->|"OpenID Connect"| Identity
    App -->|"SQL"| Database
    App -->|"Reads and writes files"| Photos
    Settings -->|"Read at startup"| App
    Database -->|"Nightly dump"| Backup
    Photos -->|"Nightly copy"| Backup
    App -.->|"Messages to deliver"| Delivery
    Delivery -.->|"Results and replies"| App
    Delivery -.->|"Sends and receives"| Providers
```

**Notes**

- Dotted lines are not part of step 1.
- The proxy handles HTTPS and routing. It does not sign people in to Foster Care or supply identity.
- The application and database have no public ports. Only the application can reach the database and photo storage, apart from the backup job.
- Laundry is not shown because step 1 does not connect to it. It keeps its current address.

**References:** [Architecture](../architecture.md), [Diagram Standards](../diagram-standards.md)

---

# Application Structure

It is one application, but the code keeps the architecture's layers apart.

| Part | Layer | Responsibility |
| --- | --- | --- |
| Pages and forms | Experience | Show information and collect input. No business rules. |
| Foster Care services | Business Services | Updates, care status, adoption details, schedules, and permission checks |
| Shared modules | Platform Services | Animals, people, documents, settings, and change history |
| Delivery connection | Integration Services | Added in step 2 |

- Pages call Foster Care services, which call shared modules. Shared modules never call Foster Care.
- Photos go through a Document Service module, as [ADR-005](../adr/005-reusable-document-service.md) requires. It checks, stores, and retrieves files. Foster Care decides who may see them.
- Server-only code lives in `server` directories, which SvelteKit prevents from reaching the browser.
- Pages use SvelteKit form actions and server `load` functions. SvelteKit's newer remote functions are still marked experimental. Keeping rules in services makes a later change small.
- The database is reached through the `pg` library with parameterized SQL and numbered SQL migration files.

---

# Screens

The designs are mobile first. The foster approved rough mockups of Home and the Animal Page on 2026-12-30. The finished pages are reviewed on a phone as they are built. All animals and values below are made up.

## Home

These describe the phone. Screens 64rem and wider use the [desktop layout](#desktop-layout).

1. **Lead animal:** the current animal with the newest photo, shown large.
2. **Other current animals:** smaller, ordered by newest photo.
3. **Past animals:** a separate row for animals that were adopted, transferred, or returned.
4. **Remembered:** a quiet link to a separate area for animals that died.

Each animal shows its name and a short status, such as "Weight due" or "Weighed this morning". If no rule or reminder applies, it shows the latest update without suggesting that something is missing.

An animal's display photo is its newest that can be shown, unless one is pinned. An animal without a photo has a simple placeholder and an "Add photo" button. An animal with an open [health issue](#health-issues) has a small mark with the number of issues, in words and not only color. "Weigh litter" and "Add animal" are also on this screen.

## Animal Page

```text
+----------------------------------+
|                                  |
|        Large photo               |
|                                  |
|  Biscuit                         |
|  Cat, about 9 weeks (estimated)  |
|  "Falls asleep in the food bowl" |
+----------------------------------+
|  Weight        2 lb 0.1 oz       |
|  +1.5 oz over 3 days             |
|  [ chart ]              [ Log ]  |
+----------------------------------+
|  Eating     Good      Today      |
|  Stool      Soft      Yesterday  |
|  Urine      Not recorded         |
|  ...                      More   |
+----------------------------------+
|  Care schedule                   |
|  Weigh-in   Due this evening     |
|             Rescue rule          |
|  Nail trim  Due Friday           |
|             Your reminder        |
+----------------------------------+
|  History                         |
+----------------------------------+
|          [ + Add photo ]         |
+----------------------------------+
```

1. **Photo and identity:** name, species, age, and an optional personal line written by the foster.
2. **Open health issues:** shown before weight when there are any. See [Health Issues](#health-issues).
3. **Weight:** latest value, change, and chart.
4. **Health metrics:** latest value and when it was recorded. Tapping a metric opens its entry form.
5. **Care schedule:** what is due, overdue, or next, and whether it comes from a rescue rule or the foster.
6. **History:** a plain list by date that can be filtered by type. It has no likes, comments, or feed features.

On a phone, "Add update" and "Add photo" stay within reach at the bottom of the screen. "Ask for help" is added in step 2 and is not shown as a disabled button before then.

If the animal's age is unknown, the page suggests adding an estimate and explains that age-based care will then appear.

## Desktop Layout

Screens 64rem and wider put measurements first. Narrower screens keep the phone layout.

```text
+--------------------------------------------------------------------------------+
| < Home   Biscuit                                  [ Add update ] [ Add photo ] |
+---------------+--------------------------------------------+-------------------+
| +-----------+ | OPEN ISSUES                   [ Add issue ]| HISTORY           |
| |  photo    | | Nose injury   Open      Checked yesterday  | Today             |
| |  220 px   | | Sneezing      Watching  Checked today      |  2 lb 0.1 oz      |
| +-----------+ +--------------------------------------------+  Ate well         |
| Cat, 9 weeks  | WEIGHT  2 lb 0.1 oz     [ chart           ]| Yesterday         |
| Female        | +1.5 oz over 3 days     [                 ]|  Soft             |
|               +--------------+--------------+--------------+  Nose injury      |
| LITTERMATES   | Eating       | Stool        | Urine        |                   |
| ( ) ( ) ( )   | Ate well     | Soft         | Not recorded |                   |
|               +--------------+--------------+--------------+                   |
|               | Eyes, nose   | Energy       | Temperature  |                   |
|               +--------------+--------------+--------------+                   |
|               | More metrics, then photos, newest first    |                   |
+---------------+--------------------------------------------+-------------------+
```

- **The no-scrolling rule:** on a 1920x1080 screen, open issues, weight with its chart, and every metric that is shown first are visible without scrolling. It holds for up to four open issues. More issues are still listed, but may push metrics down.
- A browser's own bars take part of the screen, and Windows often enlarges everything to 125%. The rule is therefore tested with page areas of 1920x900, 1536x730, and 3440x1300.
- **Very wide screens:** the page uses the full width, up to about 200rem. From about 140rem, photos move to a fourth column, newest first. Columns grow, but lines of text stay short enough to read easily. Forms keep their narrower width.
- **Tall screens**, such as one turned on its side, show every metric without "More", and a taller chart. This is tested with a page area of 1440x2400, where nothing may overflow or be cut off.
- "Add update" and "Add photo" are in the page header. Nothing floats over the content.
- **Home** is a compact table of every animal the person fosters: small photo, name, last weight and change, latest update, and open issues. Animals with other fosters are in a second table. There is no large lead photo.
- The keyboard and a screen reader follow the columns from left to right: identity, measurements, history, and then photos.

## Metrics

| Shown first | Under "More" |
| --- | --- |
| Weight, eating, stool, urine, eyes and nose, energy, temperature | Skin and coat, ears, mouth and gums, belly, vomiting, medication |

- A note is always shown, below the first group.
- Choices, labels, and units have built-in values that settings can change.
- Several choices can be recorded for stool, urine, eyes and nose, skin and coat, ears, mouth and gums, and belly. The choice that says nothing is wrong, such as "Clear" or "None seen", can't be combined with others. Eating, energy, and vomiting take one choice.
- The stool choices are Firm, Soft, Loose, Watery, Bloody, Black or tarry, and None seen. Compare them with the types in the organization's foster guide.
- Nothing is selected in advance. An unanswered metric is shown as "Not recorded".
- One update can hold any mix of metrics, photos, and a note. Its date and time default to now and can be changed.
- Medication records what the foster gave. The application does not suggest medicines or doses.

**Weights**

- People see weights in pounds and ounces everywhere: the form, the Animal Page, history, the chart, and later emails. This is an organization setting, so another organization can choose grams. Temperatures start in °F.
- Pounds and ounces are two boxes, with ounces to one decimal, such as 2 lb 3.5 oz. Grams can be entered instead and are still shown in pounds and ounces.
- Under one pound, only ounces are shown, such as 14.5 oz.
- Changes are shown in ounces, such as "+1.5 oz".

## Entry Form

Adding and correcting an update use the same form.

- **The right animal:** the animal's photo and name are at the top and stay visible while scrolling.
- **Easy to use:** buttons and choices are large, and number fields open a number keypad. Text, choices, and messages meet the contrast target in light and dark modes.
- **After saving:** the page shows what was saved in large text, such as "Weight 2 lb 3 oz", with an "Edit" button beside it.

## Checking for Typing Errors

The form asks "Is this right?" and shows the last value when:

- A weight is very different from the animal's last weight before that time. The size of the difference is a setting.
- A number is outside the accepted range in settings.

The foster can change the value or save it as it is. **The question never blocks saving.** It is about typing, not health, and the wording says so. The check runs on the server, so it also works without scripts. If an urgent choice is part of the same update, the message to call appears without waiting for an answer.

Only something that can't be stored must be fixed first: text in a number field, a weight that is not above zero, or a time in the future.

## Correcting an Update

- For someone who can edit the animal, one tap on an entry in the history opens it for editing. Others see it without the form.
- Every value, the note, and the date and time can be changed. A value can also be cleared, which makes it "Not recorded".
- The time can't be later than when the update was first saved.
- Removing an update hides it, and it can be restored. Its photos stay.
- The earlier version is kept. An "Edited" label opens it.

## Moving an Update to Another Animal

An update saved for the wrong animal can be moved by someone who can edit both animals.

1. "Wrong animal?" on the edit form lists the animals the person can edit, with photos.
2. The next screen shows both animals, their last weights, and what will move. Nothing moves until the person confirms.
3. The values, note, photos, time, and the name of the person who recorded it move together. A moved photo that was pinned is unpinned.
4. Both histories show the move: "Moved to" on one animal and "Moved from" on the other.

An update moved by mistake can be moved back.

## Health Issues

An issue is something about one animal's health that a foster wants to follow over time, such as "Nose injury". An animal can have several.

| Field | Values |
| --- | --- |
| Title | The only required field, up to 60 characters |
| Start date | A date, not in the future |
| Body area | A few words |
| Description | A longer note |
| Seen by a vet | Yes or no, and the date if yes |
| Contagious to other cats | Yes, no, or not sure |
| Photos | Saved as the first check-in |

A blank field means "Not recorded". For example, a blank "contagious" never appears as "no".

**Status**

| Status | Meaning |
| --- | --- |
| Open | Needs attention. A new issue starts here. |
| Watching | Being watched, such as while it heals |
| Resolved | Finished. It moves to a list of past issues and can be reopened. |

"Open issues" on the Animal Page and Home include Open and Watching. Only a person changes a status. The application never suggests one, and check-ins don't change it.

**Check-ins**

- A check-in is a normal [update](#entry-form) linked to an issue. It can hold a note, photos, metrics, and medication, and it follows the same rules for typing errors, corrections, removal, and urgent choices.
- "Add check-in" on an issue opens the update form with that issue already chosen. The form also lists the animal's other open issues, so one update can be about several.
- Updates and photos that are already saved can be linked from the issue's page. A link can be taken away. Neither marks the update as edited, and both are recorded.
- A linked update stays in the animal's history, with the issue's title beside it.

**The issue's page**

1. Title, status, and details, with buttons to add a check-in, change the status, and edit
2. Photos from all check-ins, oldest first, with the date of each, so healing can be compared
3. Check-ins and status changes, newest first

**Editing and removing** work as they do for updates: the earlier version is kept, a save based on an older copy is refused, and a removed issue can be restored. Removing an issue leaves its updates and photos in the animal's history.

**Moving an update to another animal** takes away its links, because an issue belongs to one animal. The move screen says so first.

There is no tagging, commenting, or notification. The application records what the foster enters and never diagnoses or gives advice.

## Urgent Choices

Settings can mark a choice as urgent, such as black or tarry stool.

1. The foster selects the choice and saves.
2. The update is saved.
3. A full-screen message immediately tells the foster to call, with the contact's name or role and a button that dials.
4. The history shows that the choice was marked urgent.

The message and contact are loaded with the form. **If saving fails, the message to call still appears**, along with a notice that the update was not saved. The screen never suggests that anyone has been contacted.

## Weight Chart

- The horizontal axis uses real dates, so uneven intervals look uneven.
- The line breaks where there is no weight for more than 14 days. Settings can change the number. Missing days are never filled in.
- With fewer than three weights, the page shows numbers instead of a chart.
- The chart shows the last 30 days, or the last 90 if fewer than 6 weights fall in those 30. A link shows all weights. Weights are labeled in pounds and ounces, or in the organization's unit.
- The weight axis doesn't start at zero, so small changes can be seen. Its labels show the range.
- The change compares the latest weight with the last one from an earlier day.
- The server draws the chart, without a chart library, so it also works without scripts.
- A change always states the period it covers, such as "+1.5 oz over 3 days".
- The target growth line appears only for the dates when a growth rule applies. It starts from the first weight recorded in that period.
- The chart has a text summary and a table of the same values.

## Whole-Litter Weigh-In

- One screen lists the litter in a fixed order, with each animal's photo, name, last weight, and an empty field.
- Blank animals are skipped. "Not recorded" is not stored as a weight.
- Each animal is saved separately and shows its own result. One failure does not lose the others, and retrying cannot save a weight twice.
- [Typing errors](#checking-for-typing-errors) are checked in the same way as for one animal.

## Other Screens

| Screen | Behavior |
| --- | --- |
| Add animal | Needs only a name or temporary label. Species, birth date, litter, and photo are optional. |
| Add update | Photo, metrics, and note on one page |
| Change care status | Status, date, and optional note. "Adopted" also offers the optional adoption fields. |
| Past animals | Full record, without a care schedule or reminders |
| Remembered | The same record, shown quietly. It has no due items, highlights, or celebratory wording. |

The care status note is visible to everyone who can view the animal. The form says so and directs information about an adopter to the adoption fields.

## Installing on a Phone

A web app manifest with a name, icons, start address, and standalone display lets the foster add Foster Care to the home screen. Browsers require HTTPS. On iPhones, this is done from the Share menu.

A small service worker stores only the application's own files, such as styles and icons. SvelteKit's sample service worker also stores pages, so it must not be copied as is: pages and photos contain private information. Step 1 does not work offline. A form that cannot be sent keeps its contents on screen and offers to retry.

## Accessibility and Appearance

- Target WCAG 2.2 level AA.
- Light and dark modes follow the device, with a choice to override.
- Due, overdue, and urgent use words and icons, not color alone.
- Buttons are large enough to use with one hand. Everything works with a keyboard and screen reader.
- Text can be enlarged without losing content, and motion respects the device's setting.
- The foster can add a short description to a photo. Otherwise, the animal's name and date are used.

---

# Data Model

The database has two schemas:

- **`platform`:** shared information that other capabilities can use
- **`foster_care`:** information that belongs to Foster Care

Laundry can move to this database later in its own schema, using the shared people list. Foster Care would not need to change.

**Diagram status:** Draft. **Question answered:** What is stored, and how is it related? **Audience:** developers and architects.

```mermaid
erDiagram
    PERSON ||--o{ PERSON_ROLE : holds
    PERSON ||--o{ SIGN_IN_IDENTITY : "signs in with"
    PERSON ||--o{ SESSION : has
    PERSON ||--o{ CHANGE_EVENT : makes
    PERSON ||--o{ FOSTER_ASSIGNMENT : fosters
    ANIMAL ||--o{ FOSTER_ASSIGNMENT : "is assigned by"
    ANIMAL ||--|| FOSTER_PROFILE : has
    LITTER |o--o{ FOSTER_PROFILE : groups
    ANIMAL ||--o{ CARE_STATUS : has
    CARE_STATUS ||--o| ADOPTION_DETAIL : "may have"
    ANIMAL ||--o{ CARE_UPDATE : has
    CARE_UPDATE ||--o{ METRIC_ENTRY : contains
    CARE_UPDATE ||--o{ UPDATE_PHOTO : contains
    UPDATE_PHOTO ||--o| PHOTO_FRAMING : "is shown with"
    DOCUMENT ||--o| UPDATE_PHOTO : "is used by"
    DOCUMENT ||--o{ DOCUMENT_VERSION : "is displayed as"
    ANIMAL ||--o{ HEALTH_ISSUE : has
    HEALTH_ISSUE ||--o{ ISSUE_UPDATE : "is followed by"
    CARE_UPDATE ||--o{ ISSUE_UPDATE : "is about"
    ANIMAL ||--o{ FOSTER_REMINDER : has
    FOSTER_REMINDER ||--o{ REMINDER_COMPLETION : "is completed by"

    PERSON {
        uuid id PK
        text name
        text email "optional"
        boolean active
    }
    SIGN_IN_IDENTITY {
        text issuer PK
        text subject PK
        uuid person_id FK
    }
    ANIMAL {
        uuid id PK
        text name
        text species "optional"
        text sex "optional"
        text markings "optional"
        date birth_date "optional"
        boolean birth_date_estimated
        timestamptz birth_date_set_at
        text pawlytics_id "optional"
    }
    FOSTER_PROFILE {
        uuid animal_id PK
        uuid litter_id FK "optional"
        text personal_line "optional"
        uuid pinned_photo_id FK "optional"
    }
    CARE_STATUS {
        uuid id PK
        uuid animal_id FK
        text status
        date effective_on
        text note "optional"
    }
    ADOPTION_DETAIL {
        uuid care_status_id PK
        date adopted_on "optional"
        text adopter_first_name "optional"
        text new_home_note "optional"
    }
    CARE_UPDATE {
        uuid id PK
        uuid animal_id FK
        uuid recorded_by FK
        uuid request_key UK
        timestamptz occurred_at
        timestamptz recorded_at
        text note "optional"
        integer version
        timestamptz removed_at "optional"
        uuid moved_to FK "optional"
    }
    METRIC_ENTRY {
        uuid id PK
        uuid update_id FK
        text metric
        numeric value "optional"
        text choice "optional"
        text words "optional"
        text as_entered "optional"
        text label_at_entry
        boolean urgent_at_entry
    }
    HEALTH_ISSUE {
        uuid id PK
        uuid animal_id FK
        uuid recorded_by FK
        uuid request_key UK
        timestamptz recorded_at
        text title
        text status
        date started_on "optional"
        text body_area "optional"
        text description "optional"
        boolean seen_by_vet "optional"
        date vet_seen_on "optional"
        text contagious "optional"
        integer version
        timestamptz removed_at "optional"
    }
    ISSUE_UPDATE {
        uuid issue_id PK
        uuid update_id PK
        uuid animal_id FK
    }
    PHOTO_FRAMING {
        uuid photo_id PK
        integer turns
        numeric x
        numeric y
        numeric width
        numeric height
    }
    DOCUMENT {
        uuid id PK
        text original_type
        text checksum
        text processing_state
        timestamptz uploaded_at
    }
```

**Notes**

- `platform` holds person, role, sign-in identity, session, animal, document, document version, and change event. `foster_care` holds the rest.
- Entities without listed fields have only the keys and dates that their names suggest.
- "Care update" is the glossary's Update. The longer name avoids a reserved SQL word.

**References:** [ADR-006](../adr/006-platform-owned-business-information.md), [ADR-007](../adr/007-platform-animal-identity.md), [ADR-008](../adr/008-platform-people-and-roles.md)

## Data Rules

- **Identifiers** are random and are generated by the platform. The Pawlytics identifier is never used as a key.
- **Blank stays blank.** A metric that was not answered has no row, and there is one row for each value or choice that was. There is no "normal" default.
- **Two times are kept:** when something happened and when it was recorded. Both are stored with a time zone. An update cannot be dated in the future.
- **Weights** are stored in grams and **temperatures** in Celsius. What the foster entered is also kept with its unit, such as "2 lb 3.5 oz", so a correction starts from what was typed. Ounces are rounded to one decimal and grams to one decimal.
- **Choices** keep the label used at the time, so later settings changes do not rewrite history.
- **Care status** adds a row for each change. The current status is the one with the latest date. If dates match, the most recently recorded one is current.
- **A moved update** is saved again under the right animal, and its photos are attached there. The first copy stays, hidden and linked to the new one, so nothing is deleted. Charts, schedules, and latest values use only the new one.
- **A health issue** belongs to one animal. The database refuses a link between an issue and another animal's update. Photos belong to updates, never directly to an issue, so there is one way to store them.
- **Version numbers** are kept on every record that can be edited, so a save based on an older copy is refused.
- **Assignment** has start and end dates. An animal has at most one current foster.
- **Adoption details** are in their own table so that ordinary animal queries cannot return them by accident.
- **The database enforces** what it can: valid statuses, one current assignment, one pinned photo, and no repeated saves of the same form.

---

# Permissions

Every server action checks permission in the Foster Care services. Hiding a button is a convenience, not a control.

| Action | Animal's foster | Another foster | Health Director | Administrator |
| --- | --- | --- | --- | --- |
| View any animal's record and photos | Yes | Yes | Yes | Yes |
| View adoption details about people | Yes | No | No | Yes |
| Change adoption details | Yes | No | No | Yes |
| Add or correct updates and photos | Yes | No | Yes | Yes |
| Add or change a health issue, its status, and its links | Yes | No | Yes | Yes |
| Move an update to another animal | If they can edit both | No | Yes | Yes |
| Change identity, litter, or care status | Yes | No | Yes | Yes |
| Add or change foster reminders | Yes | No | No | No |
| Adjust a rescue rule for one animal ([later](#rule-adjustments)) | No | No | Yes | Yes |
| Change rescue rules | No | No | No | In settings |
| Manage people, roles, and assignments | No | No | No | Yes |

- Any foster can add an animal and becomes its assigned foster. An Administrator can also add one and assign it.
- A person can hold several roles and receives the permissions of each.
- Someone with a linked sign-in but no role can view records only. Someone added to a Request by name and email has no sign-in, so has no access.
- The Health Director can record the "Adopted" status, but the form does not show or accept the adoption fields.
- After an animal leaves care, its last assigned foster can still edit the record until another foster is assigned. The new foster then takes over editing and adoption details, and the earlier foster can only view the record.
- Step 1 has no screens for managing people. An operator uses a documented command inside the container, and each change is recorded.

---

# Sign-In and Sessions

The application uses the OpenID Connect authorization code flow with PKCE.

1. The application creates one-time `state`, `nonce`, and PKCE values and sends the person to Authentik.
2. Authentik signs the person in and returns a one-time code.
3. The application exchanges the code from the server and checks the signature, issuer, audience, expiry, and `nonce`.
4. It matches the issuer and subject to a person and starts its own session.

**Matching people.** The issuer and subject together identify an account. Email is not used for matching because addresses can change and Authentik, since version 2025.10, reports them as unverified by default. If an account is not linked to a person, the application refuses access, shows a short reference code, and lets an Administrator link it.

**Sessions.** The browser holds a random session value in a cookie marked `__Host-`, `HttpOnly`, `Secure`, and `SameSite=Lax`. The database stores only its hash, so a session can be ended immediately. Tokens from Authentik are discarded after sign-in.

**Session length.** The proposal is 14 days without use and 90 days at most, both changeable in settings. This is much longer than OWASP's usual suggestion of 15 to 30 minutes for low-risk applications. The reason is that repeated sign-ins would discourage a foster from recording care on a personal phone. An Administrator can end all sessions for a lost phone. Disabling an account in Authentik stops new sign-ins but does not end sessions already open here, so both steps are needed when someone leaves.

**Authentik setup**

- Create a confidential client with a signing key selected and only the authorization code grant allowed.
- Enter the exact redirect address. If the field is left empty, Authentik accepts the first address used.
- Limit the application to approved people.
- Authentik creates the client ID and client secret. The operator copies both from the application's entry in Authentik into the stack's environment in Komodo, then deploys the stack. If either is replaced in Authentik, enter the new value in Komodo and deploy again.
- Use a separate client for local development, so the deployed client accepts only its own address.
- Do not change the subject setting after people are linked, because their links would stop working.

**Identity headers are ignored.** The application never reads headers such as `X-authentik-uid`. Its proxy route must not use the forward-authentication step that Laundry uses.

Nothing outside the sign-in module depends on Authentik. Another OpenID Connect provider would need new settings and relinked accounts.

---

# Photo Handling

## Saving a Photo

1. Check the session and permission before accepting the file.
2. Accept JPEG, PNG, WebP, HEIC, and HEIF. Check the file's actual contents, not only its name or stated type.
3. Write it to a temporary file while calculating a checksum. Stop if it exceeds the size limit.
4. Move it to permanent storage under a random name, then save the database record. The foster sees "Saved".
5. Prepare the display versions separately. The page shows "Preparing photo" until they are ready. HEIC files skip this step. See [HEIC Photos](#heic-photos).

| Limit | Proposed value |
| --- | --- |
| File size | 25 MB for each photo |
| Dimensions | 64 megapixels |
| Preparation | One photo at a time, 60 seconds, with a memory limit |

SvelteKit's Node server accepts only 512 KB by default, so `BODY_SIZE_LIMIT` must be raised. Each photo is sent in its own request, so one failure does not affect the others.

## Display Versions

| Version | Longest side | Use |
| --- | --- | --- |
| Small | 320 pixels | Lists and litter weigh-in |
| Medium | 960 pixels | Home and history |
| Large | 2048 pixels | Animal Page |

They are upright, use a standard color profile, and are saved as WebP. If preparation fails, the original is kept, the foster is told, and it can be retried.

## Location and Embedded Information

- The original is kept exactly as uploaded and may contain location data. **No page, download, email, or bot message ever uses the original.**
- Display versions are newly created without embedded information. `sharp` removes it by default. The code must not call the options that keep it.
- Only the date taken is read from the original, when the format allows it, and only to suggest the update's date. Location is not read, stored in the database, or logged.
- Originals are included in backups, so backups are encrypted.

## Showing a Photo

Photos are not public files. Each request goes through the application, which checks the session. Responses use `Cache-Control: private, no-cache`, so the browser must check with the application before reusing a photo. After sign-out, the application no longer returns it.

A photo is visible to every signed-in user. The adoption screen reminds the foster not to add photos that show an adopter or their home.

## Adjusting a Photo

"Adjust photo" lets a foster turn a photo in quarter turns, then move and zoom it inside a square. It is offered when a photo is chosen and later on any saved photo. It works by mouse, touch, or keyboard, and "Reset" returns to the whole photo.

- **No file changes.** The turn and the chosen area are saved as numbers beside the photo, so they can be redone at any time. Display versions stay the same and still contain no location data.
- **The chosen area is always shown whole,** whatever the shape of the place. Room that is left over shows more of the photo, then a soft, blurred backdrop.
- **Nothing is cropped automatically.** Until a foster chooses an area, the whole photo is the chosen area.
- On Home, the lead animal's name is below its photo, so it never covers the animal.
- Opening a photo shows all of it, turned as chosen.
- Each adjustment is recorded in the change history.

The photo is placed with SVG attributes because the security policy does not allow styles written into a page. No extra package is used. The browser loads all of an animal's photos at once instead of as they are scrolled into view, so review this if a photo history becomes long.

## HEIC Photos

Many iPhones save photos as HEIC, which the standard `sharp` package cannot read. Step 1 does not include a decoder.

- **Ask for JPEG.** The upload control lists JPEG first, then PNG and WebP, and leaves out HEIC. Safari on iPhone converts a HEIC photo when the accepted types are restricted and do not include HEIC. This is browser behavior, not a guarantee, so it is tested on the foster's phone.
- **If a HEIC file still arrives,** the original is kept and the rest of the update is saved. The foster sees: "Photo saved, but it can't be shown yet. To avoid this on an iPhone, open Settings, Camera, Formats, and choose Most Compatible."
- That setting affects only new photos.
- An animal's display photo is never one that cannot be shown.

A decoder could be added later. See [Reading HEIC](#reading-heic).

---

# Care Schedule Calculation

Due status is calculated when a page is opened. It is not stored, so it cannot become out of date. The calculation is one function that receives the animal, rules, reminders, entries, and current time. Step 4 will use the same function to send reminders.

## Rescue Rules

Each rule in settings has:

- A permanent identifier and label
- The metric that completes it, such as weight
- Species
- An age range in days, which is optional. The start is included and the end is not.
- A frequency, either a number of times a day or every so many days
- The date it takes effect

## Which Rule Applies

1. If the animal is not in care, nothing applies.
2. Keep rules for the animal's species that have taken effect. If species is unknown, no rule applies.
3. If a rule has an age range, keep it only if the birth date is known and the age today is within the range.
4. If more than one rule remains for the same metric, use the most frequent.

Step 1 cannot adjust a rule for one animal. A foster who wants more frequent care for an animal adds a [foster reminder](#foster-reminders). See [Rule Adjustments](#rule-adjustments) for what comes later.

## When Care Is Due

Settings define the organization's time zone and the start times for each frequency. For example, once a day could start at 05:00, and twice a day at 05:00 and 17:00. Each start time opens a **window** that lasts until the next one. A weight recorded at 01:00 therefore counts for the previous evening.

1. Find the latest entry for the metric, using when it happened.
2. The next due window is the following one, or the one that begins the required number of days later.
3. It is never earlier than the window in which the rule began to apply to this animal. A new animal, birth date, or rule therefore never starts out overdue.

| Current time | Status |
| --- | --- |
| Before the due window | Up to date, with the next due time |
| During the due window | Due |
| After the due window | Overdue, with the date of the last entry |

Several missed windows appear as one overdue item, not a growing list. Extra entries are welcome and do not cause an error.

## Example

The values below only illustrate the calculation. They are not care guidance.

Pepper is a made-up kitten. One rule asks for a weight every day, and another asks for twice a day at Pepper's age. The twice-a-day rule wins.

| Event | Result |
| --- | --- |
| Weighed Monday 18:10 | Counts for Monday evening. Next due window is Tuesday 05:00 to 17:00. |
| Tuesday 09:00 | Due |
| Tuesday 17:30 | Overdue |
| Weighed Tuesday 17:40 | Counts for Tuesday evening. Next due Wednesday at 05:00. |
| Pepper passes the end of the age range | The daily rule applies from that day. |

## Foster Reminders

- A foster reminder has a label and repeats every so many days or several times a day, or happens once.
- It can be linked to a metric and completed by an entry, or completed with a "Done" button.
- It uses the same windows as rescue rules.
- It is listed separately and never replaces, relaxes, or hides a rescue rule. One weight can complete both.

## Growth Rules

A growth rule sets a species, an age range, and an expected daily gain. It draws the target line and does not create due items or judgments about health. Settings cannot contain overlapping growth rules for the same species and age.

## Dates and Time

- Age is counted in calendar days in the organization's time zone.
- An estimated age is converted to an estimated birth date when entered, so the animal continues to age.
- Windows use local clock time, including when daylight saving time changes.

---

# Settings

Settings are in one YAML file outside the repository. It is mounted read-only and read at startup.

| Section | Contents |
| --- | --- |
| Organization | Name, branding, time zone, and the units people see |
| Health | Changes to the built-in metrics: order, labels, choices, urgent choices, accepted ranges, how different a weight must be before the form asks, and how many days without a weight break the chart line (14 unless changed) |
| Rescue rules | Care rules, growth rules, and window start times |
| Contacts | Roles or names, phone numbers, and which urgent choices use them |
| Photos | Size limits |
| Sessions | Time limits |
| Channels | Added in step 2: messages and recipients for Health and Adoption |

- The repository will hold an example with obvious placeholders, such as "Health contact" and "phone number here". Automated checks must reject an example that contains a real-looking phone number or email address.
- The application checks the whole file at startup and refuses to start if it is invalid, naming the setting without printing its value. A separate command checks a file before it is put in place.
- Every urgent choice must have a contact. A missing contact is an error, not a blank screen.
- Identifiers for metrics, choices, and rules are permanent. Labels can change. Something no longer used is retired, not deleted.
- Changes take effect after a restart. The application records when settings change and keeps a copy of the rules, but not the contacts.
- Passwords and client secrets are not settings. They are files in the server's private folder, each readable only by the services that need it.

---

# Change History

Every change to a record is saved with who made it, when, what changed, and the earlier value. The history is written in the same database transaction as the change, so neither can exist without the other.

- The application's database account can add change history but cannot edit or delete it.
- Correcting an update keeps the earlier version. An "Edited" label opens it.
- Moving an update is recorded for both animals, with who moved it and when. Its earlier versions stay with it.
- Removing an update hides it and records who removed it. It can be restored.
- Every change to a health issue is recorded, including its status, its links, and its removal. Its earlier versions can be opened.
- Care schedules and charts use the corrected values.
- Changes to adoption details have the same visibility as the details themselves. Others do not see them in the history.
- If a photo or detail must be erased for privacy, an operator uses a documented command. The history shows that something was erased, by whom, and why, but not its content. Backups that contain it expire on their normal schedule.

This is the first use of the planned Audit Service. It is a shared module that later capabilities can use.

---

# Security

| Risk | Protection |
| --- | --- |
| Someone who is not signed in opens a page or photo | The server refuses everything except sign-in, a basic health check, and the application's public files. New pages are private by default. |
| A signed-in person changes a record they should not | Permission checks in the services, with tests for every role |
| Another website submits a form | SvelteKit's origin check stays on, and `ORIGIN` is set to the public address |
| A harmful photo | Content checks, limits, separate processing, and generated file names |
| Harmful text in a note | Shown only as text, never as HTML, with a Content Security Policy |
| Private information kept by the browser | Private caching, and a service worker that stores only application files |
| Stolen session | Protected cookie, hashed storage, time limits, and the ability to end sessions |
| Too many requests | Limits on sign-in and uploads. The client address is trusted only from the known proxy. |
| A weakness in a library | Pinned versions, an advisory check before each build and every month, and regular updates |
| An exposed database | Private network, and separate accounts for the application, migrations, and backups |

- The container runs as an ordinary user with a read-only file system, except for photo storage and temporary files.
- Logs contain identifiers and outcomes. They do not contain notes, names, contacts, adoption details, tokens, or photos.
- Adoption fields reject text that looks like an email address or phone number and explain why. Automated checks cannot find every address, so the form also states the rule.
- Server storage should be encrypted, because originals and health notes are private.

---

# Backup and Restore Test

## Backup

The stack saves a copy into its own backups folder every night. The operator's existing backup tool then copies that folder elsewhere.

| Item | Method |
| --- | --- |
| Database | `pg_dump` in custom format, with a list of every table's row count and fingerprint from the same moment |
| Photos | New photo files are copied **after** the dump, and all of them are checked against the database |
| Settings | Copied with each dump |
| Passwords | Not in the copy. The migration step sets new ones for every account. |

- Copying photos after the database means every photo listed in the backup has a file. Stored files are never changed, only added.
- A copy of the live database folder is not a substitute for the dump.
- A failed dump never replaces a good one, and the backup service then becomes unhealthy, which alerts the operator.
- The backup account can read everything and change nothing.
- The stack keeps 14 nights. The existing backup tool keeps the longer history, encrypts it, and its key is also kept somewhere other than the server.
- **An off-site copy is required before anyone other than the first foster relies on Foster Care.** Until then, losing the server and its backup together would lose the record.

Targets:

- Lose no more than one day of records.
- Restore within one day.
- Keep 7 daily, 4 weekly, and 6 monthly backups.
- Alert the operator if a backup fails or is more than 36 hours old.

PostgreSQL's documentation advises that `pg_dump` is generally not the right choice for regular backups of production databases, except in simple cases. One small database with a one-day target is treated as a simple case. Review this before more fosters join, when continuous archiving may be better.

## Restore Test

**A restore succeeded on the server on 2026-12-31. All tables and photos matched.** Repeat the test every three months and before a major database upgrade.

One command does steps 1 to 4 and reports the result:

1. Start a separate temporary database that nothing else can reach.
2. Restore the newest dump into it, and copy the backed-up photos beside it.
3. Compare every table's row count and fingerprint with those saved at backup time.
4. Check that every photo record has a file with a matching checksum, then remove the temporary copy.
5. Record the date and any problems privately.

It never connects to the real database or changes the real photos. It proves that the backup is whole, not that the application runs on it, so practice a full recovery as well before others rely on Foster Care.

---

# Error Handling

Messages say what happened, whether anything was saved, and what to do next. They include a reference code that an operator can find in the logs.

| Situation | What the foster sees | What the system does |
| --- | --- | --- |
| No connection while saving | "Not saved. Your entries are still here." and a retry button | Uses the same form key, so a retry cannot save twice |
| Urgent choice cannot be saved | The message to call, plus a notice that it was not saved | Offers to retry |
| Session expired | A request to sign in, with a warning before entries would be lost | Returns to the same page |
| A number looks like a typing error | "Is this right?" with the last value, and a choice to change it or save it | Saves it if the foster says so |
| Photo too large or unsupported | The limit or accepted types | Keeps the rest of the update |
| Photo cannot be prepared | "Photo saved, but it can't be shown yet." | Keeps the original and allows a retry |
| HEIC photo arrives | The same message, with the phone setting that avoids it | Keeps the original |
| Some litter weights fail | A result for each animal | Keeps the ones that succeeded |
| Someone else changed the record first | "Not saved. Someone else changed this. Copy anything you need, then reload." Entries stay on screen until then. | Refuses the save, so neither change is lost silently |
| Not allowed | A plain explanation | Records the attempt without private details |
| Sign-in service unavailable | "Sign-in isn't available right now." | Existing sessions continue |
| Database unavailable | "Foster Care isn't available right now." | Health check fails and the operator is alerted |
| Storage nearly full | Nothing at first | Alerts the operator early. If full, refuses photos but still saves other updates. |

A cleanup job reports photo files that still have no database record after 24 hours. It removes only unfinished uploads and never deletes a saved photo. Photos waiting to be prepared are picked up again after a restart.

---

# Testing Approach

| Type | Covers |
| --- | --- |
| Unit tests | Care schedules, ages, unit conversion, weight changes, and settings checks |
| Database tests | Migrations, constraints, and change history, against a real PostgreSQL test database |
| Permission tests | Every action in the [permission table](#permissions), for every role and for someone not signed in |
| Photo tests | Each displayable format, rotation, damaged and oversized files, HEIC files kept without a display version, and proof that no display version contains location data |
| Browser tests | The main tasks on phone and desktop sizes, in light and dark modes |
| Layout tests | The [no-scrolling rule](#desktop-layout) at all three sizes, with four open issues and every metric filled in, nothing floating over content, and nothing overflowing on a tall screen |
| Accessibility | Automated checks, plus keyboard and screen reader use by a person |
| Restore test | The steps above |
| Foster review | The foster completes real tasks on their own phone |

Schedule tests must include both daylight saving changes, window boundaries, estimated and unknown ages, matching rules, backdated entries, and corrected entries.

Test sign-in from the installed home screen app on an iPhone and an Android phone in piece 1b. Moving between the application and the sign-in page can behave differently there than in a browser. At the same time, confirm on the foster's phone that photos arrive as JPEG, both from the camera and from the photo library.

Tests use made-up animals and photos created for testing. Real records, photos, and contact details are never used.

---

# Build and Deployment

The server builds the image from a commit, through its deployment tool, Komodo. Nothing is built or fully tested on a development computer.

1. An operator chooses a reviewed commit. Komodo makes a clean copy of it on the server.
2. The image is built in stages. All tests, the type check, and the advisory check run inside the build, with a real PostgreSQL and a real browser.
3. The last stage needs the results of the test stages. **If anything fails, there is no image, so nothing can be released.** The running version is not touched.
4. The finished image contains no development tools, settings, or secrets. Its tag is the commit.
5. The Docker Compose repository names that tag in a separate, approved change. The tag is never downloaded, only built on this server.

**No registry.** There is one server, so the image stays on it. Any version can be built again from its commit. Add a registry when a second server needs the image.

**The stack**

| Service | Purpose |
| --- | --- |
| Prepare | Runs once at each start. Creates private folders and any missing passwords. It is the only step that runs as root, and it has no network. |
| Database | PostgreSQL 18, reachable only inside the stack |
| Migrate | Runs once at each start. Updates accounts, applies migrations, and imports a moved record if the database is empty. |
| Application | Starts only after the migration succeeds |
| Backup | Saves a nightly copy. It reports itself as unhealthy if there is no good copy from the last 36 hours. |

- Nobody invents or copies a database password. Only the sign-in client ID and secret come from outside. They come from the application's entry in Authentik and are entered in the Komodo stack. The prepare step saves the secret as a private file that only the application can read. Neither value is in this repository or the Docker Compose repository.
- All data and passwords are in the stack's private folder. The application can read only its own password and the client secret.
- The application's file system is read-only, except for photos and temporary files.

**Permission to build.** Komodo reaches Docker through a restricted proxy. Docker's current builder needs two routes, `/grpc` and `/session`, that such a proxy blocks unless they are turned on.

**No automatic image updates.** Every service in the stack is excluded from automatic image updates. The operator updates them deliberately, after a backup, and reviews available updates every month so that security fixes are not missed.

**Going back.** Name the earlier tag. From piece 3 on, a version starts with a database that a newer version has updated only if:

- Every migration it knows is present and unchanged.
- Every newer migration only added something. This is worked out when a migration is applied, and it is recorded in the database. Anything that is not clearly an addition counts as a change.

Two limits apply:

- The version before piece 3 has a stricter check, so it can't start after piece 3 has updated the database. Going back that far means restoring the backup from just before that release.
- An earlier version refuses a settings file with sections or settings it doesn't know. Add a new one only after the version that knows it is running, and remove it before going back. Piece 4a adds `breakAfterDays` under weight.

The Docker Compose repository remains the only way to deploy. The public address is set when the application starts, so another organization can use the same image. It is not recorded in this repository.

---

## Moving the Local Record to the Server

The foster began using the local copy for real animals on 2026-12-31. **Those animals, photos, and their history move to the server in piece 1b. They are not entered again.** The server now holds the real record, so migrations may only add to it.

1. One command on the foster's computer saves a dated copy and packs people, animals, photos, history, and settings into one file. Identifiers, dates, and history stay the same.
2. The operator copies the file into the stack's private folder.
3. At the first start, the migration step imports it, only if the database is empty. It compares every table and photo with totals recorded in the file. If anything differs, the database stays empty and the application does not start.
4. Use only the server from then on. Keep the local copy until a server backup has been restored successfully and the foster agrees.

The test sign-in and local sessions are not moved. Instead, **the first account to sign in on the server is connected to the foster's existing person, once.** This is safe only because the sign-in service allows nobody else to use the application, so that rule must be in place first. It is recorded in the change history. Everyone after that is connected with a reference code.

The local database and photos are kept in the operator's private folder, outside the repository. Each local start saves a dated copy there and keeps the last 10. Nothing deletes local records automatically.

---

# Build Order

Pieces 1a and 2 were built on a developer's computer, and piece 1b then put both on the server. Piece 3 followed, and all four are released and running on the server as of 2026-12-31. Piece 4a is built on a branch and not yet tested or deployed. From piece 3 on, each piece is deployed and usable before the next begins. The foster reviews finished pages on a phone as they are built.

| Piece | Result |
| --- | --- |
| 1a. Local foundation | The application runs locally with sign-in, database, settings, tests, and an empty Home. Change history is part of the database. |
| 2. Animals and photos | The foster can add animals and photos and see Home and a basic Animal Page. **First real use**, on the foster's own computer. |
| 1b. Deployed foundation | The application is deployed at its own address and backed up, and a restore has succeeded. The local record is moved, and the foster can sign in on a phone. |
| 3. Updates | Weight, health metrics, notes, history, corrections, moves to the right animal, questions about typing errors, and urgent choices |
| 4a. Issues, desktop, and chart | Health issues, the desktop layout, and the weight chart with changes over time |
| 4b. Litter weigh-in | One screen to weigh a whole litter |
| 5. Care status | Status changes, past animals, Remembered, and adoption details |
| 6. Care schedules | Rescue rules, foster reminders, and the growth line |
| 7. Finish | Home screen installation, accessibility review, and changes from the foster's use |

The restore test is repeated after piece 5, when every kind of record except schedules exists.

---

# How Step 1 Supports Later Steps

This section is an outline. Each step needs its own design before it is built.

| Step | Already in place after step 1 | Still to design |
| --- | --- | --- |
| 2. Requests by email | Animals, people without sign-in, roles, permissions, photos without location data, change history, and settings | Channel and Request tables, message content, and delivery |
| 3. Email replies | People matched by email within a Request, and saved history | Confirming the sender, matching replies, handling unclear ones, and [rule adjustments](#rule-adjustments) for when the Health Director joins |
| 4. Messaging bot | The same services for saving updates and photos, and the same schedule calculation | Linking a messaging account to a person, and choosing which reminders to send |

**Health issues and Requests.** A Health Request is a conversation with other people. A health issue is the foster's own record. In step 2, a Request can be linked to an issue through a new table that belongs to Foster Care, so Channels and Requests stay shared and know nothing about issues. An issue can have several Requests, or none. Each keeps its own status: resolving one doesn't resolve the other. Nothing in an issue is sent to anyone until the foster raises a Request and sees what it will include. Existing tables don't need to change.

**Delivery pattern.** The application saves a Request and a "to be delivered" record in one transaction. It then hands the message to n8n over a private, authenticated connection. n8n sends it and reports the result, which the application records. n8n does not read or write the platform database and makes no decisions about recipients or permissions. A failed delivery never removes the Request.

**Channels.** Health and Adoption use the same tables and code. Only their settings differ. Adoption details are not available to the code that prepares messages.

**People.** Adding someone by name and email creates a person with no role and no sign-in. If the email address is already listed, the existing person is used.

**Photos in email.** Recipients have no sign-in, so they cannot open links to photos. Display versions, which contain no location data, would be attached instead.

---

# Later

These parts are not in step 1.

## Reading HEIC

If HEIC files still arrive often, add `libheif-js` to convert them before `sharp` prepares the display versions. Originals already saved can then be shown.

The libheif project reports 89 security advisories from January to October 2026 and says it is maintained by one person. A decoder would therefore:

- Run in a separate process with time and memory limits, and without database credentials or secrets
- Have a pinned version, prompt updates, and a setting to turn it off
- Be tested for photo orientation with real phone files
- Need its licensing position confirmed before the image is distributed publicly, because HEIC uses patented compression

## Rule Adjustments

The Health Director or an Administrator will be able to adjust a rescue rule for one animal when the Health Director joins, after step 3.

- An adjustment changes the frequency or pauses the rule, and it requires a reason. The change history keeps the reason.
- It changes only the rule it names. If another matching rule is more frequent, that rule still applies, and the screen says so before saving.
- The Animal Page labels an adjusted rule.
- It needs one new table and one more step in the schedule calculation. Existing records do not change.

## Automated Builds

An approved commit would trigger the same build without an operator starting it. Deployment would still be a separate, approved change. This needs approval for a build service.

---

# Decisions and Open Items

## Decided on 2026-12-30

| Question | Decision |
| --- | --- |
| How do Foster Care and Laundry share the platform address? | Foster Care has its own address on the same domain, and Laundry stays where it is. This keeps their sessions and stored files apart. The address is not recorded in this repository. |
| Is video included? | Not in step 1. Decide right after Requests by email work. Start from one clip for each update, 30 seconds and 100 MB, converted to 720p in a separate process. |
| How is the image built and deployed? | On the server, from a commit, with every test inside the build. Changed on 2026-12-31 from a build by hand with a registry. See [Build and Deployment](#build-and-deployment). |
| Who adjusts a rescue rule before the Health Director joins? | Nobody. A foster can add a more frequent reminder. |
| Who can edit a record and see adoption details after a transfer to another foster? | The new foster takes over both. Administrators keep their access, and the Health Director can still edit. The earlier foster can view the record, but not adoption details. |
| How long are records and original photos kept? | Until the organization sets a policy. Storage is reviewed every three months. |
| When does the existing Document Service implementation, which supports Observation documents, join the shared module? | They stay separate for now, with the same responsibilities. Decide when a second capability needs the module. |

## Still Needed

| Item | From | Needed before |
| --- | --- | --- |
| Urgent choices and contacts, confirmed in writing. Until then no choice is marked urgent. | The Health Director and an Administrator | Marking any choice as urgent |
| A comparison of the stool choices with the organization's foster guide | The foster | Relying on the choices |
| Rescue rules and growth targets, confirmed in writing. Until then there are no rules, not guessed ones. | The Health Director and an Administrator | Piece 6 |
| A check that the daily windows suit the foster: 05:00 once a day, and 05:00 and 17:00 twice a day | The foster | Piece 6 |
| Written steps for a full recovery from a backup, tried once | The operator | Anyone other than the first foster relies on Foster Care |
| An off-site backup copy | The operator | Anyone other than the first foster relies on Foster Care |

---

# Sources

Official documentation checked on 2026-12-30. No package was installed or tested.

**SvelteKit and Node.js**

- [Migrating to SvelteKit 3](https://svelte.dev/docs/kit/migrating-to-sveltekit-3): version requirements and changes
- [Node servers](https://svelte.dev/docs/kit/adapter-node): `ORIGIN`, `BODY_SIZE_LIMIT`, proxy headers, and shutdown
- [Auth](https://svelte.dev/docs/kit/auth), [Hooks](https://svelte.dev/docs/kit/hooks), and [Server-only modules](https://svelte.dev/docs/kit/server-only-modules)
- [Form actions](https://svelte.dev/docs/kit/form-actions) and [Remote functions](https://svelte.dev/docs/kit/remote-functions)
- [Environment variables](https://svelte.dev/docs/kit/environment-variables) and [Configuration](https://svelte.dev/docs/kit/@sveltejs-kit-vite)
- [Service workers](https://svelte.dev/docs/kit/service-workers)
- [Node.js release schedule](https://github.com/nodejs/Release)

**Sign-in**

- [OpenID Connect Core 1.0](https://openid.net/specs/openid-connect-core-1_0.html)
- [RFC 9700, Best Current Practice for OAuth 2.0 Security](https://www.rfc-editor.org/rfc/rfc9700)
- [Authentik OAuth 2.0 provider](https://docs.goauthentik.io/add-secure-apps/providers/oauth2/)
- [openid-client](https://github.com/panva/openid-client)
- [OWASP Session Management Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html)

**Photos**

- [sharp installation](https://sharp.pixelplumbing.com/install/) and [output options](https://sharp.pixelplumbing.com/api-output/): supported formats, HEIC limits, and removal of embedded information
- [WebKit change 267277](https://bugs.webkit.org/show_bug.cgi?id=267277): when an iPhone converts HEIC to JPEG for upload
- [Apple: HEIF and HEVC media](https://support.apple.com/en-us/116944): the camera format setting
- [libheif](https://github.com/strukturag/libheif) and [libheif-js](https://github.com/catdad-experiments/libheif-js): project status and security limits, for [Reading HEIC](#reading-heic) later
- [OWASP File Upload Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/File_Upload_Cheat_Sheet.html)

**Data, deployment, and experience**

- [PostgreSQL versions](https://www.postgresql.org/support/versioning/) and [pg_dump](https://www.postgresql.org/docs/current/app-pgdump.html)
- [OCI Distribution Specification](https://github.com/opencontainers/distribution-spec/blob/main/spec.md): storing images and retrieving them by digest
- [Docker Compose secrets](https://docs.docker.com/compose/how-tos/use-secrets/) and [Docker build practices](https://docs.docker.com/build/building/best-practices/)
- [Making web apps installable](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Guides/Making_PWAs_installable)
- [WCAG 2.2 quick reference](https://www.w3.org/WAI/WCAG22/quickref/)

---

# Related Documents

- [Foster Care capability](../capabilities/foster-care.md)
- [Foster Care backlog item](../../backlog/002-foster-care.md)
- [Architecture](../architecture.md) and [Glossary](../glossary.md)
- [ADR-005 — Reusable Document Service](../adr/005-reusable-document-service.md)
- [ADR-006 — Platform-Owned Business Information](../adr/006-platform-owned-business-information.md)
- [ADR-007 — Platform Animal Identity](../adr/007-platform-animal-identity.md)
- [ADR-008 — Platform-Wide People and Roles](../adr/008-platform-people-and-roles.md)
- [ADR-009 — Separate Deployment for Each Organization](../adr/009-separate-deployment-per-organization.md)
- [ADR-010 — Shared Channels and Requests](../adr/010-shared-channels-and-requests.md)
- [ADR-011 — Platform Record with Replaceable Delivery](../adr/011-platform-record-and-replaceable-delivery.md)
