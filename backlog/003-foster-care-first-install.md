# 003 - Foster Care First Install

## Status

Later. Not designed or built.

## Need

Foster Care starts on a server where its accounts, database, passwords, and folders already exist. The steps that created them were removed when the stack was reduced to two containers, because they had done their work.

A new server needs them again, for example after a full loss of the current one, or for another organization ([ADR-009](../docs/adr/009-separate-deployment-per-organization.md)).

## Likely Scope

- Create private folders with the right owner, and a random password for each account
- Create the database and the application and migration accounts
- Create first settings
- Import a record, either from a backup or from the file that `npm run move` makes
- Connect the first person who signs in, once
- Written steps that an operator has tried

## Rules to Keep

- Run it as a separate, deliberate command, never as part of a normal start.
- Never change a password, settings, or data that exists.
- The application's container never holds the database administrator's password.

The earlier programs are in this repository's history, in `implementation/foster-care/server`, before the change to two containers.

## Related Documents

- [Foster Care backlog item](002-foster-care.md)
- [Solution Design: Build and Deployment](../docs/solution-design/foster-care.md#build-and-deployment)
