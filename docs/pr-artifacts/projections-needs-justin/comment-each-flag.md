<!-- projections-report -->

## Needs Justin

This pull request needs Justin.

- Needs Justin: column `time_zone` was added on table `organizations`. Open the Data model view.
- Needs Justin: route `GET /api/captures` was removed. Open the HTTP routes view.
- Needs Justin: `apps/api/src/access/domain/email.ts` imports `../infrastructure/sqlite-user-store.js`. Open the Module boundaries view.

<details>
<summary>Data model: 1 added</summary>

- added column `time_zone` on `organizations`

</details>
<details>
<summary>HTTP routes: 1 removed</summary>

- removed `GET /api/captures`. Removed `GET /api/captures` before its retirement date of 2027-03-01. The legacy /api alias stays until that sunset (issue #295).

</details>
<details>
<summary>Module boundaries: 1 new cross-layer import</summary>

- `access/domain` imports `access/infrastructure`

</details>
<details>
<summary>Acceptance vocabulary: 1 added</summary>

- added method `Actor.login`

</details>

---

[Projections artifact](https://github.com/jmhill/yoink/actions/runs/1/artifacts/2) for this run.

`projections compare main...HEAD --trust`
