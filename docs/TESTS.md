# Test Guide

What every automated test in QLAC does, step by step.

| Suite | Location | Tool | Tests | Needs | Runs in CI |
|---|---|---|---|---|---|
| [Backend](#1-backend-tests) | `QLAC.Server.Tests/` | xUnit | 195 methods (252 cases, counting each `[InlineData]` and `[MemberData]` row) | Docker | Yes, on pushes to any branch except `main`, when the backend changed |
| [Frontend logic](#2-frontend-logic-tests) | `frontend/src/**/__tests__/` | Vitest | 124 | Node, pnpm | Yes, on pushes to any branch except `main`, when the frontend changed |
| Infrastructure | `infra/tests/` | `tofu test` with a mocked AWS | 3 | OpenTofu | Yes, on pushes to any branch except `main`, when `infra/` or the workflows changed |
| [End-to-end](#3-end-to-end-tests) | `frontend/e2e/specs/` | Playwright (Chromium) | 23 | The full stack running | Yes, on PRs to `main` that touch the backend, the frontend or the Keycloak realm; not a required check |

```bash
# Backend
dotnet test QLAC.Server.Tests/QLAC.Server.Tests.csproj --configuration Release -- RunConfiguration.TreatNoTestsAsError=true
dotnet test QLAC.Server.Tests/QLAC.Server.Tests.csproj --filter "FullyQualifiedName~AllocationTests"   # one class

# Frontend logic (from frontend/)
pnpm test:logic

# End-to-end (from frontend/, with `aspire run` already up)
pnpm test:e2e
pnpm test:e2e:report    # open the last HTML report

# End-to-end on the stack CI uses (from frontend/, without `aspire run`)
pnpm e2e:build && pnpm e2e:up
pnpm test:e2e
pnpm e2e:down           # removes the containers and their data
```

## Terms used below

- **Custodian**: a unit that holds stock. #1 is headquarters (Kho TSC), #2 An Giang, #3 Bình Dương, #4 Vũng Tàu, #101 a sub-department of An Giang, #102 one of Bình Dương. The numbers name the units in this guide; the tests look the ids up.
- **SERIALIZED / QUANTITY**: a template's tracking mode. Serialized stock is held as serial ranges; quantity stock is held as a count.
- **HQ_SHARED / BRANCH_LOCKED**: a template's ownership scope. Only the owner unit can receive a branch-locked template, and its stock stays with that unit and the units below it.
- **AVAILABLE / IN_TRANSIT**: the state of held stock. Allocating stock puts it in transit; the recipient's confirmation makes it available on their side.
- **ISSUED**: held stock reported as sold by a temporary declaration. It stays with its holder but cannot be moved or declared again.
- **WITH_AGENT**: stock a unit handed to a retail agent. It stays in the unit's custody, but only that agent can sell or return it.
- **Business roles**: `catalog_editor` and `custody_operator`. A role decides what a user may do, never on which custodian.

## Test data rules

Every test follows the same order, so it does not depend on another test or on an id that happens to exist:

1. **Set up** the records the test needs, through the API where one exists, otherwise in the database.
2. **Call the API** (or the message bus) that is being tested.
3. **Use the ids it returns.** Record, user and contract ids and role versions come from a response or from the saved record, never from a literal.

Only input data, such as codes, names, dates, quantities and serials, may be written in the test. Make it random where tests share a database or a Keycloak realm.

No endpoint returns the units, packaging units and serial schemas, so their ids come from elsewhere:

| Record | Backend | End-to-end |
|---|---|---|
| Unit | `TestUnits`, which reads the hierarchy that the migrations seed | `support/reference.ts`, which finds the row by name in the app's `reference-data.ts` |
| Packaging unit, serial schema | Added by the test, or read from the seeded database | `support/reference.ts` |
| Printer | Created through `/api/v1/catalog/printers`, added by the test, or read from the seeded database | Read from `/api/v1/catalog/printers/all` |
| A record that does not exist | `TestIds.Missing` | |

---

## 1. Backend tests

### Shared setup

| Helper | What it does |
|---|---|
| `PostgresTestDatabase` | Starts one PostgreSQL 17 container per run, migrates a template database, then clones it for each test. `CreateSeededAsync` clones a copy that `CatalogSeeder` has also filled. The clone is dropped afterwards. |
| `ModuleTestHost` | Runs Wolverine without HTTP. Tests send commands and queries straight to the message bus, as the system actor, in a fresh scope per phase. |
| `ApiTestHost` | Runs the real ASP.NET Core app in memory. Authentication is replaced by a handler that reads the user from an `X-Test-Actor` header. The default user holds both business roles. |
| `MinioTestStorage` | Starts one MinIO container per run and gives each test its own bucket. |
| `RedisTestServer` | Starts one Redis container per run, for the sign-in sessions. `ApiTestHost` does not need it. |
| `KeycloakFixture` | Starts a Keycloak 26.1 container with the real `qlac` realm and login theme. |
| `TestUnits`, `TestIds` | The ids of the seeded units by their place in the hierarchy (`Headquarters`, `CompanyA`, `DepartmentA` and so on), and an id that no record has. This guide writes `CompanyA` as #2, `CompanyB` as #3, `DepartmentA` as #101 and `DepartmentB` as #102. |
| `TestRoles` | The names of the two business roles that the migrations seed. The app itself only knows `admin` by name (`QlacRoles.Admin`). |
| `CatalogApiClient`, `CustodyApiClient` | Typed HTTP clients that return the status, data and errors of each response. |

### 1.1 API versioning (`ApiVersioningTests.cs`)

Setup: one seeded database and one HTTP client shared by the class.

**`V1_endpoints_respond_and_report_supported_versions`** (5 cases: templates, print batches, stock receipts, allocations, `auth/me`)
1. GET the `/api/v1/...` path.
2. Expect 200 and an `api-supported-versions` header containing `1`.

**`Unversioned_api_routes_are_not_found`** (3 cases)
1. GET a path without a version: `/api/catalog/certificate-templates`, `/api/custody/stock-receipts` or `/api/weatherforecast`.
2. Expect 404.

**`Unsupported_api_version_is_rejected`**
1. GET `/api/v2/catalog/certificate-templates`.
2. Expect 404.

### 1.2 Endpoint authorization (`Auth/EndpointAuthorizationTests.cs`)

Setup: a new seeded database per test; each client acts as a chosen test user.

**`Health_and_me_return_200_without_a_session`**
1. Create a client with no user.
2. GET `/health`; expect 200.
3. GET `/auth/me`; expect 200 with `isAuthenticated: false`.

**`Anonymous_requests_to_business_endpoints_return_401_json_without_redirect`** (7 cases: templates, print batches (paged and all), stock receipts, allocations, allocation requests, custodian #1's stock)
1. GET the case's path with no user; expect 401 with a JSON body, not a redirect.

**`Unonboarded_user_is_blocked_from_all_catalog_and_custody_endpoints_with_403`**
1. Act as a signed-in user with no roles.
2. GET the template list and custodian #1's stock; expect 403 for both.
3. Try to create a template; expect 403.

**`Users_act_only_for_their_own_custodian_and_the_server_stamps_who_acted`**
1. Seed a packaging unit and a serial schema (`AUTH-0001` style). Create clients for HQ, branches #2 and #3, and sub-department #101.
2. HQ creates a shared serialized template; expect 201.
3. Branch #2 creates a template locked to itself; expect 201. It tries a shared one and one locked to branch #3; expect 403.
4. HQ receives serials 0001–0050 into #1 with a false `RecordedBy`; expect the stored value to be `kt.tsc`, the real user.
5. Branch #2 tries to receive 0051–0060 into #1; expect 403.
6. HQ allocates 0001–0020 from #1 to #2.
7. HQ tries to confirm it; expect 403.
8. Branch #3 reads the allocation and #2's stock; expect 403 for both.
9. Branch #2 confirms with a false `ConfirmedBy`; expect 204, status `CONFIRMED` and `ConfirmedBy` = `qldl.angiang`.
10. #101, which only has `custody_operator`, tries to retire the template; expect 403.
11. Branch #2 allocates 0001–0010 to #101, and #101 confirms; expect 204.
12. Expect #101 to hold exactly 0001–0010, available.

**`Admin_user_endpoints_reject_anonymous_with_401_and_non_admins_with_403`**
1. GET `/admin/users` anonymously; expect 401.
2. As three non-admin users, GET the user list and one user, and try to assign a unit; expect 403 each time.
3. GET the list as an admin; expect 502. This shows the admin passed authorization: the test host has no Keycloak to call.

**`Admin_without_custodian_attributes_is_onboarded_and_can_act_on_every_custodian`**
1. Seed a packaging unit. Act as an admin with no assigned custodians.
2. GET `/auth/me`; expect `isAdmin` and `isOnboarded` true and primary custodian 1.
3. Create a template locked to branch #3 and a shared template; expect 201 for both.
4. Record a receipt into #3 as the admin, and one into #2 as branch #2; expect 201 for both.
5. List receipts as the admin; expect to see both.
6. Expect the admin's receipt to have `RecordedBy` = `admin`, and #3's stock to be readable.

### 1.2a Unit tree (`Auth/UnitTreePermissionTests.cs`)

Setup: headquarters receives serials 1–100, sends 1–50 to company #2, which sends 1–20 to department #101; both confirm. Clients: HQ, company #2, company #3, department #101 and an admin.

| Test | Checks |
|---|---|
| `Headquarters_and_admin_view_every_warehouse_and_the_others_only_their_own` | Stock and usage report of #1, #2, #3 and #101 for each client: 200 or 403 |
| `Headquarters_cannot_process_another_warehouse_but_admin_can` | HQ gets 403 receiving, allocating, declaring, recalling and requesting for #2; an admin succeeds |
| `Headquarters_never_requests_stock_even_through_an_admin` | A request from #1 gets 409 for the HQ user and for an admin, and nothing is saved |
| `Transfers_are_visible_to_both_sides_only` | Allocation lists and details per client; #2 does not see headquarters' receipt |
| `Requests_are_answered_by_the_superior_and_hidden_from_other_units` | #101's request is hidden from #3; only #2 can reject it |
| `Recalls_need_the_unit_whose_turn_it_is_and_do_not_reveal_the_subordinate_stock` | The conflict states the stock to HQ but not to #2; only #101 can reject |
| `Units_declare_sales_from_their_own_warehouse_and_find_only_their_own_serials` | #101 declares its own sale, #2 cannot declare for it; declarations and serials per client |
| `Usage_report_covers_the_tree_for_headquarters_and_one_unit_for_a_company` | HQ's report has #1, #2 and #101; #2's has only #2 |
| `Agents_are_managed_by_their_unit_and_the_units_above_it` | #2 and #101 manage #101's agent; #3 cannot see or change it, and #2 cannot move it to #3 |
| `A_business_role_without_a_unit_opens_nothing` | 403 for reads and writes |
| `A_view_permission_for_every_unit_opens_every_list_and_nothing_to_write` | A user of #3 with only `stock.view` for every unit sees documents of the other units in all seven lists, and gets 403 receiving at #3 |
| `A_permission_for_units_below_acts_on_them_shows_them_and_stops_at_other_companies` | A user of #2 with `stock.receive` for units below receives at #101 and sees its stock, gets 403 for #1 and #3, and cannot declare for #101 because `sales.declare` covers only #2 |
| `Agents_and_templates_follow_the_reach_of_their_own_permission` | With `OWN`, a user of #2 gets 403 for an agent of #101 and a shared template; with `ALL` both work, and #3's stock stays closed |

### 1.2b Role matrix (`Auth/RoleMatrixTests.cs`)

No database. Each test builds an actor and a matrix in memory.

- **`Built_in_roles_hold_only_their_own_permissions`**: each built-in role has exactly its permissions, and only for its own unit.
- **`Admin_holds_every_permission_everywhere_even_with_an_empty_matrix`**: an empty matrix cannot lock an admin out.
- **`A_role_missing_from_the_matrix_opens_nothing`**: the user is not onboarded and has no permission.
- **`A_role_without_permissions_is_onboarded_to_read_only`**: the user is onboarded and has no permission.
- **`Reach_decides_which_units_a_permission_covers`** (3 cases): for a user of #2, `OWN` covers #2, `BELOW` also #101 and `ALL` every unit. The same units become viewable.
- **`The_wide_reach_of_one_role_never_widens_a_permission_of_another`**: with three roles, each permission keeps its own widest reach.
- **`Managing_agents_or_templates_of_other_units_does_not_open_their_warehouses`**: `agents.manage` and `catalog.write` for every unit leave only #2 viewable.
- **`The_matrix_cannot_redefine_admin_or_grant_unknown_permissions`**: entries for `admin` and unknown permissions are dropped.

### 1.2c Custody permissions (`Custody/CustodyPermissionTests.cs`)

One table lists the 20 custody write endpoints with their permission. Each test acts as unit #2 with a role made for the test.

- **`Every_custody_write_endpoint_is_listed_here`**: the table matches the routes and policies of the running app, so a new endpoint fails until it is listed.
- **`The_named_permission_alone_reaches_past_every_check`**: with only that permission, each endpoint answers 400, 404 or 409 for made-up ids, never 403.
- **`Every_other_permission_together_is_refused_by_the_endpoint_and_by_the_handler`**: with all permissions but that one, the endpoint returns 403 and the handler, called without HTTP, throws `ForbiddenAccessException`.
- **`A_role_without_permissions_reads_but_never_writes`**: stock and print batches return 200, and all 20 writes return 403.

### 1.2d Role administration (`Auth/RoleAdminApiTests.cs`)

Setup: a new migrated database per test, called as an admin unless stated otherwise.

- **`Migration_fills_the_table_with_the_roles_that_were_fixed_in_code`**: `catalog_editor` and `custody_operator` exist with exactly the permissions and reach they had before.
- **`Saving_a_role_applies_at_once_records_the_change_and_refuses_a_second_save_of_the_same_version`**: the first save returns 204, the same save again 409. The matrix in memory follows, and one history row holds who, before and after.
- **`Two_saves_at_the_same_moment_let_only_one_through`**: of four saves of the same version sent together, one returns 204 and three 409.
- **`Invalid_roles_are_refused_and_admin_cannot_be_edited_or_recreated`**: a bad code, an unknown or repeated permission, or `stock.view` with reach `OWN`, give 400; creating `admin` or an existing role gives 409; changing or deleting `admin` gives 404. Nothing is saved.
- **`Only_an_administrator_reaches_the_role_screen`**: a headquarters officer gets 403 from all five endpoints.

### 1.3 Keycloak integration (`Auth/KeycloakIntegrationTests.cs`)

Setup: a real Keycloak container, a real Redis container for the sessions, a seeded database, and a fake clock so tests can move time forward without waiting. The container is shared by the class, so each test creates its own users with random names; "an officer" below is a new user of #1 with both business roles, and "an admin" a new user with the `admin` role.

**`Oidc_login_sets_cookie_populates_expiry_dates_refreshes_idempotently_and_expires_on_refresh_deadline`**
1. Log in as an officer through the Keycloak login page.
2. GET `/auth/me`; expect that user, onboarded, with both permissions, primary custodian 1, a CSRF token, and a refresh expiry later than the access expiry.
3. POST a template without the CSRF token; expect 403.
4. Move the clock forward 4 min 15 s, into the refresh window.
5. Send three requests in parallel; expect 200 from all, and a later access-token expiry.
6. Move the clock 10 s past the refresh expiry and request stock; expect 401.

**`Session_cookie_holds_only_an_id_that_stops_working_after_logout`**
1. Log in as an officer; expect a single session cookie of at most 500 characters.
2. Copy the cookie to a second client; expect `/auth/me` to return the officer there.
3. Log out in the first client.
4. Request stock with the copied cookie; expect 401.

**`Users_signing_in_at_the_same_time_each_keep_their_own_session`**
1. Create ten officers and sign them all in at the same time, each in a new browser.
2. Expect ten different session cookies, and `/auth/me` to return the right officer in each browser.
3. Move the clock into the refresh window and ask again in all browsers at once; expect the same officers.
4. Sign out the first five at the same time; expect them signed out and the other five still signed in.

**`One_user_signing_in_from_several_browsers_at_once_can_leave_one_without_losing_the_others`**
1. Sign one officer in from five new browsers at the same time; expect five different session cookies.
2. Sign out in the first browser; expect the other four still signed in.

**`Invalid_password_is_rejected_by_keycloak`**
1. Start a login and follow the redirect; expect the page to use the `qlac` theme.
2. Submit an officer's name with a wrong password.
3. Expect the login page again with the Vietnamese "wrong username or password" message.
4. GET `/auth/me`; expect not authenticated.

**`Self_registration_creates_unonboarded_user_then_a_role_and_a_unit_unlock_only_that_unit_and_logout_revokes_session`**
1. Open `/auth/register`; expect a redirect to Keycloak's themed registration page.
2. Register a new, uniquely named user and complete the callback.
3. GET `/auth/me`; expect authenticated but not onboarded, with no roles or custodians. GET stock; expect 403.
4. Grant the user `custody_operator` in Keycloak and move the clock into the refresh window; expect still not onboarded, no custodian, and 403 for #1's stock.
5. As an admin, assign unit #2 through the API; expect 204. Move the clock on.
6. GET `/auth/me`; expect onboarded, custody allowed, catalog not allowed, only custodian 2.
7. GET stock; expect 200 for #2 and 403 for #1.
8. Seed a unit and a quantity template, then POST a receipt into #2 with the CSRF token; expect 201.
9. POST logout; expect 200 and a Keycloak logout URL. Follow it; expect a redirect.
10. GET `/auth/me`; expect not authenticated.

**`Bearer_jwt_authenticates_api_calls_and_rejects_tampered_tokens`**
1. Get an access token for an officer from Keycloak.
2. GET templates with the token; expect 200.
3. Append text to the token and repeat; expect 401.

**`Default_admin_is_bootstrapped_idempotently_with_temporary_password`**
1. Start the app, which creates the default admin, then run the bootstrapper again.
2. Look the user up in Keycloak; expect exactly one, enabled, required to change password, with the `admin` role.
3. Expect the realm's user profile to have `unmanagedAttributePolicy` = `ADMIN_EDIT`, so users cannot change their own unit.

**`Admin_lists_filters_and_views_users_through_keycloak_while_non_admins_are_forbidden`**
1. Create three users whose names start with the same random tag: an admin, an operator of #2 with both roles, and one of #101 with only `custody_operator`.
2. List users as the operator of #2; expect 403. Continue as the admin.
3. Filter by role `custody_operator` and search the tag; expect exactly the two operators, with the correct roles, custodian and onboarded flag for the one of #2.
4. Search the tag with 2 per page; expect 3 in total, 2 on page 1 and 1 on page 2, with the admin shown as admin.
5. Open the operator of #101; expect the `custody_operator` role and custodian #101.
6. Request an unknown user; expect 404. Filter by role `superuser`; expect 400.

**`Admin_assigns_business_roles_to_a_new_user_but_never_admin`**
1. Create a user in Keycloak.
2. Set roles as an officer; expect 403.
3. Continue as an admin. Expect the new user to have no roles.
4. Set both business roles; expect 204 and both saved.
5. Set only `custody_operator`; expect 204 and the old set replaced, not merged.
6. Try to add `admin`; expect 400 with `AdminRoleNotAssignable`. Try `superuser`; expect 400. Expect roles unchanged.
7. Grant `admin` directly in Keycloak, then send an empty role list; expect 204 with only `admin` left.
8. Set roles on an unknown user; expect 404.

**`Admin_creates_edits_assigns_and_deletes_a_role_that_applies_from_the_next_request`**
1. As an admin, create a role called `offline_access`; expect 409, because Keycloak gives that role to everyone.
2. Create a role with a random name and `stock.receive`, and make it the only role of an officer. Expect the officer to have only that permission.
3. Read the role's version from the role list and change the role to `stock.recall` for units below; expect the same access token to have only that permission on its next request, for headquarters and the five units below it.
4. Delete the role; expect 409 because it has a user. Give the officer the old roles back and delete again; expect 204. Assigning it now gives 400.
5. Expect five history rows by that admin, newest first, with the old and new roles of the officer.

**`Admin_assigns_moves_and_clears_the_unit_of_a_user_and_keeps_the_rest_of_the_account`**
1. Create a user in Keycloak with `custody_operator`. Assign a unit as an officer; expect 403.
2. As an admin, expect the user not to be onboarded. Assign #2, then #101; expect 204, exactly that unit, onboarded, and the name, email and role unchanged.
3. Assign a unit that does not exist; expect 400. Assign to an unknown user; expect 404. Expect #101 still.
4. Clear the unit; expect 204 and not onboarded.

**`Direct_post_login_and_register_endpoints_are_not_exposed_on_bff`**
1. POST credentials to `/auth/login`; expect 405.
2. POST to `/auth/register`; expect 405.

#### Realm repair (`Auth/ReconcilerKeycloakIntegrationTests.cs`)

Setup: its own Keycloak container. The tests run `KeycloakDevelopmentReconciler` directly, without the server.

**`Drifted_realm_is_repaired_and_a_second_run_changes_nothing`**
1. Change the login theme, turn on password and service-account logins for `qlac-bff`, and delete the `admin` role and the `qlac-admin-api` client.
2. Run the reconciler; expect no warnings, and all of it restored, including the five `realm-management` roles and the `kc-admin-api` scope on `qlac-admin-api`.
3. Run it again; expect no warnings and the same role and client ids.

**`Rejected_admin_credentials_skip_reconciliation_with_a_warning`**
1. Change the login theme, then run the reconciler with a wrong admin password.
2. Expect one warning naming HTTP 401, and the theme left as it was.

### 1.3a Session store (`Auth/RedisTicketStoreTests.cs`)

Setup: the shared Redis container and a new encryption key per test.

- **`Stored_session_is_read_back_and_is_encrypted_and_expires_with_the_ticket`**: a stored session returns its user and refresh token; the raw Redis value does not contain the token, and the entry expires in 30 minutes like the ticket.
- **`Renewing_replaces_the_tokens_but_never_revives_a_removed_session`**: renewing saves the new refresh token; renewing after removal saves nothing.
- **`Session_encrypted_with_another_key_is_treated_as_missing`**: a store with another key gets no session.
- **`Sessions_created_at_the_same_time_get_their_own_id_and_tokens`**: 1,000 sessions stored at once get 1,000 different ids, and each returns its own token.
- **`Signing_out_while_the_session_is_being_renewed_always_ends_it`**: 200 sessions are each renewed twice and removed at the same time; none is left.

### 1.4 Catalog seeding (`Catalog/CatalogSeederTests.cs`)

Setup: a new migrated, empty database per test.

**`Seeding_populates_catalog_and_is_idempotent`**
1. Run the seeder twice.
2. Expect the five packaging units in the exact order the frontend relies on, 7 serial schemas and 3 printers.
3. Expect some templates and print batches, and one detail row per template.

**`Seeded_catalog_leaves_the_unused_serial_schemas_available`**
1. Run the seeder.
2. For serial schemas 1, 6 and 7, create a serialized template and record a print batch on it.
3. Expect no conflict: the seed data does not occupy these schemas.

**`Seeded_templates_and_print_batches_are_consistent`**
1. Run the seeder.
2. Expect every locked template to belong to a real unit, and its decision number to carry the year it was approved.
3. Expect no batch printed before its template was approved, and batches of quantity templates counted in the management unit.

### 1.5 Template list API (`Catalog/CertificateTemplateApiTests.cs`)

Setup: a new seeded database per test. Tests create `ZZPAGE-*` templates and search for `zzpage` to exclude seed data.

**`Template_list_returns_the_requested_page_of_the_filtered_and_sorted_rows`**
1. Create templates A–E.
2. Request page 2, size 2, sorted by code.
3. Expect C and D, with 5 rows, 3 pages, and both a previous and a next page.

**`Template_list_sorts_descending_on_request`**
1. Create templates A–C.
2. Request size 2, sorted by code descending.
3. Expect C then B, with a next page but no previous page.

**`Template_list_filters_by_status`**
1. Create A and B, then retire A.
2. Filter by `RETIRED`; expect only A. Filter by `ACTIVE`; expect only B.

**`Template_list_matching_nothing_is_an_empty_first_page`**
1. Search for a term that matches nothing.
2. Expect no items on page 1, with zero rows and pages.

**`Template_list_defaults_to_the_first_page_and_clamps_the_page_size`**
1. Create one template and load the unpaged list for comparison.
2. Request with no paging values; expect page 1, size 20.
3. Request page 0, size 5000; expect page 1, size 100.
4. Expect both totals, and the clamped page's rows, to match the unpaged list.

**`Template_list_serializes_the_page_in_camel_case`**
1. GET the list and parse the raw JSON.
2. Expect `items`, `page`, `pageSize`, `totalCount`, `totalPages`, `hasPreviousPage` and `hasNextPage` with the right types.

**`Template_list_reports_unreadable_query_values_as_client_errors`** (3 cases: `pageSize=abc`, `page=1.5`, `desc=maybe`)
1. GET the list with the bad value.
2. Expect 400, with status 400 in the body.

**`Template_list_rejects_an_unknown_sort_key`**
1. Sort by `bogus`.
2. Expect 400 "Validation failed." with an error listing the allowed keys.

### 1.6 Template images API (`Catalog/CertificateTemplateImageApiTests.cs`)

Setup: a new seeded database and MinIO bucket per test, with tiny PNG, JPEG and WebP byte arrays as files.

**`Upload_list_stream_etag_and_delete_roundtrip_template_images`**
1. Create a 3-ply template.
2. Upload a back, a ply-2 and a front image, in that order.
3. GET the template; expect the images ordered front, back, ply 2.
4. Download the front image; expect the same bytes, type `image/png` and an ETag.
5. Download again with that ETag; expect 304.
6. Delete the front image; expect 204, then 404 on download.
7. Upload a new front image; expect a new ID.

**`Upload_rejects_disguised_non_image_duplicate_front_and_out_of_range_ply`**
1. Create a 2-ply template.
2. Upload text named `fake.png`; expect 400.
3. Upload a front image, then a second one; expect 409 for the second.
4. Upload an image for ply 3; expect 409.

**`Images_are_locked_against_upload_and_delete_once_print_batch_exists`**
1. Create a template, upload a front image and record a print batch.
2. Upload a back image; expect 409. Delete the front image; expect 409.
3. Download the front image; expect 200.

**`Images_are_locked_when_template_is_retired_but_remain_viewable`**
1. Create a template, upload a front image and retire the template.
2. Upload a back image; expect 409. Delete the front image; expect 409.
3. Download the front image; expect 200.

### 1.7 Print batches (`Catalog/PrintBatchTests.cs`)

Setup: a serialized template with one print batch covering `CERT-0001`–`CERT-0010`.

**`Reusing_last_committed_serial_is_rejected`**
1. Record a batch for 0010–0020, which overlaps by one serial.
2. Expect `CatalogConflictException`.
3. In a new scope, list batches; expect only the original, unchanged.

**`Batch_with_received_stock_cannot_be_edited_or_deleted`**
1. Receive one serial of the batch.
2. Edit the batch, then delete it; expect `CatalogConflictException` saying its stock was received, both times.
3. In a new scope, list batches; expect the original, unchanged.

**`Batch_without_received_stock_can_be_edited_and_deleted_while_another_batch_is_in_stock`**
1. Record a second batch of the same template and receive it.
2. Edit the first batch, then delete it; expect both to work and only the second batch to remain.

**`Serialized_batch_shows_what_is_left_to_receive_until_all_of_it_is_in_stock`**
1. List the batch; expect `NOT_RECEIVED` with the whole range left.
2. Receive 0004–0006; expect `PARTIALLY_RECEIVED`, 3 of 10, with two ranges left.
3. Receive the rest; expect `FULLY_RECEIVED` with nothing left.

**`Quantity_batch_adds_up_its_receipts_and_ignores_those_of_other_batches`**
1. Record two batches of 100 for one quantity template. Receive 30 of the first and all of the second; expect one partly and one fully received.
2. Receive the other 70; expect the first fully received too.

**`Receipt_without_a_print_batch_is_rejected`**
1. Receive a serial without naming a batch; expect a validation error on that line's `PrintBatchId`.

### 1.8 Print batch list API (`Catalog/PrintBatchApiTests.cs`)

Setup: a new seeded database and one quantity template per test. Tests filter by that template to exclude seed data.

**`Batch_list_returns_the_requested_page_newest_first`**
1. Record five batches.
2. Request page 2, size 2.
3. Expect the third and second batch, with 5 rows, 3 pages, and both a previous and a next page.

**`Batch_list_totals_the_cost_of_every_filtered_batch_not_only_of_the_page`**
1. Record batches costing 15, 40 and 90, one per day.
2. Request one row per page; expect one row but a total cost of 145.
3. Keep only the first two days; expect 55.

**`Batch_list_filters_by_printer_and_by_an_inclusive_print_date_range`**
1. Record batches on 1–4 December, the second one from printer 2.
2. Filter by printer 2; expect only the second.
3. Filter from 1 to 3 December; expect the first three, both end dates included.

**`Batch_list_matching_nothing_is_an_empty_first_page_that_costs_nothing`**
1. List the batches of a template that has none.
2. Expect no items on page 1, with zero rows, pages and cost.

**`Batch_list_defaults_to_the_first_page_and_clamps_the_page_size`**
1. Load the unpaged list for comparison.
2. Request with no paging values; expect page 1, size 20.
3. Request page 0, size 5000; expect page 1, size 100.
4. Expect the total to match the unpaged list, and the clamped page to be its newest 100 rows.

**`Batch_list_serializes_the_page_and_its_total_cost_in_camel_case`**
1. GET the list and parse the raw JSON.
2. Expect the paging properties and `totalCost` with the right types.

**`Batch_list_reports_unreadable_query_values_as_client_errors`** (3 cases: `page=1.5`, `templateId=abc`, `printedFrom=yesterday`)
1. GET the list with the bad value.
2. Expect 400.

### 1.8b Printer API (`Catalog/PrinterApiTests.cs`)

Setup: a new seeded database per test.

**`Printer_crud_creates_updates_soft_retires_and_rejects_duplicate_tax_codes`**
1. Create a printer with padded fields and a blank address; expect 201, trimmed values, `null` address and status `ACTIVE`.
2. Create another printer with the same tax code; expect 409.
3. Update the printer; expect 204 and the new fields saved. Updating or retiring a missing ID gives 404.
4. Retire the printer via `DELETE`; expect 204, the row still returned with status `RETIRED`, and 409 on any further update.

**`Retired_printer_rejects_new_print_batches_while_existing_batches_remain_editable`**
1. Create two printers and record one print batch on each, then retire the first printer.
2. Record a new batch on the retired printer, or switch the second batch to it; expect 409 both times.
3. Edit the quantity of the batch that already uses the retired printer; expect 204.

**`Printer_list_filters_sorts_pages_and_rejects_invalid_queries`**
1. Create printers `ZZPRN-A`–`D` and retire `A`.
2. Page, sort by name and by `taxCode` descending, and filter by `ACTIVE` and `RETIRED`; expect matching slices and totals.
3. Clamp `page=0&pageSize=5000` to `(1, 100)`, and expect 400 on an unknown sort key or unreadable `pageSize`.

**`Only_headquarters_catalog_editors_and_admins_may_mutate_printers_while_every_onboarded_user_reads`**
1. Expect 401 for anonymous and 403 for unonboarded users.
2. Create a printer as a headquarters (#1) catalog editor; expect 201.
3. Expect 200 on reads for a member-company (#2) catalog editor and a department (#101) custody operator, and 403 on create, update and retire.
4. Update and retire the printer as `admin`; expect 204 and the saved `RETIRED` state.

### 1.9 Image storage and schema (`Catalog/TemplateImageStorageAndMigrationTests.cs`)

Setup: a new MinIO bucket and a migrated database with one 3-ply serialized template.

**`Object_storage_returns_null_when_bucket_or_object_does_not_exist`**
1. Check for a missing key; expect false.
2. Get the missing key; expect null rather than an exception.

**`Object_storage_creates_bucket_and_roundtrips_image_bytes_in_minio`**
1. Store a PNG; expect it to exist.
2. Read it back; expect the same bytes, type and length, and an ETag.
3. Delete it; expect it to be gone.
4. Delete it again; expect no error.

**`Migration_persists_template_images_hides_storage_key_in_json_and_cascades_on_delete`**
1. Save a front and a ply-2 image row.
2. Read the template back; expect both images in order with the correct values.
3. Serialize an image to JSON; expect no `storageKey`.
4. Delete the template; expect its image rows to be deleted too.

**`Database_check_constraints_reject_invalid_image_rows`** (5 cases: unknown kind, ply without a number, ply 0, front with a ply number, zero bytes)
1. Insert the invalid row directly through EF Core.
2. Expect a PostgreSQL check violation.

**`Database_unique_index_rejects_duplicate_storage_key`**
1. Save an image row.
2. Save another with the same storage key; expect a unique violation.

### 1.10 Allocations (`Custody/AllocationTests.cs`)

Setup: a new migrated database per test. Each test seeds its own units, printers and schemas.

**`Bridge_confirmation_merges_left_and_right_holdings_into_single_contiguous_range`**
1. Create a template, print `CERT-0001`–`0100` and receive it all into #1.
2. Allocate and confirm 0001–0020 to #2, then 0041–0060.
3. Expect #2 to hold two separate ranges.
4. Allocate the gap, 0021–0040, without confirming.
5. Expect #1 to hold 0021–0040 in transit, locked by this allocation, and 0061–0100 available. Expect #2 unchanged.
6. Confirm the allocation.
7. Expect #2 to hold one merged range, 0001–0060, and #1 only 0061–0100.

**`Multi_line_receipt_and_multi_line_allocation_split_single_holding_and_reject_internal_overlaps`**
1. Create a template and record one receipt with two lines, `ML-0001`–`0050` and `ML-0051`–`0100`.
2. Expect #1 to hold one merged range, 0001–0100.
3. Create an allocation whose two lines share serial 0030; expect `CustodyConflictException`, no allocation saved and stock intact.
4. Allocate 0011–0020 and 0051–0070 in one voucher.
5. Expect #1's stock to split into five ranges, alternating available and in transit.
6. Confirm; expect #2 to hold both ranges, available.

**`Quantity_tracked_stock_enforces_branch_owner_print_batch_cap_and_balance_limits`**
1. Create a quantity template locked to custodian #2 and print 100 sheets.
2. Receive into #3, which is not the owner; expect a conflict.
3. Receive in boxes instead of the management unit; expect a validation error.
4. Expect no receipts and no balance.
5. Receive all 100 into #2.
6. Receive 1 more from the same batch; expect a conflict.
7. Allocate 101; expect a conflict.
8. Allocate 35 to #101 and confirm.
9. Expect 65 available in #2, 35 in #101, and nothing in transit.

**`Serial_boundary_and_state_conflicts_leave_database_and_changetracker_clean`**
1. Create a template and print `S-0001`–`0030` as 3 books.
2. Receive 0001–0035, beyond the batch; expect a conflict.
3. Receive 30 serials as 7 books, which does not divide evenly; expect a validation error.
4. Receive all 30 as 3 books, then allocate 0011–0020 to #2.
5. Allocate 0015–0024 to #3, overlapping the serials in transit; expect a conflict and an empty EF change tracker.
6. On the same `DbContext`, allocate 0001–0010 to #3; expect success.
7. Confirm the first allocation as #3; expect a conflict. Confirm both allocations as their real recipients; expect success.
8. Confirm the first one again; expect a conflict.
9. Retire the template, then allocate 0021–0030; expect a conflict.
10. Expect only the two valid allocations, with 0021–0030 in #1, 0011–0020 in #2 and 0001–0010 in #3.

The next four tests start with 100 units of a quantity template in each of #1 and #2.

**`Stock_cannot_be_received_into_an_unknown_unit`**
1. Receive into a unit that is not in the hierarchy; expect a validation error and no receipt.

**`Stock_goes_only_to_a_direct_subordinate`** (4 cases: grandchild, sibling, own superior, another branch's department)
1. Allocate; expect a conflict and no allocation saved.

**`Allocating_from_or_to_an_unknown_unit_names_the_field`** (2 cases: sender, recipient)
1. Allocate; expect a validation error on that field and no allocation saved.

**`Branch_locked_stock_stays_with_its_branch`**
1. Lock the template to #2 while #1 still holds stock, then allocate from #1 to #3; expect a conflict naming line 1, and no allocation saved.
2. Allocate from #1 to #2 and from #2 to #101; expect success.

**`Allocating_part_of_a_holding_leaves_the_rest_available_and_moves_only_the_requested_serials`** (4 cases: start, middle, end, whole range)
1. Receive `SP-0001`–`0030` into #1.
2. Allocate the case's range to #2; expect it in transit and locked by the allocation, and the rest of #1's stock available.
3. Confirm; expect #2 to hold exactly the requested range and #1 only the rest.

### 1.11 Custody API (`Custody/CustodyApiTests.cs`)

Setup: a new seeded database per test, plus a unit, a printer and an `API-0001` style serial schema.

**`End_to_end_http_flow_creates_receipt_allocates_filters_and_confirms_stock`**
1. Create a template, a print batch for `API-0001`–`0050` and a receipt into #1; expect 201 each time.
2. Expect the receipt's `Location` header to point to it, and its line to count 50 serials.
3. Allocate 0011–0030 to #2; expect 201.
4. List #2's pending allocations; expect this one. List its confirmed ones; expect none.
5. Adjust it to another agent with the same serials; expect 204, and the new agent and the reason in the allocation.
6. Confirm as #2; expect 204. Adjust again; expect 409.
7. Expect #1 to hold 0001–0010 and 0031–0050, and #2 to hold 0011–0030.

**`Http_endpoints_map_fluent_validation_conflicts_and_missing_resources_to_api_responses`**
1. Create a template.
2. Post a receipt with no unit and no lines; expect 400 with errors on `ReceivingCustodianId` and `Lines`.
3. Post an allocation from #1 to #1 with only a start serial; expect 400 with errors on `ToCustodianId` and `SerialFrom`.
4. Confirm an unknown allocation with custodian 0; expect 400.
5. Post an adjustment with no sender, reason or lines; expect 400 on those fields. Read an unknown receipt and allocation, and adjust and confirm an unknown allocation; expect 404 each time.
6. Post a valid receipt; expect 201.
7. Allocate serials #1 does not hold; expect 409.
8. List allocations; expect none.

### 1.12 Stock races (`Custody/CustodyConcurrencyTests.cs`)

Setup: a new seeded database per test. `SaveRaceInterceptor` runs a second HTTP request after the first one has read stock but before it saves, so each race happens the same way every run.

**`Racing_quantity_allocations_let_one_win_and_keep_the_total_balance`**
1. Receive 100 into #1, then start a second allocation of 60 while the first is being saved; expect it to wait for its number.
2. Expect one 201 and one 409, with 40 available and 60 in transit.

**`Racing_allocations_of_the_same_serials_let_only_one_win`**
1. Race two allocations of `RC-0011`–`0020`; expect one 201 and one 409, and the range in transit once.

**`Serials_merged_into_a_holding_survive_a_racing_allocation_of_that_holding`**
1. #2 holds 0001–0010 and allocates it while a confirmation grows that holding to 0001–0020.
2. Expect the allocation to get 409 and #2 to still hold all 20 serials.

**`First_delivery_racing_a_receipt_into_the_same_custodian_reports_a_stock_conflict_and_succeeds_on_retry`**
1. Race a confirmation with a receipt into #2; both create #2's first balance. Expect the later one to get 409.
2. Retry it; expect both quantities in #2 and nothing left in transit.

**`Confirmation_waits_for_a_running_adjustment_and_is_refused_if_the_recipient_has_not_seen_it`**
1. Confirm while an adjustment from 10 to 7 is saving; expect the confirmation to wait, then get 409 because the recipient had seen no adjustment.
2. Confirm again having seen one; expect 204 and 7 in #2.

**`Adjustment_waits_for_a_running_confirmation_and_is_refused`**
1. Adjust while a confirmation is saving; expect it to wait, then get 409, with the original 10 in #2.

**`Allocation_for_a_request_waits_for_whoever_is_closing_it_and_is_refused`** (3 cases)
1. Start an allocation for a request while another allocation, a rejection or a withdrawal is being saved; expect it to wait.
2. Expect 409, and only the first allocation's stock reserved.

**`Rejection_waits_for_a_running_allocation_and_is_refused`**
1. Reject a request while an allocation for it is being saved; expect the rejection to wait, then 409. Expect `ALLOCATED`.

**`Racing_receipts_of_overlapping_serials_let_only_one_win`**
1. Race receipts of `RC-0001`–`0010` and `RC-0010`–`0019`; expect one 201 and one 409 naming the overlap, with 0001–0010 in stock once.
2. Receive 0011–0020; expect 201, because ranges may touch.

**`Racing_receipts_of_one_print_batch_never_exceed_its_quantity`**
1. Start a receipt of 60 from a batch of 100 while another receipt of 60 is being saved; expect it to wait.
2. Expect 201 for the first, 409 naming the batch quantity for the second, and 60 in stock.

**`Changing_a_print_batch_waits_for_a_running_receipt_of_its_stock_and_is_refused`** (2 cases: `edit`, `delete`)
1. Start receiving 60 of a batch of 100, and change the batch before the receipt is saved; expect the change to wait.
2. Expect 201 for the receipt, 409 for the change, and the batch still at 100.

**`Receipts_that_deadlock_on_each_others_serials_report_a_conflict`**
1. A second database session inserts 0011–0020 without committing, and a receipt of 0001–0010 and 0011–0020 waits for it.
2. That session then inserts 0001–0010, so each waits for the other and PostgreSQL cancels the receipt.
3. Expect 409 asking the user to reload, and no stock.

### 1.13 Recall rules (`Custody/RecallTests.cs`)

Setup: a new migrated database per test, using the seeded hierarchy 1 → 2 → 101 → 201 and 1 → 3 → 102. "Conflict" means `CustodyConflictException`.

**`Serialized_recall_moves_stock_only_on_confirmation_and_merges_it_back`**
1. #1 holds serials 41–100 and #2 holds 1–40. #1 requests 40; expect no stock change.
2. #2 returns 31–40 and 1–30; expect both in transit, locked by the recall only, and #1 unchanged.
3. #1 confirms; expect #2 empty, #1 holding one range 1–100, and both usernames stamped.

**`Quantity_recall_may_return_less_with_a_reason_and_then_closes`**
1. #1 requests 50. #2 returns 30 without a reason; expect a validation error on `ShortfallReason` and no stock change.
2. #2 returns 30 with a reason and #1 confirms; expect 30 moved and the reason kept.
3. #2 tries to return the other 20; expect a conflict, because the recall is closed.

**`Sent_back_return_restores_stock_and_keeps_both_attempts`**
1. #2 returns serials and quantity stock; #1 sends it back with a reason.
2. Expect all of #2's stock available again and the recall back in `REQUESTED`.
3. #2 returns fewer serials and #1 confirms; expect only those moved and both attempts in the history.

**`Each_step_is_allowed_only_from_its_status_and_by_its_own_side`**
1. In every status, try each of return, confirm, send back, cancel and reject from the wrong side, and each step that status does not allow; expect conflicts.
2. Expect only the confirmed recall to have moved stock, and an unknown id to return `false`.

**`Only_the_direct_superior_can_recall`** (5 cases: grandparent, sibling, own superior, another branch, itself)
1. Expect a conflict and no recall saved.

**`Requests_cannot_exceed_available_stock_minus_other_open_requests`**
1. #2 has 130 available and 20 in transit. Request 131; expect a conflict.
2. Request 100, then 31; expect the second to conflict. Request 30; expect success.
3. Reject the first recall; expect its 100 to be requestable again.
4. Use an unknown custodian and an unknown template; expect validation errors.

**`Invalid_return_lines_are_rejected_with_their_line_number_and_leave_stock_unchanged`**
1. Pair a valid line with a wrong prefix, wrong length, reversed range, missing serials, wrong count or template not requested; expect a validation error on that line's field.
2. Pair it with serials held by #1, in transit, partly in transit or overlapping, or return more than requested; expect conflicts.
3. Expect stock and the recall unchanged.

**`Requests_do_not_reserve_stock_so_a_return_is_checked_again`**
1. #1 requests 80 of #2's 100, then #2 allocates 50 away.
2. Return 80; expect a conflict. Return 50 with a reason; expect success.

**`Recall_and_allocation_in_transit_for_one_template_settle_independently`**
1. Put an allocation and a recall of the same templates in transit from #2.
2. Confirm the recall; expect the allocation still in transit. Confirm the allocation; expect both sides correct.

**`Recalled_stock_can_be_lent_to_a_sibling_but_a_retired_template_only_comes_back`**
1. Recall from #2 and allocate to #3, the AC08 loan path; expect #3 to hold the serials.
2. Retire the template and recall again; expect success. Allocate it; expect a conflict.

**`Branch_locked_stock_comes_back_to_its_owner_but_no_higher`**
1. #1 recalls a template owned by #2; expect a conflict.
2. #2 recalls it from #101; expect it back in #2.

**`Upgrading_a_database_with_an_allocation_in_transit_keeps_it_confirmable`**
1. Go back to the schema before recalls and insert an allocation with serials in transit.
2. Migrate forward, confirm that allocation, then recall the same serials; expect #1 to hold everything as one range.

**`Tracking_settings_lock_once_stock_is_received_so_an_open_recall_can_still_be_confirmed`**
1. Change a template's serial schema and change it back before any stock arrives; expect both to work.
2. Receive 30 serials, move them to #2, then request and return 10.
3. Change the tracking mode, then the serial schema; expect `CatalogConflictException` both times.
4. Rename the template; expect it to work.
5. Confirm the recall; expect #1 to hold 1–10.

**`Recall_stranded_by_an_earlier_tracking_change_can_still_be_confirmed`**
1. #2 returns serials 1–10, then the template is switched to quantity tracking directly in the database, as older data may contain.
2. #1 confirms; expect #1 to hold 1–10 and #2 to hold 11–30.

### 1.14 Recall API (`Custody/RecallApiTests.cs`)

Setup: a new seeded database per test with a quantity template, 40 units at #1 and 60 at #2. `kt.tsc` acts for #1 and `qldl.angiang` for #2. Races use `SaveRaceInterceptor` (see 1.11).

**`Http_flow_stamps_the_signed_in_users_and_filters_the_list`**
1. Create a recall; expect 201, its `Location`, and list filters that find or exclude it.
2. Return, send back, return again and confirm, with false usernames in two bodies; expect 204 each time, the real usernames stored and 50 units moved.

**`Errors_map_to_400_404_and_409`**
1. Send missing fields, a due date before the request date, or two lines for one template; expect 400.
2. Request too much or confirm too early; expect 409.
3. Send a blank reason; expect 400. Use an unknown id on every route; expect 404.

**`Recall_endpoints_need_a_session_and_writes_need_custody_operator`**
1. Expect 401 without a session and 403 for a user with no role, on every route tried.
2. A `catalog_editor` can read the list; expect 403 on every write.

**`Return_racing_an_allocation_of_the_same_stock_gets_409`** and **`Cancel_racing_a_return_gets_409_and_stock_stays_in_transit`**
1. Expect the request that saves first to win, the other to get 409, and stock to match the winner.

**`Second_request_for_the_last_stock_waits_for_the_first_and_gets_409`**
1. Send a second request for 40 while the first is saving 40 of the 60 available; expect it to wait.
2. Expect 201 for the first, 409 for the second, and one recall saved.

### 1.15 Stock movements (`Custody/CustodyStockTests.cs`, `Custody/RandomStockMovementTests.cs`)

Setup: a new migrated database per test. These call `CustodyStock` directly, with made-up templates and no catalog data.

**`Random_movements_never_create_lose_or_overlap_stock`** (3 classes, one per random seed, so they run in parallel)
1. Run 120 random steps: receive stock, reserve it for an allocation or a recall, and release it to the receiver or back to the giver, or release it and reserve different lines in the same save. Some reservations ask for more than the giver has; expect `CustodyConflictException`.
2. After every step, compare each serial's holder and voucher, and each custodian's balance, with a simple model kept by the test.
3. Expect available ranges that touch to be one holding, and `CountAvailableAsync` to match.
4. Expect every kind of step to have happened at least once.

**`A_shortage_names_the_line_and_what_is_left`**
1. Reserve two lines of 60 from 100 units; expect a message naming line 2 and the 40 left.
2. Reserve serials only partly in stock; expect a message naming the line and the serials.

**`Only_the_lines_that_were_reserved_can_be_released`**
1. Release with a line missing, a shorter serial range, or a larger quantity; expect `InvalidOperationException` each time.

**`Stock_cannot_be_reserved_for_a_voucher_that_is_not_being_saved`**
1. Reserve for an allocation that was not added to the context; expect `InvalidOperationException`.

### 1.16 Allocation adjustments (`Custody/AllocationAdjustmentTests.cs`)

Setup: a new migrated database per test, with serials 1–30 and 100 units at #1. Adjusted allocations start as #1 → #2.

**`Adjustment_moves_the_reserved_stock_and_keeps_what_the_allocation_said_before`**
1. Allocate serials 11–20 and 90 units, then adjust to #3 with 16–25 and 95 units; expect 11–15 back in stock and 95 units in transit.
2. Adjust again to serials 1–30 only; expect all units back.
3. Expect the new recipient and agent, and both adjustments with their reason, user and previous recipient, agent and lines.
4. Confirm as #2; expect a conflict. Confirm as #3; expect it to hold 1–30. Adjust again; expect a conflict.

**`Refused_adjustments_change_nothing`**
1. Adjust as the recipient, to a grandchild, with overlapping lines, with 101 units, or with serials held by another allocation; expect conflicts, naming the line for shortages.
2. Leave out the reason or the lines, or name an unknown recipient; expect a validation error on that field. Use an unknown id; expect `false`.
3. Expect stock and the allocation unchanged.

**`Retired_template_can_be_corrected_but_not_added`**
1. Allocate serials, then retire both templates.
2. Add a line of the other template; expect a conflict. Reduce the serials; expect success.

### 1.17 Allocation requests (`Custody/AllocationRequestTests.cs`)

Setup: a new migrated database per test, with serials 1–100 of one template and 100 units of two others at #1.

**`Superior_allocates_what_was_asked_or_less_and_the_request_closes`**
1. As #2, request 40 serials and 30 units; expect it to go to #1 and reserve nothing.
2. Allocate 40 serials in two ranges, one counted in books, and 20 units; expect the request to be `ALLOCATED` and to show the allocation.
3. Allocate against it again, reject it or withdraw it; expect conflicts. Confirm the allocation; expect success.

**`Allocation_that_does_not_answer_the_request_is_refused_and_leaves_it_open`**
1. Allocate a template that was not requested, one serial too many, or to another custodian; expect conflicts, naming the line. Use an unknown request; expect a validation error.
2. Use up the stock, then allocate; expect a conflict. Expect the request still open and only the other allocation saved.

**`Adjustment_keeps_the_custodian_that_asked_but_records_what_was_really_given`**
1. Adjust an allocation made for a request to another recipient; expect a conflict.
2. Adjust it to more than was requested; expect success, because an adjustment records what was handed over.

**`Open_request_can_be_rejected_by_the_superior_or_withdrawn_by_the_requester`**
1. Reject as someone other than the direct superior, or withdraw as someone other than the requester; expect conflicts. Leave out the reason; expect validation errors.
2. Reject one request and withdraw another; expect the status, reason and user to be kept. Close one again; expect a conflict.
3. Filter the list by superior, requester and status.

**`Invalid_requests_are_refused`**
1. Leave out the lines, repeat a template, ask for 0, or use an unknown custodian or template; expect a validation error on that field.
2. Ask as headquarters, or ask for a retired template or one locked to another unit; expect conflicts. Ask from below the owner unit; expect success.

### 1.18 Temporary declarations (`Custody/TemporaryDeclarationTests.cs`)

Setup: a new seeded database per test with a serialized template (`TD-0001`–`0100`) and a quantity template (100 units) received at #1, then moved down the chain: #2 gets 1–40 and 50 units, and passes 1–20 and 30 units to #101. The stock arrives on 10 December 2026 and sales are dated 11 December unless stated otherwise.

**`Declared_stock_leaves_the_available_stock_and_cancelling_brings_it_back`**
1. #2 declares serial 5, serials 8–10 and 12 units sold by #101; expect those issued, the rest available, and the source, issue time and user recorded.
2. #2 cancels with a reason; expect all of #101's stock available again as one range, and who cancelled and why recorded.

**`Issued_stock_cannot_be_declared_again_allocated_or_recalled`**
1. Declare all 20 serials and 25 of the 30 units.
2. Declare a serial again, declare 6 units, recall a serial, and allocate one #2 has sold; expect a conflict each time and stock unchanged.

**`Stock_in_transit_cannot_be_declared_and_an_open_recall_cannot_take_back_what_was_sold`**
1. Return 1–10 for a recall, which puts them in transit, and declare 10; expect a conflict.
2. Request another recall of 10, then declare 20. Return 11–20; expect a conflict. Return 11–19 with a reason; expect success.

**`Only_the_holder_or_a_unit_above_it_can_declare`** (6 cases: direct superior, headquarters, the holder, a unit below the holder, another branch, an unknown unit)
1. Expect the first three to succeed, and a conflict with nothing saved for the others.

**`Invalid_lines_name_the_field_and_leave_stock_unchanged`**
1. Pair a valid line with a wrong prefix, missing serials, a quantity that does not match its serials, a missing quantity, serials on a quantity template or an unknown template; expect a validation error on that field of line 2.
2. Declare overlapping lines, or serials the unit does not hold; expect conflicts. Use an unknown holder; expect a validation error.
3. Expect stock unchanged.

**`Only_the_declaring_unit_can_cancel_and_only_once`**
1. Cancel as #1 and as #101; expect conflicts. Cancel as #2; expect success, then a conflict the second time. Expect an unknown id to return `false`.
2. Declare the same serials again; expect success.

**`A_late_report_can_be_declared_after_the_template_is_retired`**
1. Retire the template and declare a serial; expect it issued.

**`Finding_a_serial_shows_its_holder_and_status_across_units_and_templates`**
1. Retire the template, reuse its serial schema on a new one and receive the same serials at #3. Declare serial 5 of the first.
2. Find serial 5; expect both, one issued at #101 with its declaration and one available at #3.
3. Look up a serial never received, a badly formatted one and a blank; expect nothing.

**`Stock_cannot_be_declared_sold_before_the_unit_held_it`**
1. Declare a serial, then a unit, sold by #101 the day before its stock arrived, and a unit sold by #1 before its receipt; expect conflicts and stock unchanged.
2. Declare one of each on the day of arrival; expect the usage report to be empty the day before and to close at 19 and 29 that day.

**`A_backdated_sale_cannot_use_stock_that_replaced_what_was_sold_in_between`**
1. Sell 25 of #101's 30 units on 11 December and deliver 20 more on 13 December. Declare two lines of 3 units sold on 10 December; expect a conflict saying only 5 are covered.
2. Declare 5 on 10 December and 20 on 13 December; expect success, and no unit left to report on 12 December.

### 1.19 Temporary declaration API (`Custody/TemporaryDeclarationApiTests.cs`)

Setup: a new seeded database per test with 20 serials moved from #1 to #2. `kt.tsc` acts for #1. The race uses `SaveRaceInterceptor` (see 1.11).

**`Http_flow_stamps_the_signed_in_user_and_finds_the_serial`**
1. Declare a serial; expect 201, its `Location`, the real username, and the serial search to show it issued by phone.
2. Cancel; expect 204, list filters that find or exclude it, and the serial available again.

**`Errors_map_to_400_404_and_409`**
1. Send missing units, a future issue time, an unknown source and no lines; expect 400 naming each field.
2. Declare a serial sold before the unit held it, declare one twice, or cancel from another unit; expect 409. Cancel with a blank reason; expect 400. Use an unknown id; expect 404.

**`Declaration_endpoints_need_a_session_and_writes_need_custody_operator`**
1. Expect 401 without a session and 403 for a user with no role, on every route.
2. A `catalog_editor` can list, open and search; expect 403 on every write.

**`Declaring_a_serial_that_is_being_allocated_at_the_same_time_gets_409`**
1. Allocate a serial while its declaration is being saved; expect the allocation to win, 409 for the declaration, and nothing declared.

### 1.20 Usage report (`Custody/UsageReportTests.cs`)

Setup: a new seeded database per test. #1 receives 100 serials (`UR-0001`–`0100`) and 100 units on 1 November 2026. #2 confirms 1–40 and 50 units at 23:30 on 30 November, Vietnam time, and #101 confirms 1–20 and 30 units at 00:30 on 1 December.

**`Movements_count_in_the_vietnam_day_they_happened_and_carry_into_the_next_period`**
1. Declare 5 serials and 12 units sold by #101 in December.
2. Report on #2 for November; expect only #2's receipts. Report for December; expect them as its opening stock, the stock passed to #101, and #101's receipts and issued stock.
3. Report on #1 and #101; expect the headquarters figures, and only #101 for the unit with nothing below it.

**`Cancelled_unconfirmed_and_sent_back_vouchers_do_not_count_and_closing_matches_the_stock_held`**
1. Cancel a declaration, leave an allocation to #101 unconfirmed, and send back a recall return; return it again and expect nothing counted until the superior confirms.
2. Confirm; expect the recall under #2 and the return under #101.
3. Expect every closing figure to equal the stock the unit holds, in transit included and issued excluded.

**`A_period_that_ends_before_it_starts_or_an_unknown_unit_is_rejected`**
1. Report on a unit that never held stock; expect no rows.
2. Reverse the dates, then use an unknown unit; expect validation errors.

### 1.21 Retail agent API (`Custody/RetailAgentApiTests.cs`)

Setup: a new seeded database per test. `kt.tsc` acts for #1.

**`Agents_are_found_by_code_name_or_contract_number_with_an_exact_code_first`**
1. Register `DL-10` under #101 with a contract and ` dl-1 ` under #3 without one; expect the code trimmed and in capitals.
2. Search by code, name and contract number; expect the exact code first and `%` to match nothing.
3. Filter by #2; expect the agent of the unit below it, and nothing with `includeUnitsBelow=false`. Filter by active contract; expect each agent once. Ask for page 2; expect the second agent.

**`Contract_status_follows_its_dates`** (6 cases)
1. Add a contract that is open-ended, for today only, not started, ended, ending tomorrow or ended today.
2. Expect `ACTIVE`, `ACTIVE`, `UPCOMING`, `EXPIRED`, `ACTIVE` and `TERMINATED`, and only active contracts to match the filter.

**`An_agent_can_be_renamed_moved_and_given_a_new_contract_after_termination`**
1. Rename and move an agent. Terminate the contract; expect 204, then 409 the second time.
2. Add a new contract; expect it first and active, with who ended the old one and why.

**`Errors_map_to_400_404_and_409`**
1. Send blank fields, a contract that ends before it starts, an unknown unit, a termination before the start or without a reason; expect 400.
2. Reuse an agent code or contract number; expect 409. Use an unknown agent; expect 404.

**`Reads_need_a_business_role_and_writes_need_custody_operator`**
1. Expect 401 without a session and 403 for a user with no role, on every route, the usage report included.
2. A `catalog_editor` can read; expect 403 on every write.

**`Usage_report_query_errors_are_400`**
1. Leave out the end date, then reverse the dates; expect 400. Send a correct query; expect the unit and dates back.

### 1.21a Agent transfers (`Custody/AgentTransferTests.cs`)

Setup: a new database per test. #2 holds serials 1–20 and 30 units, and manages two agents with an open-ended contract.

**`Handed_out_stock_is_tracked_per_agent_and_what_is_unsold_comes_back`**
1. Hand serials and units to both agents over three slips; expect each range and count under its agent, and the rest available.
2. Take back serials 4–7 and all 12 units from the first agent; expect them available, the rest still with the agents, and three slips listed for that agent.

**`Certificates_an_agent_sold_are_issued_and_cancelling_returns_them_to_the_agent`**
1. Declare 2 serials and 5 units sold by the agent; expect them issued, the agent's holding reduced and the unit's available stock unchanged.
2. Find a serial the agent still holds; expect the agent named. Cancel the declaration; expect everything back with the agent.

**`Stock_with_an_agent_cannot_be_used_by_anyone_else`**
1. Hand out 10 serials and 25 units. Hand them to, take them from or declare them for the other agent, declare them for the unit, allocate them, recall more than is left, or take back more than was given; expect a conflict each time.
2. Expect stock unchanged.

**`Handing_out_needs_a_contract_in_force_on_that_day`** (6 cases)
1. Hand out 5 days ago to an agent whose contract is open-ended, ends that day, starts a day later, ended a day earlier, was terminated that day, or does not exist.
2. Expect the first two to succeed and the rest to conflict.

**`A_former_agent_can_still_report_sales_and_return_stock`**
1. Hand out 10 serials, terminate the contract and retire the template.
2. Declare 4 sold and take 6 back; expect both to succeed. Hand one out again; expect a conflict.

**`An_agent_belongs_to_one_unit_and_cannot_move_while_holding_stock`**
1. Hand #2's stock to an agent of #101; expect a conflict.
2. Move an agent that holds units, then one that holds a serial; expect a conflict, while a rename succeeds. Once nothing is unsold, expect the move to succeed.

**`The_usage_report_keeps_unsold_stock_with_agents_in_the_units_stock`**
1. Hand out 10 of 20 serials and declare 4 sold; expect 4 issued and 16 left.

**`Invalid_slips_name_the_field_and_leave_stock_unchanged`**
1. Send a line without serials or quantity, an unknown template or agent, an unknown direction and a future date; expect the error on that field.
2. Send overlapping lines, then one line beyond the stock; expect a conflict, stock unchanged and no slip.

### 1.21b Agent transfer API (`Custody/AgentTransferApiTests.cs`)

Setup: a new seeded database per test. #2 holds 20 units and manages one agent under contract.

**`Each_unit_hands_out_only_its_own_stock_and_headquarters_only_views_it`**
1. As #2's operator, hand out 5 units; expect 201 and a link to the slip.
2. Read the slip, list slips and hand out from #2 as each user. Expect #2's `catalog_editor` and headquarters to read but get 403 on the write; #3 and #101 to get 403 and an empty list; an anonymous user to get 401.
3. Expect the slip to name its recorder and agent, and the stock to show 14 available and 6 with the agent.

**`Errors_map_to_400_404_and_409`**
1. Send an invalid slip; expect 400 naming four fields. Read an unknown slip; expect 404.
2. Hand out more than is left; expect 409.

**`Selling_the_last_units_while_handing_them_out_gets_409`**
1. Declare all 20 units sold just before a slip for the same units is saved.
2. Expect 409 for the slip, no slip saved and nothing with the agent.

### 1.21c Unit removal (`Custody/CustodianMigrationTests.cs`)

**`Removing_the_sales_officer_keeps_the_unit_only_while_data_refers_to_it`** (2 cases)
1. Go back to the migration before unit 201 was removed, with or without an agent under that unit, then migrate again.
2. Expect the unit gone when nothing refers to it, and kept otherwise.

### 1.21d Voucher codes (`Custody/VoucherCodeTests.cs`)

Setup: a new migrated database per test with a quantity template and a print batch of 1000.

**`Each_kind_of_voucher_numbers_itself`**
1. Record two receipts, then one allocation, request, agent transfer and recall.
2. Expect `PN`, `CP`, `DN`, `GDL` and `TH` codes with the current year, each kind counting from 0001.

**`Numbering_skips_a_code_typed_before_codes_were_automatic`**
1. Insert a receipt that already uses this year's first code, then record one; expect the second code.

**`A_refused_voucher_leaves_no_gap_in_the_numbering`**
1. Allocate more than the stock; expect a conflict. Allocate again within it; expect the first code.

**`Receipts_recorded_at_the_same_time_get_different_codes`**
1. Record five receipts at once; expect codes 0001 to 0005, each used once.

### 1.22 Paging (`Pagination/PagedListTests.cs`)

These are plain unit tests with no database.

**`Resolve_falls_back_to_the_first_page_and_clamps_the_page_size`** (4 cases)
1. Resolve a raw page and size: none, `2/50`, `0/0` and `-3/5000`.
2. Expect the defaults, `2/50`, `1/1` and page 1 with the maximum size.

**`Empty_result_has_no_pages`**
1. Build an empty list with a total of 0.
2. Expect 0 pages and no neighbours.

**`Full_page_in_the_middle_has_both_neighbours`**
1. Build page 2 of 65 rows, 20 per page.
2. Expect 4 pages, with a previous and a next page.

**`Partly_filled_last_page_has_no_next_page`**
1. Build page 3 of 45 rows, 20 per page.
2. Expect 3 pages, with a previous page but no next page.

**`Page_past_the_end_is_empty_and_keeps_the_page_metadata`**
1. Build page 5 of 45 rows, 20 per page.
2. Expect no items, the metadata kept, a previous page and no next page.

---

## 2. Frontend logic tests

These run in Node without a browser.

### 2.1 API client (`src/api/__tests__/api.test.ts`)

Setup: the axios transport is replaced by a stub that records requests and returns prepared responses. It is restored after each test.

**`normalizes PUT wrapper prefixes (Template., Batch., Printer.) and PascalCase nested paths`**
1. Normalize server field names such as `Template.Code` and `Lines[0].SerialFrom`.
2. Expect `code` and `lines[0].serialFrom`.
3. Build a field error map; expect messages keyed by the normalized names.

**`normalizes blank strings to null for optional fields`**
1. Normalize empty, whitespace, null and undefined values; expect null.
2. Normalize a padded string; expect it trimmed.

**`returns undefined on 204 No Content without unwrapping any envelope`**
1. Stub a 204 and confirm allocation 42.
2. Expect `undefined`, and a POST to `/custody/allocations/42/confirm`.

**`surfaces 400 validation errors with normalized fieldErrors and 409 conflicts cleanly`**
1. Stub a 400 and update a template; expect an `ApiClientError` with the message under `code`.
2. Stub a 409 and list templates; expect an `ApiClientError` with status 409 and the server's message.

**`shows the refusal to change a received print batch in the chosen language`**
1. Stub the 409 for a batch with received stock and delete a print batch; expect the Vietnamese message.
2. Switch to English and delete again; expect the English message.

**`reports network failures (no response) as ApiClientError with status 0`**
1. Stub a network error and list print batches.
2. Expect an `ApiClientError` with status 0.

**`serializes blank optional serials as null on stock receipt and allocation writes`**
1. Record a receipt with a blank attachment and blank serials.
2. Expect the new ID back, and those fields sent as null.
3. Create an allocation with a blank agent code and blank serials; expect those sent as null too.
4. Adjust an allocation with a padded reason, a blank agent code and blank serials; expect the reason trimmed and the blanks sent as null.
5. Submit an allocation request with a blank agent code and note; expect both sent as null.

**`puts every paging and filter option in the request params and returns the page`**
1. List templates with every filter set, then with only paging and sorting.
2. Expect exactly those parameters in each request.
3. Expect the returned items and paging data.

**`reads every template from the unpaged list`**
1. Load all templates.
2. Expect a request to `/catalog/certificate-templates/all` and both templates back.

**`reads, creates, updates and retires printers with trimmed payloads and normalized blanks`**
1. List all printers and a filtered printer page; expect requests to `/catalog/printers/all` and `/catalog/printers` with the query options.
2. Create and update a printer with padded strings and blank optional fields; expect trimmed values and `null` blanks.
3. Retire and fetch the printer; expect a `DELETE` to `/catalog/printers/7` and `RETIRED` back.

**`sends the template image upload as FormData with normalized fields`**
1. Upload a ply-2 image with a padded caption.
2. Expect `FormData` with the kind, ply number and trimmed caption.
3. Expect the correct image content URL.

**`builds OIDC redirect URLs, syncs csrfToken from /auth/me, clears it on logout, and notifies 401 listeners`**
1. Build the login and register URLs; expect encoded return URLs.
2. Stub a 401 and list print batches; expect an error and one call to the 401 listener.
3. Load the current user, then confirm an allocation; expect the request to carry that user's CSRF token.
4. Log out; expect a Keycloak logout URL, with the token still sent on the logout request.
5. Confirm an allocation again; expect no CSRF token on the request.

### 2.2 Real transport (`src/api/__tests__/transport-verify.test.ts`)

**`sends FormData as multipart with boundary and JSON as application/json`**
1. Start a local HTTP server that records requests, and point the client at it.
2. Upload an image, then confirm an allocation.
3. Expect the first request to be `multipart/form-data` with a boundary, and the second `application/json` with the right body.
4. Stop the server.

### 2.3 Batch list search (`src/features/batches/__tests__/batch-list-search.test.ts`)

**`asks for the first page of the default size when the URL says nothing`**
1. Parse an empty URL search and build the query.
2. Expect page 1, size 20 and no filters.

**`keeps every valid value of the URL`**
1. Parse a search with paging, a template, a printer and a date range.
2. Expect all of them in the query.

**`drops values the list cannot use and keeps the others`**
1. Parse page 0, an unlisted page size, a text template ID, an impossible date and a valid printer.
2. Expect the default paging and only the printer filter.

### 2.4 Recall helpers (`src/features/recalls/__tests__/recall-helpers.test.ts`)

| Test | Steps |
|---|---|
| `offers each side only the steps its status allows` | List the steps for the superior, the subordinate and another unit in each status; expect only what the server allows, and none once closed. |
| `marks only unreturned recalls past their due date as overdue` | Check the day after, the due date itself, a returned recall and one with no due date; expect only the first to be overdue. |
| `counts the latest return and ignores one that was sent back` | Count with no return, two returns, and one sent back; expect none, the last total, and none. |
| `sums available stock without what is in transit or issued` | Add up two available ranges, one in transit, one issued, one with an agent and two quantity balances; expect only available stock. |
| `cuts a suggested range to what is still owed` | Suggest from a long range and a short one; expect 20 serials, then the whole short range. |
| `knows the direct subordinates of each unit` | Look up #1, #2, #3 and #101; expect the hierarchy seeded in the database. |

### 2.5 Allocation request helpers (`src/features/requests/__tests__/request-helpers.test.ts`)

| Test | Steps |
|---|---|
| `offers each side only the steps an open request allows` | List the steps for the superior, the requester and another unit; expect only what the server allows, and none once closed. |
| `counts serials, not books, in what was allocated` | Count a template given as 2 books of 10 serials plus 5 serials; expect 25. Expect no figure before the allocation. |

### 2.6 Template list query (`src/features/templates/__tests__/template-list-query.test.ts`)

**`leaves "ALL" and blank filters out so the server applies none`**
1. Build a query with no filters.
2. Expect only paging and sorting.

**`sends the filters that are set, trimmed`**
1. Build a query with a padded search term, a line of business, a tracking mode and a status.
2. Expect all of them, with the search term trimmed.

**`tells filters apart by value, not by object`**
1. Compare a filter set with a copy; expect equal.
2. Compare it with a different set; expect not equal.

### 2.7 Form schemas (`src/schema/__tests__/form-schemas.test.ts`)

Setup: helpers build valid form values, and each test changes only what it checks. Template 6 is serialized (`AC-00001`) and template 7 is quantity-tracked.

| Form | Test | Steps and expected result |
|---|---|---|
| Template | `accepts a complete form and trims string values` | Parse a form with a padded code; expect it trimmed. |
| Template | `rejects empty required fields with per-field errors` | Clear the code and name; expect an error on each. |
| Template | `requires owner unit for BRANCH_LOCKED and serial schema for SERIALIZED` | Choose both modes without their dependent fields; expect the Vietnamese message on each. |
| Template | `rejects a non-positive integer version and ply count` | Try version 0, then ply count 1.5; expect both rejected. |
| Print batch | `accepts a valid serialized batch range` | Validate a correct batch; expect success. |
| Print batch | `requires and validates the serial range only for SERIALIZED templates` | Try no serials, then reversed serials; expect both rejected. Use the quantity template with no serials; expect success. |
| Print batch | `enforces a 3-character currency and non-negative unit cost` | Try currency `VN`, then cost -1; expect both rejected. |
| Receipt | `accepts a divisible serialized line` | Validate 100 serials as 10 units; expect success. |
| Receipt | `flags a non-divisible range on the quantity field` | Validate 100 serials as 7 units; expect the error on that line's quantity. |
| Receipt | `requires serials for SERIALIZED lines and forbids them for QUANTITY lines` | Omit serials on a serialized line, then add them to a quantity line; expect both rejected. |
| Receipt | `rejects a missing print batch` | Leave out the batch on a line; expect the error on that line's batch. |
| Receipt | `rejects an empty line array` | Validate a receipt with no lines; expect it rejected. |
| Allocation | `accepts a valid allocation` | Validate a correct allocation; expect success. |
| Allocation | `needs a reason only when adjusting` | Validate an adjustment with a blank reason; expect the error on the reason. Give one; expect success. |
| Allocation | `gives no more serials than were requested, over all lines` | Answer a request for 100 serials with one line of 100; expect success. Add a line with one more; expect the error on that line's quantity. |
| Allocation | `sends to a direct subordinate` | Send from #2 to #101; expect success. |
| Allocation | `does not send to …` (5 cases) | Send to itself, a sibling, its superior, a grandchild or another branch's department; expect the error on the recipient. |
| Allocation | `validates serial ranges per line like receipts` | Use a start serial with the wrong prefix; expect the error on that line's start serial. |
| Allocation request | `accepts a complete request` | Validate a correct request; expect success. |
| Allocation request | `rejects …` (3 cases) | Try no lines, a quantity of 0, or two lines for one template; expect the error on that field. |
| Recall request | `accepts a complete recall request` | Validate a correct request; expect success. |
| Recall request | `rejects a recall request with …` (3 cases) | Try a blank reason, a due date before the request date, or two lines for one template; expect the error on that field. |
| Recall return | `accepts returning …` (2 cases) | Return the requested 20 serials and 5 units, or less with a reason; expect success. |
| Recall return | `rejects returning …` (4 cases) | Return too many serials, too large a quantity, less without a reason, or a wrong prefix; expect the error on that field. |
| Temporary declaration | `accepts a complete declaration` | Validate a correct declaration; expect success. |
| Temporary declaration | `rejects a declaration with …` (8 cases) | Leave out the unit, time, source or lines, or use a future date, a wrong prefix, a reversed range or a quantity of 0; expect the error on that field. |
| Temporary declaration | `sends a single serial as a range of one and the local time as an instant` | Build the request from a line with no end serial; expect the start serial used for both ends, and the local date and time sent in UTC. |
| Agent transfer | `rejects a transfer with …` (5 cases) | Leave out the agent or lines, or use a future date, a wrong prefix or a quantity of 1.5; expect the error on that field. |
| Agent transfer | `sends serials or a quantity for each line` | Build a take-back slip with one line of each kind; expect only serials on the first and only a quantity on the second. |
| Agent | `registers an agent with or without a contract` | Parse an agent with no contract; expect success and the code trimmed. Add a contract that starts and ends on the same day; expect success. |
| Agent | `rejects an agent with …` (5 cases) | Try a blank name, no unit, a contract number without a start date, the reverse, or an end before the start; expect the error on that field. |
| Contract | `sends a contract without an end date as open-ended` | Build the request with a blank end date; expect null. |
| Contract termination | `ends a contract …` (3 cases) | End it on the first day, the last day, or any later day when it has no end date; expect success. |
| Contract termination | `does not end a contract …` (3 cases) | Try the day before, the day after, or a blank reason; expect the error on that field. |
| Login | `trims login username while preserving exact password characters` | Parse padded credentials; expect only the username trimmed. Try blank credentials; expect them rejected. |
| Register | `validates registration fields and password confirmation match` | Parse a valid padded form; expect success. Try mismatched passwords; expect an error on the confirmation. Try a bad username, email and short password; expect an error on each. |

### 2.8 Workspace store (`src/stores/__tests__/workspace-store.test.ts`)

Setup: the store is reset before each store test.

**`selects a valid custodian and clears stale allocatePrefill when switching custodians`**
1. Select custodian 2 and save an allocation draft.
2. Select 2 again; expect the draft kept.
3. Select 3; expect the draft cleared.

**`ignores non-positive or non-integer custodian IDs`**
1. Select 0, -1, 1.5 and NaN.
2. Expect no custodian selected.

**`consumes allocatePrefill once and clears it from the store`**
1. Save a draft and consume it; expect the draft back and the store cleared.
2. Consume again; expect null.

**`persists only selectedCustodianId via persist partialize`**
1. Select a custodian and save a draft.
2. Expect only the custodian ID in the data to be persisted.

**`resets selectedCustodianId and allocatePrefill`**
1. Select a custodian, save a draft and reset.
2. Expect both to be null.

The remaining tests check which custodian becomes active:

**`returns selected custodian when allowed for the user`**
1. Resolve selection 3 for a user allowed 2, 3 and 4.
2. Expect 3.

**`falls back to primaryCustodianId when selection is null or disallowed`**
1. Resolve no selection, then 99, for a user whose primary custodian is 3.
2. Expect 3 both times.

**`falls back to first allowed custodian or 1 when primaryCustodianId is null`**
1. Resolve for a user allowed 4 and 101 with no primary; expect 4.
2. Resolve for a user with no custodians, then with no user; expect 1.

**`lets a user select every custodian they view but act only where the permission reaches`**
1. For a user who views every custodian, expect all of them as choices. Resolve selection 4; expect 4. Resolve 99; expect the primary, 1.
2. Give `stock.receive` for #1 and `stock.recall` for #1 and #2. Expect only the recall to be allowed at #2, and nothing for `stock.allocate`.

**`keeps a member company and a department on their own custodian`**
1. For users assigned #2 and #101, expect only that custodian, and selection 1 to resolve to it.

**`filters documents by itself, its superior and its direct subordinates`**
1. Expect #1, #2 and #101 for company #2.

**`sees agents of itself and everything below it, and of any unit it may manage`**
1. Expect #2 and #101 for company #2, and also #3 once `agents.manage` covers it.

**`edits only the templates locked to it`**
1. Expect company #2 to edit a template locked to #2, but not one locked to #3 or a shared one.

### 2.9 Page numbers (`src/utils/__tests__/pagination.test.ts`)

Each test calls `buildPageNumbers(current, total)` and checks the buttons shown (`…` is an ellipsis).

| Test | Input | Expected |
|---|---|---|
| `lists every page when there are only a few` | 1 of 4; 3 of 5 | 1–4; 1–5 |
| `keeps the first and last page and the pages around the current one` | 10 of 20 | 1 … 8 9 10 11 12 … 20 |
| `does not show an ellipsis for the second page` | 1 of 20 | 1 2 3 4 5 6 … 20 |
| `shows the last page once when the window reaches it` | 20 of 20 | 1 … 16 17 18 19 20 |
| `does not show an ellipsis for a single missing page` | 17 of 20 | 1 … 15 16 17 18 19 20 |
| `shows nothing for an empty list` | 1 of 0 | nothing |

### 2.10 Serial ranges (`src/utils/__tests__/serial-range.test.ts`)

These keep the frontend consistent with the server's `SerialNumberCodec.cs`.

**`parses and formats every seeded serial schema kind accurately`**
1. For each of the seven seeded schemas, turn a serial into its sequence number.
2. Turn a sequence number back into a serial.
3. Expect exact matches, including leading zeros.
4. Loop over all schemas; expect each one's example serial to be number 1, so schemas added later are checked too.

**`rejects wrong width, prefix/suffix mismatches, non-digits, and reversed bounds`**
1. Check serials with too few or too many digits, a wrong prefix or suffix, a letter, and a missing space; expect no match.
2. Parse a range whose end is before its start; expect failure.

**`validates serialCount divisibility by quantity`**
1. Divide 2000 serials by 200; expect valid, 10 sheets per unit.
2. Try 25 by 2, 5 by 10 and 10 by 0; expect all invalid.

**`checks serial containment inside a holding range`**
1. Check a serial in the middle and at each end of a range; expect inside.
2. Check the serials just before and just after; expect outside.

**`splits multi-range expressions including hyphenated prefixes without breaking on prefix hyphens`**
1. Split two plain ranges; expect two ranges of 10.
2. Split two `OTO-` ranges written with `..`; expect two ranges.
3. Mix an `OTO-` range with an `AC-` serial; expect failure.
4. Split `AC-00001-AC-00010, AC-00025`; expect a range of 10 and a single serial.

### 2.11 Status colours (`src/utils/__tests__/status-tone.test.ts`)

**`gives every status of … its own colour`** (holdings, print batches, temporary declarations, allocations, allocation requests, recalls, agency contracts, templates, users)
1. Look up the colour of every status in the group; expect no two to match.

**`shows an unknown server status in grey`**
1. Look up a status that is not in the map; expect the same grey as `CANCELLED`.

### 2.12 Language store (`src/stores/__tests__/language-store.test.ts`)

Setup: the store is reset to Vietnamese before each test.

**`starts in Vietnamese, switches to English and resets`**
1. Read the language; expect `vi`. Switch to English; expect `en`.
2. Reset; expect `vi`.

**`persists only the language`**
1. Switch to English.
2. Expect only the language in the data to be persisted.

**`ignores a stored language the app does not support`**
1. Restore a stored `en`; expect English.
2. Restore `fr`, then nothing; expect Vietnamese both times.

### 2.13 Translation (`src/i18n/__tests__/translate.test.ts`)

Setup: the language is reset to Vietnamese before each test.

| Test | Steps and expected result |
|---|---|
| `shows the Vietnamese text without its context suffix by default` | Translate a key ending in `\|status` and one with a parameter; expect the plain Vietnamese text with the value filled in. |
| `shows the English text and tells apart meanings that share a Vietnamese word` | Switch to English; expect `Từ chối` to give the action "Reject" and the status "Rejected". |
| `picks the English singular or plural from the count` | Translate a line count of 1, 0 and 12; expect "1 line", "0 lines" and "12 lines". |
| `keeps the same placeholders in every English message` | Compare the placeholders of every key and its English text; expect them to match. |
| `translates form schema messages and leaves server messages unchanged` | Validate a recall without a reason in English; expect the English error. Pass a server message; expect it unchanged. |
| `switches number formats and helper messages with the language` | Format 1234567; expect `1.234.567`, then `1,234,567` in English. Parse a reversed serial range; expect the English error. |

### 2.14 Usage report search (`src/features/usage/__tests__/usage-report-search.test.ts`)

| Test | Steps and expected result |
|---|---|
| `covers the working unit from the first of the month to today when the URL says nothing` | Read an empty URL; expect the working unit, the first of the month and today. |
| `keeps the unit and period of the URL` | Read a full URL; expect the same values. |
| `drops values it cannot use and starts in the month of the end date` | Use a bad unit and 31 February with a valid end date; expect the working unit and the first of that month. |

### 2.15 Agent helpers (`src/features/agents/__tests__/agent-helpers.test.ts`)

| Test | Steps and expected result |
|---|---|
| `matches a typed code exactly, whatever its case and spacing` | Look up ` dl-ag-01 `; expect `DL-AG-01`. Look up part of a code; expect nothing. |
| `shows a contract without an end date as open-ended` | Describe a period with and without an end date; expect both dates, then "không thời hạn". |

### 2.16 Layout store (`src/stores/__tests__/layout-store.test.ts`)

Setup: the store is reset before each test.

**`shows the sidebar at first, hides it, shows it again and resets`**
1. Toggle the sidebar twice; expect it hidden, then shown.
2. Hide it and reset; expect it shown.

**`persists only whether the sidebar is hidden`**
1. Hide the sidebar.
2. Expect only that choice in the data to be persisted.

### 2.17 Agent stock (`src/features/agent-transfers/__tests__/agent-stock.test.ts`)

| Test | Steps and expected result |
|---|---|
| `separates what the unit can use from what each agent holds` | Count free stock for the unit and for each agent; expect only their own unsold stock, and nothing before the stock has loaded. |
| `lists one row per agent and template without what was sold` | List the stock with agents; expect three rows without the sold serials, and 8 units of the quantity template in total. |

---

### 2.18 Role form (`src/schema/__tests__/roleFormSchema.test.ts`)

- **`keeps the reach of every permission a role holds and leaves out the rest`**: two permissions go into the form and come back unchanged; the others show as not granted.
- **`refuses a role code Keycloak or the server would not accept`**: codes that are too short, or have capitals, accents, a leading digit or a dash, fail on the code field.

### 2.19 Receipt suggestions (`src/features/receipts/__tests__/receipt-suggestions.test.ts`)

| Test | Steps and expected result |
|---|---|
| `fills the first range still to receive` | Pick a batch with two ranges left; expect the first range and its number of units. |
| `moves on to the next range when another line already uses the first` | Pick the same batch on a second line; expect the second range. |
| `leaves the quantity blank when the range is not a whole number of units` | Leave 15 serials of units of 10; expect the range without a quantity. |
| `fills the quantity still to receive` | Pick a batch of 100 with 30 received; expect 70. |
| `works out the last serial from the first serial and the quantity` | Give a first serial and 2 units of 10; expect the serial 20 places in. |
| `suggests nothing when …` (3 cases) | Give input that cannot be received in full; expect a blank end serial. |

### 2.20 Theme store (`src/stores/__tests__/theme-store.test.ts`)

Setup: the store is reset to light before each test.

**`starts light, switches to dark and back, and resets`**
1. Switch the mode twice; expect dark, then light.
2. Switch to dark and reset; expect light.

**`persists only the theme`**
1. Switch to dark.
2. Expect only the mode in the data to be persisted.

**`ignores a stored theme the app does not support`**
1. Restore a stored `dark`; expect dark.
2. Restore `sepia`, then nothing; expect light both times.

### 2.21 Print batch serial suggestions (`src/features/batches/__tests__/batch-serial-suggestions.test.ts`)

| Test | Steps and expected result |
|---|---|
| `starts at the first serial when nothing was printed` | Give no batches; expect serial 1. |
| `starts after the highest printed serial` | Give two batches out of order; expect the serial after the highest one. |
| `suggests no first serial once the last one is printed` | Use up the format's last serial; expect blank. |
| `moves the last serial with a quantity of …` (3 cases) | Change the quantity up and down; expect the last serial to follow. |
| `counts as many serials per unit as the latest batch in the same unit` | Print 100 serials as 10 books; expect 5 more books to take 50 serials, and 5 sheets to take 5. |
| `suggests no last serial when …` (5 cases) | Give a range that overlaps, runs past the format, or cannot be worked out; expect blank. |

## 3. End-to-end tests

These drive the real app in a browser, against the real server, database and Keycloak.

### Shared setup

- **Address**: `http://localhost:5173`, or set `PLAYWRIGHT_BASE_URL`. Keycloak is expected at `http://localhost:8180`, or set `E2E_KEYCLOAK_URL`.
- **CI stack**: `e2e/stack/compose.yml` starts PostgreSQL, Redis, MinIO, Keycloak and the published server, which also serves the built web app, on the default addresses above. Its data is thrown away with the containers. It uses host networking, so Docker Desktop needs that setting turned on.
- **Time zone**: the browser runs in `Asia/Ho_Chi_Minh`, the zone the server uses to group stock movements by day. On a UTC runner, "today" in forms and reports would otherwise be the previous day from 00:00 to 07:00 Vietnam time.
- **In CI**: two parallel jobs run half of the tests each, on their own stack (`--shard`). When one fails, its `browser-test-report-<n>` artifact holds the Playwright report, traces, videos and container logs for 7 days.
- **One at a time, no retries**: tests share a database, and an active serial schema can belong to only one template.
- **Ids**: ids of created records come from the API response. Units, packaging units, printers and serial schemas are found by name in `support/reference.ts`.
- **Unique codes**: `runTag` adds a random suffix to codes and to the names of registered users and new roles, because data from earlier runs stays in the database. Stock totals are compared with a starting value for the same reason.
- **Login**: tests that open a page without logging in are signed in as `qlac.system`. Seeded users share the password `Qlac@123`.
- **Timeout**: 45 s per test; the quantity, serialized, recall, adjustment, request, review, declaration and agent stock tests allow 120 s, and the validation and print batch receiving tests 90 s.
- **Cleanup**: templates passed to `trackTemplate` are retired after the test, even if it fails. Receipts and allocations remain.
- **Browser errors**: a passing test fails if the page threw an uncaught exception.
- **Voucher codes**: the server makes them, so tests read the code of a saved voucher with `api.savedVoucher(...)`.
- **Print batches**: `api.receiveStock` records a print batch for each line that names none.
- **Page objects**: `e2e/pages/` holds the clicks and form filling for each screen.

### 3.1 Login and handover (`auth-and-user-journeys.spec.ts`)

**`Keycloakify React login/register theme redirects via OIDC PKCE, lands on pending-onboarding screen, and blocks business APIs with 403 until logged out`**
1. Open the app; expect login and register links.
2. Click login; expect the login form on Keycloak's address.
3. Submit a wrong password; expect an inline error.
4. Switch to the register tab, fill in a new user and submit.
5. Expect to return to the app on the "pending onboarding" card, showing the username.
6. Call `/auth/me`; expect authenticated, not onboarded, with both expiry dates.
7. Call the template list; expect 403.
8. Log out; expect the login link.

**`authenticated multi-user custody handshake (kt.tsc -> qldl.angiang) and RP-initiated OIDC logout`**
1. Log in as `kt.tsc`; expect the refresh token to expire after the access token.
2. Through the API, create a quantity template, receive 10 into #1 and allocate 4 to #2.
3. Log out, then log in as `qldl.angiang`.
4. Open pending allocations, confirm this one and expect it to leave the list.
5. Open confirmed allocations; expect it to show `qldl.angiang`.
6. Log out and call the stock API; expect 401.

### 3.2 Allocation adjustment (`allocation-adjustment.spec.ts`)

**`adjustment: correct a pending allocation -> stale confirmation refused -> confirm the new figures`**
1. Through the API, give #1 serials `250000001`–`250000100` and allocate the first 40 to #2 for agent `DL-CU`.
2. As #1, open the adjustment; expect the sender to be locked and the serials filled in. Change them to `250000011`–`250000030` and the agent to `DL-MOI`.
3. Save without a reason; expect a field error. Give one; expect 204.
4. Expect the row to show the new agent and one adjustment, and its history to hold the old agent and serials.
5. On the stock page, expect three ranges: available, in transit, available.
6. As #2, expect no adjust button. Open the confirm dialog; expect the reason and the new serials.
7. While it is open, adjust again through the API to `250000011`–`250000025`. Confirm; expect 409.
8. Close the dialog; expect the row to show two adjustments. Confirm again; expect 204 and #2 to hold those 15 serials.
9. As #1, expect the allocation to be `CONFIRMED` with no adjust button.

### 3.3 Allocation request (`allocation-request.spec.ts`)

**`allocation request: ask -> reject one -> allocate less than asked -> confirm`**
1. Through the API, give #1 serials `250000001`–`250000100`.
2. As #1, expect the page to be called "Duyệt đề nghị" and no button to make a request. As #2, send two requests for 40 serials; expect 201 and only a withdraw button.
3. As #1, expect the badge to match the waiting requests. Reject one without a reason; expect a field error. Give one; expect 204 and the row gone.
4. Allocate against the other; expect both units locked and the agent filled in. Pick the whole available range; expect it cut to 40 serials.
5. Change it to 41; expect a field error. Change it to 30; expect 201.
6. As #2, expect the rejection reason on one request, and the allocation code with 40 asked and 30 given on the other.
7. Confirm the allocation; expect #2 to hold `250000001`–`250000030`.

### 3.4 Print batch list paging (`batch-pagination.spec.ts`)

**`the server pages and filters the batch list, and the URL keeps the page`**
1. Create a template and 11 batches through the API.
2. Filter by that template; expect 11 rows. Set 10 rows per page; expect the newest 10, without the oldest.
3. Go to the next page; expect only the oldest batch, and the same total cost as on page 1.
4. Reload; expect the same page and filter. Go back, then forward; expect page 1, then page 2.
5. Delete the only batch on page 2; expect 204, a return to page 1 with 10 rows, no pager and a lower total cost.

### 3.5 Inquiry, roles and export (`inquiry-roles-and-export.spec.ts`)

**`expands 3-level receipt rollups, matches serial containment, enforces capability gating, and exports BOM CSV`**
1. Log in as `qldl.binhduong` (#3) and note the current stock totals.
2. Through the API, create a serialized template locked to #3 and a receipt with two lines of 50 serials at different prices.
3. On the receipts page, expect a total of 15.000 VND. Expand the receipt; expect the template group to show 10 units, 100 sheets and 2 lines.
4. Expand the group; expect two lines, 5.000 and 10.000 VND.
5. On the stock page, expect 100 more available serials and no change in transit.
6. Search `BM-00025`; expect the range containing it. Search `BM-00999`; expect no rows.
7. Export CSV; expect the right file name, a UTF-8 BOM (so Excel shows Vietnamese correctly), and the template and serials in the content.
8. Allocate `BM-00001`–`00050` to #102 through the API; expect no confirm button for the sender.
9. Log in as `pkt01.angiang`, who only has the custody role; expect no add, edit, retire or delete buttons on templates and print batches, and a read-only template sheet.
10. Log in as `pkt02.binhduong` (#102); expect a confirm button, and a sidebar badge matching the number of pending rows.
11. Confirm; expect the row to go and the badge to still match.

### 3.6 Quantity stock lifecycle (`quantity-lifecycle.spec.ts`)

**`hides serial fields, locks packaging unit to managementUnitId, sends null serials, and updates QuantityBalances`**
1. As the system user, switch to custodian #3 and note the available quantity.
2. Create a shared quantity template in the UI, then switch to user `qldl.binhduong`.
3. Record a print batch of 500 and pick it on a receipt; expect the quantity filled in, no serial fields and a locked packaging unit.
4. Submit; expect 201 with null serials in the request.
5. On the stock page, expect 500 available, 0 in transit, 500 in total.
6. Allocate 150 to #102, again with no serial fields and a locked unit; expect 201.
7. Expect 350 available, 150 in transit, 500 in total.
8. Export CSV; expect the right file name, a UTF-8 BOM, the in-transit column and the template.
9. Switch to `pkt02.binhduong` (#102); expect no balance for this template yet.
10. Confirm the allocation; expect it to leave the pending list and the badge to match.
11. Expect #102 to have 150 available.
12. Switch back to `qldl.binhduong` (#3); expect 350 available and nothing in transit.

### 3.7 Recall (`recall-lifecycle.spec.ts`)

**`recall: request -> short return -> sent back -> full return -> confirm`**
1. Through the API, give #1 serials `250000041`–`250000100` and #2 `250000001`–`250000040`.
2. As #1, request 30; expect 201 and only the cancel button.
3. As #2, expect the recall in the pending tab and the badge to match its rows.
4. Pick the suggested range; expect `250000001`–`250000030`. Reduce it to 20; expect a reason to be required. Give one and submit; expect 204.
5. On the stock page, expect that range in transit and the recall named as its lock.
6. As #1, send the return back with a reason. As #2, expect to see that reason, then return all 30.
7. As #1, confirm; expect the recall closed, both attempts listed and the CSV row to hold the final figures.
8. Expect #1 to hold two available ranges, `250000001`–`250000030` and `250000041`–`250000100`.

### 3.8 Routing and reload (`routing-and-persistence.spec.ts`)

**`preserves hash route, authenticated user, and custodian scope after page.reload()`**
1. Log in as `qldl.binhduong` and open the allocations page.
2. Reload; expect the same page, user and custodian (#3).
3. Open the print batches page by URL; expect it to load.
4. Open an unknown route; expect the stock page.

**`hides the sidebar, keeps it hidden after page.reload() and shows it again`**
1. Click the menu button in the header; expect the sidebar hidden and the button named "Hiện menu".
2. Reload; expect the sidebar still hidden. Click again; expect it shown.

**`switches to dark mode, keeps it after page.reload() and logout, and switches back`**
1. Click the mode button in the header; expect dark mode and the button named "Chế độ sáng".
2. Reload; expect dark mode. Log out; expect the sign-in screen still dark.
3. Click the button there; expect light mode.

### 3.9 Serialized stock lifecycle (`serialized-lifecycle.spec.ts`)

**`template -> print batch -> receipt auto-fill -> 3-way split allocation -> handover confirm -> adjacent merge`**
1. Create a serialized template using schema #1.
2. Record a print batch of 200 books, serials `250000001`–`250002000`; expect "Chưa nhập kho".
3. Start a receipt and pick that batch; expect the serials and quantity to fill in. Submit; expect 201.
4. On the stock page, expect one available range. Note the totals.
5. Click "Cấp phát" on the range; expect the allocation form with the range filled in.
6. Reduce it to 20 books, `250000101`–`250000300`, for #2, and submit; expect 201.
7. Expect status "Chờ xác nhận" and no confirm button for the sender. Expand the rows to see the line.
8. On the stock page, expect three ranges: available, in transit, available. Expect 200 serials to have moved to in transit.
9. Switch to `qldl.angiang` (#2), confirm the allocation, and expect the badge to match.
10. Expect the allocation to show "Đã xác nhận" and who confirmed it, and #2 to hold the range.
11. Switch back to `kt.tsc` (#1); expect two available ranges and nothing in transit.
12. Allocate the adjacent `250000301`–`250000400` to #2, and confirm as `qldl.angiang`.
13. Expect #2 to hold one merged range, `250000101`–`250000400`.

### 3.10 Template list paging (`template-pagination.spec.ts`)

**`the server pages, filters and sorts the template list`**
1. Create three templates through the API, so there are more than 10 in total.
2. Set 10 rows per page; expect rows 1–10.
3. Go to the next page; expect rows 11 onwards (at most 10) with none repeated. Go back, then use the page 2 button.
4. Focus "previous" and press Enter; expect page 1.
5. From page 2, search for this run's tag; expect a return to page 1 with exactly the three templates.
6. Click "Tìm mới"; expect the full list.
7. Sort by ID; expect the lowest ID the API returns first. Go to page 2; expect its first ID to be higher than the last on page 1.

### 3.11 Temporary declaration (`temporary-declaration.spec.ts`)

**`temporary declaration: find a serial -> declare it sold -> cancel`**
1. Through the API, move serials `250000101`–`250000110` from #1 to #2.
2. As #2, find `250000105`; expect it available at #2, with a button to declare it.
3. As #1, click "Khai báo đã bán" on the result; expect the form with that serial filled in.
4. Extend the range past the stock and submit; expect 409 and a banner. Clear the time; expect a field error.
5. Submit the single serial; expect 201, the search result to show it issued by phone, and the declaration in the list.
6. On #2's stock page, expect that serial issued and `250000101`–`250000104` available.
7. As #2, expect no cancel button. As #1, cancel with a reason; expect 204, the reason shown and the serial available again.

### 3.12 Role assignment (`user-role-assignment.spec.ts`)

Setup: creates the `e2e.admin` account in Keycloak if needed, sets its password and grants it `admin`.

**`a user registered through the UI starts without roles or a unit; an admin grants business roles (never admin) and a unit, which lets the user work on that unit only`**
1. Register a new user; expect "no role assigned" and "no unit assigned" on the pending card. Log out.
2. Log in as `e2e.admin` and search for the user; expect no roles and "not authorized".
3. Open the user; expect both business roles unticked, no `admin` option and a disabled save button.
4. Tick both roles and save; expect 204, a success message, both roles shown and still "not authorized".
5. Assign unit #4; expect 204, a success message, "authorized", and #4 as the only warehouse.
6. Close the sheet; expect the list to show the new roles.
7. Send `admin` as a role directly to the API; expect 400.
8. Log in as the new user; expect no pending card, #4 with no unit switcher, 200 for #4's stock and 403 for #1's.
9. Delete the user from Keycloak, even if the test failed.

### 3.12a Role matrix (`role-matrix.spec.ts`)

**`an admin creates a role, gives it to a user, changes what it may do, and deletes it once nobody holds it`** (90 s timeout)
1. Register a user. As `e2e.admin`, open the role page; expect the starting matrix.
2. Create a role with "Nhập kho" for the own unit; expect 201, the reach in the matrix and a history row naming the admin.
3. Give the user unit #4 and the role; expect 204 twice and the role's name on the user.
4. Replace "Nhập kho" with "Lập đề nghị cấp", and allow viewing every warehouse; expect 204 and the matrix to follow. Delete the role; expect 409 and a message that it still has users.
5. Log in as the user; expect `stock.request` for #4 only, #1's stock readable, a unit switcher, no link to the role page and 403 from its API.
6. Delete the user from Keycloak, then delete the role as the admin; expect 204, the column gone and the deletion in the history.

### 3.13 Validation and conflicts (`validation-and-conflicts.spec.ts`)

**`blocks invalid create/edit forms client-side, surfaces 409 conflicts, enforces post-print and retirement locks`** (90 s timeout)
1. Submit an empty template form; expect an error on the code field.
2. Create a serialized template using schema #6.
3. Edit it and clear the code; expect a field error. Rename it instead; expect 204 and the new name in the list.
4. Create a template with the same code and version; expect 409, an "already in use" banner and the form input kept.
5. Open the form again; expect schema #6 missing from the list and the unused #7 offered. Send a template with #6 through the API; expect 409.
6. Record a print batch for `AC-00001`–`00100`, then an overlapping one; expect 409 for the second with the input kept.
7. Edit the batch with currency `VN`; expect a field error. Change its price instead; expect 204.
8. Create a second batch and delete it; expect 204 and the row gone.
9. Open the template again; expect tracking mode and serial schema to be locked, because it has been printed.
10. Create a template locked to #2 with a print batch and receive it into #1; expect a warning, then 409, and no receipt saved.
11. Retire that template; expect "Đã ngưng", a read-only sheet, and no option for it on a new receipt.

---

## 4. Keeping this guide current

When you add, rename or change a test, update its entry here and the counts in the first table.

### 3.14 Allocation review (`allocation-review.spec.ts`)

**`allocation review: agent contract check -> usage of the requesting unit`**
1. Through the API, receive 100 units at #1, move 40 to #2 and declare 7 of them sold.
2. As #2, add an agent with a contract number but no start date; expect a field error. Clear the number; expect 201 and "Chưa có hợp đồng" in the list.
3. On a new allocation request, type an unknown agent; expect a warning. Type the agent's name and pick the suggestion; expect the code filled in and a warning that no contract is active. Send the request.
4. Add a contract to the agent; expect it active.
5. As #1, open the request; expect the active contract. Follow the link to #2's usage report; expect 40 received, 7 issued and 33 left, and a CSV with the template.
6. Search by contract number and terminate the contract without a reason; expect a field error. Give one; expect 204, the contract shown as terminated and no terminate button.

### 3.15 Unit tree (`unit-tree-scope.spec.ts`)

**`headquarters views every warehouse read-only, while a company and a department see only their own`** (90 s timeout)
1. As `kt.tsc`, open the new receipt page; expect #1 as the only receiving unit. Cancel, then switch to #2; expect no button to record a receipt, a stock page without errors, and 200 for #101's stock.
2. As `qldl.angiang`, then `pkt01.angiang`, expect no unit switcher, 200 for their own stock and 403 for three other units, and every custody page to load without an error banner.

### 3.16 Agent stock (`agent-transfer.spec.ts`)

**`agent stock: hand out -> declare part of it sold -> take back the rest`**
1. Through the API, receive serials `250000101`–`250000110` at #2 and add one agent with a contract and one without.
2. As #2, search for the agent without a contract; expect no match and a field error on submit. Pick the other one.
3. Hand out one serial more than the stock; expect 409. Hand out `250000101`–`250000106`; expect 201 and the range under the agent.
4. Click "Khai báo đã bán" on that row; expect the seller and first serial filled in. Declare two serials; expect the agent to keep `250000103`–`250000106`.
5. Take back the last two; expect 201 and `250000103`–`250000104` left with the agent.
6. Find `250000103`; expect it with the agent. Cancel the declaration; expect 204, and `250000101`–`250000104` with the agent on the stock page.

### 3.17 Print batch receiving (`print-batch-receiving.spec.ts`)

**`receives a print batch in two parts, suggests the remaining serials and creates the receipt codes`** (90 s timeout)
1. Through the API, record a batch of 100 serials; expect "Chưa nhập kho" in the batch list.
2. Pick it on the new receipt page; expect the whole range. Change the quantity to 40; expect the end serial to follow.
3. Type another end serial, then change the quantity to 30; expect the typed serial kept. Submit; expect 201 and a `PN` code in the message.
4. In the batch list, expect "Nhập một phần" and 30/100.
5. Start another receipt for the batch; expect the remaining 70 serials filled in. Submit; expect "Đã nhập đủ" in the list.

**`lists only the print batches of the template chosen on the receipt line`**
1. Through the API, create two quantity templates with one print batch each.
2. Open the new receipt page; expect both batches in the batch list while no template is chosen.
3. Choose the first template; expect only its batch. Pick it; expect a quantity of 100.
4. Choose the second template; expect the batch cleared and only the second one's batch in the list.

### 3.18 Print batch serials (`print-batch-serials.spec.ts`)

**`suggests unused serials for a new print batch and moves the last one with the quantity`**
1. Open the new batch form for a template never printed and enter 60; expect `250000001`–`250000060`. Change to 40; expect `250000040`. Save; expect 201.
2. Open the form again and enter 10; expect `250000041`–`250000050`.
3. Type another first serial; expect the last one to follow. Type another last serial and change the quantity; expect both typed serials kept. Save; expect 201.
