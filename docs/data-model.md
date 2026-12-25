# Data model

Saved data has one shape, defined in `src/model.js`. The browser and the server use the same code to
read and check it.

## Records

| Record        | Key fields                            | Notes                                                                   |
| ------------- | ------------------------------------- | ----------------------------------------------------------------------- |
| Agency        | `agency_id`                           | One set of saved data. Exists on the server only.                       |
| Member        | user id, `agency_id`, `role`          | `owner`, `member` or `viewer`. There is no invitation screen yet.       |
| Client        | `id`, `name`                          | Made from the names on projects and campaigns. "Volt" and "volt" match. |
| Project       | `id`, `client_id`                     | Holds revenue, four cost fields and `paid`.                             |
| Campaign      | `id`, `client_id`                     | One channel in one month.                                               |
| Assumptions   | `settings`                            | Hourly rate, target margin, gross margin.                               |
| Budget, terms | `work.budget`, `work.terms`           | The plan and the tested terms, by client id.                            |
| Quote         | `work.quote`                          | The one that is open.                                                   |
| Report        | `id`, `kind`, `client_id`, `settings` | A log of printed reports with the assumptions used. Last 100.           |

Records have `created_at` and `updated_at` in UTC. Data from before version 2 has no known times, so
they stay `null` until the record is edited. Amounts are in euros; a converted row keeps
`source_currency` and `source_rate`.

Expenses and payments are fields on a project, not records of their own. There is no list of single
payments or transactions.

## Saving

- A save is read back before the app says it worked.
- Each tab remembers the version it started from. If another tab saved since, the two are joined. If
  both edited one record, the tab that saves last wins for that record.
- Before an import or an upgrade, the previous data is kept as `market-muse-backup`.
- Rows that cannot be read move to `market-muse-set-aside`. They are not deleted.
- Data from version 1 is upgraded when it is opened.

## On the server

Accounts use Netlify Blobs. Everything an agency has is one object, so a save applies completely or not
at all, and it only succeeds on top of the version the device last read.

- `member/<user>` says which agency a user belongs to. The agency is always looked up there and never
  taken from the request.
- `agency/<id>/data` is the data and `agency/<id>/copy/<0-4>` are up to five daily copies.
- Every record is checked. If one is invalid, nothing is saved.

## Why not a database

One agency's records are small and are always read together, and Netlify's PostgreSQL uses credits
while it is awake. Blobs were already in the project. The limits are 4 MB per agency, no queries across
agencies and no simultaneous editing of one agency by several people. A need for any of those is the
reason to move to PostgreSQL; the ids and links above are meant to become its keys.
