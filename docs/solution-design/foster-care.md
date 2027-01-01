# Foster Care Solution Design

## Purpose

Describe how step 1 of [Foster Care](../capabilities/foster-care.md) Version 1 will be built: the web experience and animal record. Steps 2 to 4 are outlined only enough to show that step 1 supports them.

The capability document is authoritative for business rules. This document covers how those rules are implemented.

## Status

Approved for step 1 on 2026-12-30. Pieces 1a, 2, 1b, 3, 4a, and 4c are released and running on the server as of 2027-01-01: the foundation, animals and photos, the server version, updates, health issues with the desktop layout and weight chart, and the redesign. All tests run in the server's image build. The server runs the two-container version, confirmed by the owner on 2027-01-01.

[Intake](#intake), piece 4d, is built but not released. Its design was approved on 2027-01-01. Steps 2 to 4 each need their own approved design.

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
- [Intake](#intake)
- [Care Schedule Calculation](#care-schedule-calculation)
- [Settings](#settings)
- [Change History](#change-history)
- [Security](#security)
- [Backup and Recovery](#backup-and-recovery)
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
| Intake assistant | Optional. One n8n workflow and a local model turn a description into a draft. The application checks it, and a person saves it. |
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
- Intake is part of Foster Care from piece 4d. It doesn't use Pawlytics, and it replaces the earlier spreadsheet, chat page, and form.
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
        Assistant["Intake assistant workflow<br/>n8n, piece 4d"]
        Model["Local model<br/>piece 4d"]
        Delivery["Delivery workflows<br/>n8n, steps 2 to 4"]
    end

    Backup[("Encrypted backups<br/>existing backup tool,<br/>outside the stack")]
    Providers["Email and messaging providers<br/>steps 2 to 4"]

    Foster -->|"HTTPS"| Proxy
    Foster -->|"Signs in"| Identity
    Proxy -->|"Private network"| App
    App -->|"OpenID Connect"| Identity
    App -->|"SQL"| Database
    App -->|"Reads and writes files"| Photos
    Settings -->|"Read at startup"| App
    Database -->|"Copies files"| Backup
    Photos -->|"Copies files"| Backup
    App -.->|"Description"| Assistant
    Assistant -.->|"Draft only"| App
    Assistant -.->|"Prompt"| Model
    App -.->|"Messages to deliver"| Delivery
    Delivery -.->|"Results and replies"| App
    Delivery -.->|"Sends and receives"| Providers
```

**Notes**

- Dotted lines are not running yet. The intake assistant belongs to step 1, piece 4d. It is built but not released, and it is optional. Delivery belongs to steps 2 to 4 and is not built.
- The proxy handles HTTPS and routing. It does not sign people in to Foster Care or supply identity.
- The application and database have no public ports. Inside the stack, only the application can reach the database and photo storage. The operator's backup tool copies the files on the server.
- Laundry is not shown because step 1 does not connect to it. It keeps its current address.

**References:** [Architecture](../architecture.md), [Diagram Standards](../diagram-standards.md)

---

# Application Structure

It is one application, but the code keeps the architecture's layers apart.

| Part | Layer | Responsibility |
| --- | --- | --- |
| Pages and forms | Experience | Show information and collect input. No business rules. |
| Foster Care services | Business Services | Updates, intake, assignment, care status, adoption details, schedules, and permission checks |
| Shared modules | Platform Services | Animals, people, documents, settings, and change history |
| Assistant connection | AI Orchestration | Added in piece 4d. Sends a description and returns a checked draft. It can't save anything. |
| Delivery connection | Integration Services | Added in step 2 |

- Pages call Foster Care services, which call shared modules. Shared modules never call Foster Care.
- Photos go through a Document Service module, as [ADR-005](../adr/005-reusable-document-service.md) requires. It checks, stores, and retrieves files. Foster Care decides who may see them.
- Server-only code lives in `server` directories, which SvelteKit prevents from reaching the browser.
- Pages use SvelteKit form actions and server `load` functions. SvelteKit's newer remote functions are still marked experimental. Keeping rules in services makes a later change small.
- The database is reached through the `pg` library with parameterized SQL and numbered SQL migration files.

---

# Screens

The designs are mobile first. The owner approved a mockup of the redesign, piece 4c, on 2027-01-01. It replaces the earlier cream and rust look and the earlier desktop layouts of Home and the Animal Page. The mockup is private because it shows real animals. The finished pages are reviewed on a phone as they are built. All animals and values below are made up.

## Page Frame

Every page has the same top bar.

- **Name:** "Foster Care", with the organization's name beneath it.
- **Main navigation:** Animals and Intake. Intake appears only for people who may [add an intake](#permissions).
- **Account menu:** a round button with the person's initial. It holds Appearance (Auto, Light, or Dark) and "Sign out", which move here from the footer. The footer is removed if nothing is left in it.

The menu works with a keyboard. It closes with Escape or a click outside, and returns focus to its button. Without scripts, a person can still open it and sign out, and the page follows the device's light or dark mode.

The sign-in page shows the bar without links or the account button.

Content is centered and at most 1800 pixels wide. Forms and lines of text are narrower, so they stay easy to read.

## Home

The title is "Your fosters".

```text
+--------------------------------------------------------------------------------+
| Foster Care      Animals  Intake                                          ( F )|
| Organization                                                                   |
+--------------------------------------------------------------------------------+
| Your fosters                                                    [ Add animal ] |
|                                                                                |
| +---------+---------------------------------------------+  Recent activity     |
| |         | Biscuit   (Nose injury, open)               |  Biscuit ate well    |
| |  photo  | Last weight    Change          Latest update|  Today, 8:10 AM      |
| | 200 px  | 2 lb 0.1 oz    +1.5 oz, 3 days Today        |  ------------------  |
| |         | [ Add update ] [ Add photo ]                |  Pepper has a photo  |
| +---------+---------------------------------------------+  Yesterday           |
| | Pepper ...                                            |                      |
| +-------------------------------------------------------+                      |
|                                                                                |
| With other fosters                                                             |
| photo  Name      Last weight    Change    Latest update    Open issues         |
+--------------------------------------------------------------------------------+
```

- **Cards:** each of the person's own animals is a wide card with a photo, name, open issues, last weight, change, latest update, and labeled "Add update" and "Add photo" buttons. The photo and name open the animal's page.
- **Many animals:** with more than 8 of their own, a person sees the compact table instead. Animals with other fosters always use the compact table.
- **Order:** animals with the newest photo come first, as before.
- **Recent activity:** on wide screens, the 8 newest updates and photos from the person's own animals. It is read from existing records, and nothing new is stored.
- **On a phone,** cards stack with the photo on top, and Recent activity is not shown.
- Nothing suggests that something is missing. An animal with no weight says "None yet".
- Open issues are shown in words, not only color.
- An animal without a photo has a simple placeholder.

- **Needs a foster:** an Administrator sees these animals first. See [Assigning a Foster](#assigning-a-foster).

Later pieces add to this page: "Weigh litter" in piece 4b, rows for past animals and a quiet link to Remembered in piece 5, and a short status such as "Weight due" in piece 6.

**Which photo is shown.** The first that applies:

1. The pinned photo
2. The newest photo that is not attached to a health issue or its check-ins
3. The newest photo of any kind

A photo of an injury therefore doesn't become an animal's picture on its own, but it can still be pinned. A resolved issue counts as a health issue, and a removed one doesn't. Photos that can't be shown are skipped. This is worked out when the page is opened, so linking an update to an issue later also changes it. Nothing new is stored.

## Animal Page

Wide screens have three columns: who the animal is, measurements with photos below them, and history.

```text
+--------------------------------------------------------------------------------+
| < Animals                                                                      |
| Biscuit  Edit        [ Add photo ] [ Report a health issue ] [ Add update ]    |
+----------------+----------------------------------------+----------------------+
| +------------+ | OPEN HEALTH ISSUES                     | HISTORY [Everything] |
| |            | | Nose injury, open    Checked yesterday |  Today, 8:10 AM      |
| |   photo    | | Sneezing, watching   Checked today     |  Ate well, playful   |
| |            | +----------------------------------------+  ------------------  |
| |            | | TODAY                          8:10 AM |  Yesterday           |
| +------------+ | +------------+ +------------+          |  Soft stool          |
| "Falls asleep  | | Eating     | | Energy     |          |                      |
|  in the bowl"  | | Ate well   | | Playful    |          |                      |
| Age   9 weeks  | +------------+ +------------+          |                      |
|       (est.)   | Not logged yet                         |                      |
| Sex   Female   | [ Stool: Soft, yesterday ] [ Urine ]   |                      |
|                | [ Temperature ] [ Ears ] ...           |                      |
| LITTERMATES    +----------------------------------------+                      |
| ( ) Pepper     | WEIGHT 2 lb 0.1 oz  [ chart ] [ Log ]  |                      |
|                +----------------------------------------+                      |
|                | PHOTOS                                 |                      |
|                | +--------+ +--------+ +--------+       |                      |
|                | |        | |        | |  Add   |       |                      |
|                | +--------+ +--------+ +--------+       |                      |
+----------------+----------------------------------------+----------------------+
```

1. **Header:** a way back to Animals, the name, Edit, "Add photo", "Report a health issue", and "Add update" as the main action.
2. **Who the animal is:** photo, the optional personal line, age, sex, color, litter, and littermates. If the age is unknown, the page suggests adding an estimate.
3. **Open health issues:** first, in their own panel above Today, when there are any. When there are none, a small "None open" panel goes below Weight. Measurements never appear under a "Health issues" heading. See [Health Issues](#health-issues).
4. **Today:** every result recorded today, in the organization's time zone. Weight has its own panel below and isn't repeated here. If a metric was recorded more than once, the latest is shown.
5. **Not logged yet:** one button for each remaining metric. It opens the update form at that metric. When there is an older result, the button includes it and its date, such as "Stool: Soft, yesterday". **The last known value is never hidden.** Every metric is visible, with no "More".
6. **Weight:** latest value, change, chart, and "Log weight". With no weights, one short line takes the place of the chart.
7. **Photos:** a grid below Weight and any "None open" panel, newest first, with an "Add" tile.
8. **History:** a plain list by date, filtered with one select list. Without scripts, the list is a small form with a button. It has no likes, comments, or feed features.

Someone who can't change the animal sees the same information without the buttons. Under "Not logged yet", they see plain text, and metrics that were never recorded say "Not recorded".

The care schedule is added in piece 6, between Today and Weight. "Ask for help" is added in step 2 and is not shown as a disabled button before then.

**On a phone,** everything is in one column in this order: photo and identity, open issues, Today, weight, photos, and history. "Add update" and "Add photo" stay within reach at the bottom of the screen.

## Desktop Layout

| Width | Animal Page | Home |
| --- | --- | --- |
| Below 700 pixels | One column | Cards stacked, photo on top |
| 700 to 1180 pixels | Two columns, with history below | Wide cards |
| Above 1180 pixels | Three columns | Wide cards with Recent activity |

- **The no-scrolling rule:** on a 1920x1080 screen, open issues, today's results, the last known value of every other metric, and weight with its chart are visible without scrolling. It holds for up to four open issues. More issues are still listed, but may push the rest down. There is one exception, at the smallest size below.
- A browser's own bars take part of the screen, and Windows often enlarges everything to 125%. The rule is therefore tested with page areas of 1920x900, 1536x730, and 3440x1300.
- **The smallest size is the hardest,** because "More" is gone and all metrics are now included. Below 800 pixels of height, wide screens use tighter spacing, narrower side columns, two issues to a row, and four metrics to a row. Text stays at least 16 pixels. The rule is strict at 1920x900 and 3440x1300.
- **One exception, at 1536x730 only:** if everything still doesn't fit after the tighter layout, the weight chart may fall below the visible area. Open issues, today's results, the last known values, and the latest weight must still be visible without scrolling.
- **Very wide screens** keep the same three columns within the 1800 pixel limit. This replaces the earlier full-width rule and the fourth column.
- **Tall screens**, such as one turned on its side, are tested with a page area of 1440x2400, where nothing may overflow or be cut off.
- Nothing floats over the content.
- The keyboard and a screen reader follow the columns from left to right: identity, measurements with photos, and then history.

## Metrics

| Shown first | Under "More" |
| --- | --- |
| Weight, eating, stool, urine, eyes and nose, energy, temperature | Skin and coat, ears, mouth and gums, belly, vomiting, medication |

- These groups are for the [update form](#entry-form). The Animal Page shows every metric, without "More". A button there opens the form at its metric, even when it is under "More".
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
| Add animal | Needs only a name or temporary label. Species, birth date, litter, and photo are optional. From piece 4d, an Administrator can choose "No one yet" as the foster. |
| Intake | See [Intake](#intake) |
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
- Light and dark modes follow the device. The account menu has a choice to override.
- Due, overdue, and urgent use words and icons, not color alone.
- Buttons are at least 44 pixels high and large enough to use with one hand. Everything works with a keyboard and screen reader.
- Text can be enlarged without losing content, and motion respects the device's setting.
- The foster can add a short description to a photo. Otherwise, the animal's name and date are used.

**Colors**

| Use | Light | Dark |
| --- | --- | --- |
| Background | `#eef1f6` | `#121a2d` |
| Surface | `#ffffff` | `#1c2740` |
| Text | `#1b2745` | `#edf1fa` |
| Soft text | `#56617c` | `#aab6d1` |
| Thin lines | `#d5dbe7` | `#32405f` |
| Control borders | `#73809d` | `#7686aa` |
| Main action | `#22386b` | `#a9c0f5` |
| Text on main action | `#ffffff` | `#101a33` |
| Health issue text | `#8c2f5b` | `#f3a3c6` |
| Health issue background | `#fae9f1` | `#43233a` |
| Reassuring text | `#1f6b4d` | `#8fd6b4` |
| Reassuring background | `#e2f3ea` | `#1c3d37` |
| Filled in by the assistant (piece 4d) | `#e3ebfb` | `#2b3b64` |
| Top bar | `#22386b` | `#0d1424` |
| Soft text on top bar | `#c5d0ea` | `#c5d0ea` |

By calculation, text in these pairs has a contrast of at least 5 to 1, and control borders have at least 3 to 1. Both meet the target.

- **Plum is only for health issues.** An urgent choice keeps its icon and words.
- **Green is only for a recorded choice that is clearly ordinary:** Ate well; Playful; Normal; eyes and nose Clear; stool Firm; Usual amount; Looks healthy; ears Clean; gums Pink; belly Soft; vomiting None. Every other result, including weight, temperature, and medication, uses the plain surface. An ordinary choice recorded together with another one is also plain, and so is a choice that the organization marked urgent or added itself.
- The ordinary choices are marked once, in the metric definitions. Green describes what was recorded. It is not a judgment that the animal is well, and the words always show.

**Type and shape**

- Headings use Bricolage Grotesque, and text uses Atkinson Hyperlegible Next. The application serves both itself, with their license notices. Fonts are never loaded from another site. The device's own fonts are the fallback.
- Cards have 14 pixel corners. Buttons and fields have 8 pixel corners. Borders are thin, and cards have no shadows.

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
    PERSON ||--o{ INTAKE_REPORT : records
    INTAKE_REPORT ||--|{ INTAKE_ANIMAL : lists
    ANIMAL ||--o| INTAKE_ANIMAL : "may come from"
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
    FOSTER_ASSIGNMENT {
        uuid id PK
        uuid animal_id FK
        uuid person_id FK
        timestamptz started_at
        timestamptz ended_at "optional"
    }
    INTAKE_REPORT {
        uuid id PK
        uuid recorded_by FK
        uuid request_key UK
        timestamptz recorded_at
        text found_where "optional"
        text found_when "optional, in their words"
        date found_on "optional"
        text notes "optional"
        text description "optional"
    }
    INTAKE_ANIMAL {
        uuid animal_id PK
        uuid intake_id FK
        integer position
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
- `INTAKE_REPORT` and `INTAKE_ANIMAL` are added in piece 4d.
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
- **Assignment** has start and end dates. An animal has at most one current foster, and from piece 4d it can have none. Earlier assignments are kept.
- **An intake report** keeps who recorded it and when, and what was reported about the whole intake. Animal details are kept only on the animals and their first updates. An animal comes from at most one report. The request key means that a repeated save adds nothing and opens the saved report.
- **Adoption details** are in their own table so that ordinary animal queries cannot return them by accident.
- **The database enforces** what it can: valid statuses, one current assignment, one pinned photo, and no repeated saves of the same form.

---

# Permissions

Every server action checks permission in the Foster Care services. Hiding a button is a convenience, not a control.

| Action | Animal's foster | Another foster | Health Director | Administrator |
| --- | --- | --- | --- | --- |
| View any animal's record and photos | Yes | Yes | Yes | Yes |
| View intake reports | Yes | Yes | Yes | Yes |
| View adoption details about people | Yes | No | No | Yes |
| Change adoption details | Yes | No | No | Yes |
| Add or correct updates and photos | Yes | No | Yes | Yes |
| Add or change a health issue, its status, and its links | Yes | No | Yes | Yes |
| Move an update to another animal | If they can edit both | No | Yes | Yes |
| Change identity, litter, or care status | Yes | No | Yes | Yes |
| Add or change foster reminders | Yes | No | No | No |
| Adjust a rescue rule for one animal ([later](#rule-adjustments)) | No | No | Yes | Yes |
| Change rescue rules | No | No | No | In settings |
| Assign a foster, or move an animal to a different one | No | No | No | Yes |
| Manage people and roles | No | No | No | Yes |

- Any foster can add an animal and becomes its assigned foster. An Administrator can also add one and assign it.
- **Intake (piece 4d):** fosters and Administrators can add an intake and use the assistant. The Health Director can only if they also hold one of those roles. Only an Administrator can choose who fosters the animals.
- **An animal without a foster** can be viewed by everyone signed in and changed only by the Health Director or an Administrator. Only an Administrator can see or change its adoption details.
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
- **The photo fills its frame,** with no bars or blurred sides, on Home, on the Animal Page, and in photo tiles. This changes in piece 4c. The chosen area is centered in the frame. Where the frame has another shape, it shows more of the photo around the area, and trims the area only if the photo has no more to show.
- Until a foster chooses an area, the frame shows the middle of the photo, so its edges may be trimmed. "Adjust photo" changes what is shown.
- Opening a photo always shows all of it, turned as chosen.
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

# Intake

**Status:** Approved on 2027-01-01 as piece 4d. It is built but not released. The decisions behind it are in [ADR-012](../adr/012-intake-in-the-platform.md).

An intake records where and when animals were found and what each one was like. Saving it creates the animals.

## Intake Screens

**New intake.** "Describe what you found" is on the left, and the report is on the right. On a phone, the description comes first.

| Part | Fields |
| --- | --- |
| Report | Where, when in the person's own words, an optional exact date, and general notes |
| Each animal | Name, species, age, sex, breed, color or markings, condition, behavior, notes, and photos |
| Foster | "Who will foster them?", only for an Administrator |

- **Who added it** is the signed-in person, taken from their account. It is shown on the report and can't be typed or changed.
- **No details about anyone else.** There are no fields for another person's name or contact details. Beside the description and the other text fields, the form says: "Please don't include another person's name, phone number, email, or home address."
- **Nothing is required except one animal.** An animal with every field blank can be saved and gets a label.
- Animals can be added and removed, up to 20 in one report. Adding and removing also work without scripts.
- Photos use the existing picker and [photo handling](#photo-handling). They are sent after the report is saved, one at a time, so a failed photo never loses the report. Without scripts, photos are added later from the animals' pages.
- A foster doesn't see the foster choice. The server ignores it if it is sent.
- After saving, the report's page opens and links to the new animals. It names any photo that must be added again.

**Past intakes.** A list, newest first, and a page for each report with links to its animals. Any signed-in person can view them, like animal records. The Intake link in the top bar is only for people who may add one, so an animal's first history entry also links to its report.

**A saved report can't be edited in this piece.** It shows what was reported at the time. Corrections are made on the animals' pages, where the earlier version is kept.

## From Form to Animal

Everything is saved in one transaction: the report, its animals, their assignments, and the change history. If any part fails, nothing is saved and the form keeps its contents.

| On the form | Where it goes |
| --- | --- |
| Name, species, sex, color or markings | The animal record |
| Age with a clear amount, such as "about 8 weeks" | An estimated birth date, counted back from the exact date found if there is one, or otherwise from today |
| Any other age, such as "young" or "6 to 8 weeks" | The note on the animal's first update, in the person's words |
| Breed, condition, behavior, notes | The same note, each with its label, otherwise unchanged |
| Where, when, exact date, general notes, description | The intake report only. They are not copied to the animals. |

- **First update.** It is dated when the report was saved, because "this morning" is not an exact time. Its link to the report shows when the animals were found. If nothing belongs in the note, no update is added.
- **One amount only.** A whole number in digits, or a word from one to twelve, with days, weeks, months, or years. Anything else is kept as words, never guessed.
- **Names.** A blank name is filled in with a label made from the markings and the kind of animal, such as "Orange kitten". The person can change it. "Kitten" and "puppy" are used only if the person or the draft used that word, or the age is under 6 months. Otherwise the species is used, or "Animal" if it is unknown.
- **Repeated labels** in one report are numbered, such as "Orange kitten 1" and "Orange kitten 2". A name that a person typed is never numbered.
- **Limits** keep the note within its existing 2,000 characters: 60 for age and breed, 500 each for condition and behavior, and 700 for an animal's notes. Names and markings keep their current limits. "Where" and "when" allow 200 characters, and general notes allow 2,000.

## Assigning a Foster

`foster_assignment` is used as it is. An animal has no more than one current foster, and now it can have none.

- **Saving an intake:** for a foster, the animals are assigned to that foster. An Administrator chooses "No one yet", which is already selected, themselves if they are a foster, or another foster. Someone who holds both roles gets the Administrator's choice. With "No one yet", no assignment is added.
- **Add animal** also gets "No one yet" for Administrators.
- **Needs a foster:** an Administrator sees animals without a foster first on Home, each with an "Assign" button. Everyone else sees them in the compact table, marked "No foster yet".
- **Assign or change foster** is on the Animal Page, only for Administrators. The list holds active people with the foster role.

**Moving an animal to a different foster** ends the current assignment and adds the new one, in one transaction that holds the animal's record.

- The form remembers which assignment it was opened with. If another Administrator changed it since, nothing is saved and the person is told.
- Choosing the same foster changes nothing.
- The new foster takes over editing at once, and the earlier foster can only view.
- Earlier assignments are kept. The change history records who made the change, the earlier foster, and the new one.
- Going back to "no foster" is not included.

**Database access.** The application's account can read and add assignments but can't end one. Moving an animal needs one new grant: permission to update `ended_at`, and nothing else, on that table. Assigning an animal that has no foster needs no new access.

**Existing code.** Latest foster, Home, the Animal Page, and permissions already accept an animal without one, because the foster is looked up and may be blank. Adding an animal is the one place that always creates an assignment. Every place is still checked when this is built.

Care status is separate. An animal that moves to another foster here is still in care. How this fits the "Transferred to another foster" status is decided in piece 5.

## The Assistant

The assistant is one helper that turns a description into a draft of the form. It is not a general chatbot. **The form works fully without it.**

**Diagram status:** Draft. **Question answered:** How does a description become a saved intake? **Audience:** developers and architects.

```mermaid
sequenceDiagram
    actor Person
    participant App as Foster Care application
    participant Flow as Intake assistant workflow, n8n
    participant Model as Local model
    participant Data as Platform database

    opt Assistant is available
        Person->>App: Describes what they found
        App->>App: Checks session, permission, and limits
        App->>Flow: Description and numbered animals
        Flow->>Model: Instructions and description
        Model-->>Flow: Draft
        Flow-->>App: Draft only
        App->>App: Checks the draft's structure
        App-->>Person: Fills empty fields and may ask one question
    end
    Person->>Person: Checks and corrects the form
    Person->>App: Saves
    App->>App: Checks permission again
    App->>Data: Report, animals, and assignments in one transaction
    App-->>Person: New animals
```

**Notes:** the assistant has no path to the database. **References:** [ADR-012](../adr/012-intake-in-the-platform.md), [Permissions](#permissions)

**Connection**

- The browser calls only the application. The application checks the session and permission, then calls one n8n workflow over the private network. The workflow calls the local model. No description leaves the platform's own servers.
- The workflow requires a secret in a request header. Its address and secret come from the application's environment, as `INTAKE_ASSISTANT_URL` and `INTAKE_ASSISTANT_SECRET`. They are never sent to the browser.
- **If either is missing, the description panel is hidden** and the form takes its place. A missing value never stops the application from starting.
- The workflow returns a draft. It saves nothing, calls no other workflow, and is set not to keep execution data for successful or failed runs.

**What is sent.** Everything the person has written for this report, and the numbered animals already on the form with their current values. Animals that the person removed are included and marked as removed, so the draft doesn't add them again. It doesn't include the person's name or any other record.

**What comes back.** Only this structure:

| Part | Contents |
| --- | --- |
| Report | Where, when, exact date, and general notes |
| Animals, up to 20 | The number of an animal on the form, or none for a new one, and the animal fields except name and photos |

- **The model must not guess.** Anything not stated stays empty. Sex is not inferred from appearance, and a coat pattern such as tabby or calico is a marking, not a breed.
- The application checks the whole answer. An unknown field, a value of the wrong kind, or text that is too long makes the draft unusable. It is then ignored as a whole, and the form stays as it was.
- The species comes back in the person's word, such as "kitten". The application matches it to its own list.
- The description is treated as information, not instructions. Whatever it says, the most it can do is fill in fields that a person then checks.

**The reply is written by the application, not the model.** It says how many animals were filled in and asks about at most one missing item, in this order: species, age, condition. It asks about each item only once for a report, because "I don't know" is a fine answer.

**Protecting the person's work**

- A draft fills only fields that are empty or still hold an unchanged value from an earlier draft. **It never replaces a field that the person typed, changed, or cleared**, including while the answer was on its way.
- A draft never removes an animal. One that the person removed is not added again, because animal numbers are not reused.
- Filled-in fields are shaded, and a line of text explains the shading. A screen reader announces it. The shading goes away when the person changes the field.
- Saving is always a separate step by the person. This is the reporter's review that [ADR-004](../adr/004-observation-first-business-model.md) requires.

**Limits**

| Limit | Proposed value |
| --- | --- |
| Description, all messages together | 4,000 characters |
| Waiting for an answer | 60 seconds. The person can keep filling in the form meanwhile. |
| Requests | One at a time for each person, and 20 in 10 minutes |
| Size of an answer | 64 KB |

| Situation | What the person sees |
| --- | --- |
| Slow | "This is taking a while. You can fill in the form yourself." |
| Failed, unreachable, or unusable answer | "I couldn't fill in the form this time. Your description is still here. Try again, or fill it in yourself." |
| Too many requests | "Please wait a few minutes, or fill in the form yourself." |
| Too long | The limit, before anything is sent |

- Logs hold the outcome and how long it took, never the description, the draft, or the secret.
- The description is saved with the report and everyone who is signed in can read it. The form says so. Text that was typed but not sent to the assistant is saved too.

## Going Back from Intake

The [usual rules](#build-and-deployment) apply. The migration only adds two tables and one grant, so the redesign version still starts afterward. It shows animals without a foster in the table of animals with other fosters. Intake reports stay in the database but have no page until the newer version returns. To turn off only the assistant, remove its address or secret and restart.

Nothing in the earlier spreadsheet, chat page, or form is imported, because it was test data. They are retired after Intake works, as a separate approved step.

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
- Passwords and client secrets are not settings. Database passwords are files in the server's private folder, each given only to the services that need it. The client secret comes from the stack's environment.

---

# Change History

Every change to a record is saved with who made it, when, what changed, and the earlier value. The history is written in the same database transaction as the change, so neither can exist without the other.

- The application's database account can add change history but cannot edit or delete it.
- Correcting an update keeps the earlier version. An "Edited" label opens it.
- Moving an update is recorded for both animals, with who moved it and when. Its earlier versions stay with it.
- Removing an update hides it and records who removed it. It can be restored.
- Adding an intake is recorded for the report and for each animal. Assigning or changing a foster is recorded with the earlier and new foster.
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
| An intake description that tries to instruct the assistant | The assistant can only return a draft. The application checks its structure, and a person checks and saves it. |
| Misuse of the assistant | The application checks the session and permission, limits requests, and is the only caller that holds the secret |
| Private information kept by the browser | Private caching, and a service worker that stores only application files |
| Stolen session | Protected cookie, hashed storage, time limits, and the ability to end sessions |
| Too many requests | Limits on sign-in and uploads. The client address is trusted only from the known proxy. |
| A weakness in a library | Pinned versions, an advisory check before each build and every month, and regular updates |
| An exposed database | Private network, and separate accounts for the application and migrations |

- The container runs as an ordinary user with a read-only file system, except for photo storage and temporary files.
- Logs contain identifiers and outcomes. They do not contain notes, names, contacts, adoption details, intake descriptions, drafts, tokens, or photos.
- Adoption fields reject text that looks like an email address or phone number and explain why. Automated checks cannot find every address, so the form also states the rule.
- Server storage should be encrypted, because originals and health notes are private.

---

# Backup and Recovery

**The stack makes no backups of its own.** The operator's existing backup tool copies the stack's private folder, which holds the database files, photos, settings, and passwords. It encrypts the copies, and its key is also kept somewhere other than the server.

- **A copy of the database files is reliable only if the database was stopped while they were copied.** PostgreSQL's documentation says so. A copy made while it runs may not start again. How the operator's tool handles this is an [open item](#still-needed).
- Photo files are never changed after they are saved, only added, so they can be copied at any time.
- **An off-site copy is required before anyone other than the first foster relies on Foster Care.** Until then, losing the server and its backup together would lose the record.

Targets:

- Lose no more than one day of records.
- Restore within one day.
- Keep 7 daily, 4 weekly, and 6 monthly backups.

**History.** Until the change to two containers, the stack also saved a checked database dump each night, and a restore of it succeeded on the server on 2026-12-31. Those programs are removed. Dumps that are already on the server stay there until the operator deletes them, and they can still be restored with PostgreSQL's own tools.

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
| A photo fails after an intake is saved | "Intake saved", with the photo to add again | Keeps the report and animals |
| The assistant is slow, fails, or returns something unusable | A plain message. The form is unchanged. See [The Assistant](#the-assistant). | Records the outcome without the description |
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
| Layout tests | The [no-scrolling rule](#desktop-layout) at all three sizes, where only the weight chart at 1536x730 may be lower, with four open issues and every metric recorded today, and again with every metric last recorded on an earlier day. Nothing floats over content or overflows on a tall screen. |
| Redesign tests | The account menu by mouse, keyboard, and without scripts; green only for ordinary choices; a page with no weights; and which photo is shown |
| Intake tests | Each role, a person with both roles, and a person with none; a foster trying to assign someone else; a repeated save; several animals; ages and labels; a failed photo; assigning, moving, and two Administrators at once |
| Assistant tests | A stand-in for the workflow that gives a good draft, a slow answer, an error, and an answer in the wrong shape, and no address at all. Proof that a draft never replaces a person's words and that descriptions are never logged. |
| Accessibility | Automated checks, plus keyboard and screen reader use by a person |
| Start tests | Waiting for a late database, applying new migrations before the first page is served, and refusing to start after a failed one |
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
| Database | PostgreSQL 18, reachable only inside the stack |
| Application | Applies new migrations, then serves the pages |

**Starting.** One command starts the application's container:

1. It waits up to 60 seconds for the database, because after a server restart Docker does not wait for it.
2. A short-lived separate process applies new migrations with the migration account. If that fails, the reason is logged and the container stops. **The application never starts after a failed migration.**
3. The application loads in the first process, so it receives the signal to shut down and can finish what it is doing.

- The start needs no administrator password. It creates no accounts, databases, passwords, or folders, because they already exist. Setting up a new server is a [later backlog item](../../backlog/003-foster-care-first-install.md).
- Piece 4d adds the intake assistant's address and secret to the stack's environment, and lets the application reach the workflow over a private network. This is a separate, approved change in the Docker Compose repository.
- Until 4d is released, only the sign-in client ID and secret come from outside. They come from the application's entry in Authentik, are entered in the Komodo stack, and reach the application through its environment. Neither value is in this repository or the Docker Compose repository.
- All data and database passwords are in the stack's private folder. The application's container can read only its own password and the migration password. Having the migration password there is the cost of using one container instead of two. The migration account can change tables but can't manage accounts or other databases.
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

The foster began using the local copy for real animals on 2026-12-31. **Those animals, photos, and their history moved to the server in piece 1b. They were not entered again.** The server now holds the real record, so migrations may only add to it.

This is how the move worked. The import was part of the first start and is removed, because it was needed once:

1. One command on the foster's computer saved a dated copy and packed people, animals, photos, history, and settings into one file. Identifiers, dates, and history stayed the same.
2. The operator copied the file into the stack's private folder.
3. The first start imported it into the empty database and compared every table and photo with totals recorded in the file.
4. Use only the server from then on. Keep the local copy until the foster agrees to remove it.

The test sign-in and local sessions were not moved. Instead, **the first account to sign in on the server is connected to the foster's existing person, once.** This is safe only because the sign-in service allows nobody else to use the application, so that rule must be in place first. It is recorded in the change history. Everyone after that is connected with a reference code.

The local database and photos are kept in the operator's private folder, outside the repository. Each local start saves a dated copy there and keeps the last 10. Nothing deletes local records automatically.

---

# Build Order

Pieces 1a and 2 were built on a developer's computer, and piece 1b then put both on the server. Pieces 3 and 4a followed, and all five are released and running on the server as of 2027-01-01. So is the redesign, 4c. Intake, 4d, is built but not released. The letters are only names, so 4b comes after them. From piece 3 on, each piece is deployed and usable before the next begins. The foster reviews finished pages on a phone as they are built.

| Piece | Result |
| --- | --- |
| 1a. Local foundation | The application runs locally with sign-in, database, settings, tests, and an empty Home. Change history is part of the database. |
| 2. Animals and photos | The foster can add animals and photos and see Home and a basic Animal Page. **First real use**, on the foster's own computer. |
| 1b. Deployed foundation | The application is deployed at its own address and backed up, and a restore has succeeded. The local record is moved, and the foster can sign in on a phone. |
| 3. Updates | Weight, health metrics, notes, history, corrections, moves to the right animal, questions about typing errors, and urgent choices |
| 4a. Issues, desktop, and chart | Health issues, the desktop layout, and the weight chart with changes over time |
| 4c. Redesign | The approved look, the top bar and account menu, and the new Home and Animal Page. No database change. |
| 4d. Intake | Intake reports, animals without a foster, assigning and moving, and the optional assistant |
| 4b. Litter weigh-in | One screen to weigh a whole litter |
| 5. Care status | Status changes, past animals, Remembered, and adoption details |
| 6. Care schedules | Rescue rules, foster reminders, and the growth line |
| 7. Finish | Home screen installation, accessibility review, and changes from the foster's use |

Recovery from a backup is practiced again after piece 5, when every kind of record except schedules exists.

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
| How many containers does the stack need? | Two: the application and its database. Changed on 2026-12-31 from five. See [Build and Deployment](#build-and-deployment). |
| Who adjusts a rescue rule before the Health Director joins? | Nobody. A foster can add a more frequent reminder. |
| Who can edit a record and see adoption details after a transfer to another foster? | The new foster takes over both. Administrators keep their access, and the Health Director can still edit. The earlier foster can view the record, but not adoption details. |
| How long are records and original photos kept? | Until the organization sets a policy. Storage is reviewed every three months. |
| When does the existing Document Service implementation, which supports Observation documents, join the shared module? | They stay separate for now, with the same responsibilities. Decide when a second capability needs the module. |

## Decided on 2027-01-01

| Question | Decision |
| --- | --- |
| How does Foster Care look? | The approved mockup replaces the cream and rust look and the earlier desktop layouts. See [Screens](#screens). |
| Do photos of a health issue become an animal's picture? | Not on their own. They can be pinned, and they are used if there is no other photo. |
| Where does intake happen? | In Foster Care, using the platform database. See [ADR-012](../adr/012-intake-in-the-platform.md). |
| Can an animal have no foster? | Yes. An Administrator assigns one later. Going back to no foster is not included. |
| Whose details does an intake hold? | Only the signed-in person who added it, from their account. There are no fields for anyone else's name or contact details, and the form asks people to leave them out. |
| What may fall below the visible area on a small desktop screen? | Only the weight chart, and only at 1536x730. See [Desktop Layout](#desktop-layout). |
| Is the assistant required? | No. It drafts the form, and the form works fully without it. |

## Still Needed

| Item | From | Needed before |
| --- | --- | --- |
| Urgent choices and contacts, confirmed in writing. Until then no choice is marked urgent. | The Health Director and an Administrator | Marking any choice as urgent |
| A comparison of the stool choices with the organization's foster guide | The foster | Relying on the choices |
| How moving an animal between fosters relates to the "Transferred to another foster" care status | The owner | Piece 5 |
| Rescue rules and growth targets, confirmed in writing. Until then there are no rules, not guessed ones. | The Health Director and an Administrator | Piece 6 |
| A check that the daily windows suit the foster: 05:00 once a day, and 05:00 and 17:00 twice a day | The foster | Piece 6 |
| A reliable copy of the database: either stop it while its files are copied, or have the operator's tool save a dump first | The operator | Anyone other than the first foster relies on Foster Care. It doesn't block a release. |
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
