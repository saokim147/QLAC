# Role Matrix

Who may do what in QLAC, as the code enforces it today. For each endpoint's message and behaviour, see [API_CRUD_MATRIX.md](API_CRUD_MATRIX.md).

**A role decides what a user may do. The unit assigned to the user, and the reach of each permission, decide where.** Both a role and a unit are needed: a business role without a unit opens nothing.

## Reach

A role holds each permission with a reach, counted from the units assigned to the user:

| Reach | On screen | Covers |
|---|---|---|
| `OWN` | Đơn vị mình | The assigned units |
| `BELOW` | Đơn vị mình và cấp dưới | Those and every unit below them |
| `ALL` | Tất cả đơn vị | Every unit |

- When several roles hold the same permission, the widest reach counts. The reach of one permission never widens another.
- Whoever may act on a warehouse may also view it. `stock.view` opens more warehouses for viewing only, so its reach is `BELOW` or `ALL`; everyone views their own.
- `agents.manage` and `catalog.write` cover agents and templates, not warehouses, so they open no warehouse.
- For `catalog.write`, shared templates belong to headquarters: a role edits them when its reach covers #1.

The rest of this document describes the starting matrix, where every permission has reach `OWN`, except `agents.manage` with `BELOW`.

## Unit tree

| Level | Example | Views | Acts on |
|---|---|---|---|
| `admin` | — | Every warehouse | Every warehouse, and manages every user |
| Headquarters (#1) | `kt.tsc` | Every warehouse | Headquarters' warehouse |
| Member company | `qldl.angiang` (#2) | Its own warehouse, not its departments' | Its own warehouse |
| Department | `pkt01.angiang` (#101) | Its own warehouse | Its own warehouse |
| Sales officer | — | Not a user, so has no account | — |
| Retail agent | — | Not a user. Its managing unit records what it receives, sells and returns | — |

- A document between two units (allocation, allocation request, recall, temporary declaration) is visible to both sides and to everyone who views every warehouse. Each step needs a user who may act for the unit whose turn it is.
- The agent register is not stock. A unit views and manages the agents of itself and of every unit below it.
- A unit hands stock only to the agents it manages directly. That stock stays in the unit's warehouse, so whoever may view the warehouse also sees what each agent holds.
- The usage report covers the chosen unit and the units below it, limited to those the user may view. A serial lookup finds only serials in warehouses the user may view.
- Everyone onboarded reads the whole catalog. Printers, shared templates and their print batches are edited by headquarters, locked templates by the unit that owns them.

## Roles

Except for `admin`, roles are rows that an administrator edits on the "Vai trò & Quyền" page (table `access_role`). Each one is also a Keycloak realm role of the same name, which is how users hold it. QLAC ignores any other Keycloak role. A user may hold several; permissions add up.

The database starts with the two roles below. The tables in this document describe that starting matrix; the page shows the current one.

| Role | UI label | Purpose | Granted by |
|---|---|---|---|
| `admin` | Quản trị | Manages users and has every business permission | Startup bootstrap (default admin) or directly in Keycloak; never through QLAC's user administration |
| `catalog_editor` | Biên tập danh mục | Maintains certificate templates and print batches | An `admin`, on the "Người dùng" page |
| `custody_operator` | Nghiệp vụ ấn chỉ | Records receipts, allocation requests, allocations, recalls, temporary declarations, agent transfers, agents and agency contracts | An `admin`, on the "Người dùng" page |
| *(none)* | Chưa gán vai trò | Signed in, for example after self-registration, but has no business access | — |

## Permissions

These columns assume the user has a unit; `admin` needs none. `RoleMatrix` maps each role to its permissions, loaded from the database by `DatabaseRoleMatrixSource`, and code asks `ActorContext.Can(permission)`, or `Can(permission, custodianId)` to check the unit too. `ActorServiceExtensions` exposes every permission as an authorization policy of the same name. A business role without permissions can only read. `admin` holds every permission whatever the matrix says.

| Policy | Allows | No role | `catalog_editor` | `custody_operator` | `admin` |
|---|---|:---:|:---:|:---:|:---:|
| `OnboardedUser` | Reading | — | ✅ | ✅ | ✅ |
| `UserAdmin` | User administration | — | — | — | ✅ |
| `catalog.write` | Templates and print batches | — | ✅ | — | ✅ |
| `stock.view` | Viewing warehouses beyond the user's own | — | — | — | ✅ |
| `stock.receive` | Recording stock receipts | — | — | ✅ | ✅ |
| `stock.request` | Sending and withdrawing allocation requests | — | — | ✅ | ✅ |
| `stock.allocate` | Creating and adjusting allocations, rejecting requests | — | — | ✅ | ✅ |
| `stock.confirm` | Confirming a received allocation | — | — | ✅ | ✅ |
| `stock.recall` | Every recall step, on either side | — | — | ✅ | ✅ |
| `loss.report` | Reporting the unit's own lost or damaged certificates; its reach is always the own unit | — | — | ✅ | ✅ |
| `loss.approve` | Approving and rejecting loss and damage reports | — | — | ✅ | ✅ |
| `sales.declare` | Recording and cancelling temporary declarations | — | — | ✅ | ✅ |
| `agents.manage` | Agents and agency contracts | — | — | ✅ | ✅ |
| `agent_stock.transfer` | Handing stock to agents and taking it back | — | — | ✅ | ✅ |

`ActorContext.System` is the internal actor used at startup. It holds no role: being the system actor is what lets it act in every unit. It is not an admin, and nobody can sign in as it.

## Endpoints

Paths are relative to `/api/v1`. ✅ allowed, — refused with 403. Anonymous requests get 401 everywhere except the public `/auth` routes.

### Session

| Action | Endpoint | Anonymous | Any signed-in user |
|---|---|:---:|:---:|
| Current user and permissions | `GET /auth/me` | ✅ | ✅ |
| Sign in, register | `GET /auth/login`, `GET /auth/register` | ✅ | ✅ |
| Sign out | `POST /auth/logout` | 401 | ✅ |

### Catalog

| Action | Endpoint | No role | `catalog_editor` | `custody_operator` | `admin` |
|---|---|:---:|:---:|:---:|:---:|
| View templates | `GET /catalog/certificate-templates`, `/all`, `/{id}` | — | ✅ | ✅ | ✅ |
| View a template image | `GET /catalog/certificate-templates/{id}/images/{imageId}/content` | — | ✅ | ✅ | ✅ |
| Create a template | `POST /catalog/certificate-templates` | — | ✅ | — | ✅ |
| Update a template | `PUT /catalog/certificate-templates/{id}` | — | ✅ | — | ✅ |
| Retire a template | `DELETE /catalog/certificate-templates/{id}` | — | ✅ | — | ✅ |
| Upload a template image | `POST /catalog/certificate-templates/{id}/images` | — | ✅ | — | ✅ |
| Delete a template image | `DELETE /catalog/certificate-templates/{id}/images/{imageId}` | — | ✅ | — | ✅ |
| View print batches | `GET /catalog/print-batches`, `/all`, `/{id}` | — | ✅ | ✅ | ✅ |
| Record a print batch | `POST /catalog/print-batches` | — | ✅ | — | ✅ |
| Update a print batch | `PUT /catalog/print-batches/{id}` | — | ✅ | — | ✅ |
| Delete a print batch | `DELETE /catalog/print-batches/{id}` | — | ✅ | — | ✅ |
| View printers | `GET /catalog/printers`, `/all`, `/{id}` | — | ✅ | ✅ | ✅ |
| Create a printer | `POST /catalog/printers` | — | ✅ (#1) | — | ✅ |
| Update a printer | `PUT /catalog/printers/{id}` | — | ✅ (#1) | — | ✅ |
| Retire a printer | `DELETE /catalog/printers/{id}` | — | ✅ (#1) | — | ✅ |

### Custody

"Acting custodian" is the custodian the request must name. The user must also be allowed to act for it, otherwise the answer is 403. Naming a custodian the user may act for but whose turn it is not gives 409. Reads return only what the [unit tree](#unit-tree) lets the user view.

| Action | Endpoint | Acting custodian | No role | `catalog_editor` | `custody_operator` | `admin` |
|---|---|---|:---:|:---:|:---:|:---:|
| View custodian stock | `GET /custody/custodians/{custodianId}/stock` | — | — | ✅ | ✅ | ✅ |
| View stock receipts | `GET /custody/stock-receipts`, `/{id}` | — | — | ✅ | ✅ | ✅ |
| Record a stock receipt | `POST /custody/stock-receipts` | Any | — | — | ✅ | ✅ |
| View allocation requests | `GET /custody/allocation-requests`, `/{id}` | — | — | ✅ | ✅ | ✅ |
| Request an allocation | `POST /custody/allocation-requests` | Any unit with a superior; headquarters has none and gets 409 | — | — | ✅ | ✅ |
| Withdraw a request | `POST /custody/allocation-requests/{id}/withdraw` | Requester | — | — | ✅ | ✅ |
| Reject a request | `POST /custody/allocation-requests/{id}/reject` | Direct superior | — | — | ✅ | ✅ |
| View allocations | `GET /custody/allocations`, `/{id}` | — | — | ✅ | ✅ | ✅ |
| Create an allocation | `POST /custody/allocations` | Direct superior; for a request, the superior it was sent to | — | — | ✅ | ✅ |
| Adjust an allocation | `POST /custody/allocations/{id}/adjust` | Sender, before confirmation | — | — | ✅ | ✅ |
| Confirm an allocation | `POST /custody/allocations/{id}/confirm` | Recipient | — | — | ✅ | ✅ |
| View recalls | `GET /custody/recalls`, `/{id}` | — | — | ✅ | ✅ | ✅ |
| Request a recall | `POST /custody/recalls` | Direct superior | — | — | ✅ | ✅ |
| Return recalled stock | `POST /custody/recalls/{id}/return` | Subordinate | — | — | ✅ | ✅ |
| Reject a recall | `POST /custody/recalls/{id}/reject` | Subordinate | — | — | ✅ | ✅ |
| Confirm a return | `POST /custody/recalls/{id}/confirm` | Superior | — | — | ✅ | ✅ |
| Send a return back | `POST /custody/recalls/{id}/send-back` | Superior | — | — | ✅ | ✅ |
| Cancel a recall | `POST /custody/recalls/{id}/cancel` | Superior | — | — | ✅ | ✅ |
| View loss and damage reports | `GET /custody/loss-reports`, `/{id}` | — | — | ✅ | ✅ | ✅ |
| Report loss or damage | `POST /custody/loss-reports` | The unit holding the stock | — | — | ✅ | ✅ |
| Approve or reject a report | `POST /custody/loss-reports/{id}/approve`, `/reject` | Direct superior; a headquarters report needs `admin` | — | — | ✅ | ✅ |
| View temporary declarations | `GET /custody/temporary-declarations`, `/{id}` | — | — | ✅ | ✅ | ✅ |
| Find a serial | `GET /custody/serials` | — | — | ✅ | ✅ | ✅ |
| Record a temporary declaration | `POST /custody/temporary-declarations` | The holder, or a unit above it; the user must be allowed to act for both | — | — | ✅ | ✅ |
| Cancel a temporary declaration | `POST /custody/temporary-declarations/{id}/cancel` | Declaring unit | — | — | ✅ | ✅ |
| View agent transfers | `GET /custody/agent-transfers`, `/{id}` | — | — | ✅ | ✅ | ✅ |
| Hand stock to an agent or take it back | `POST /custody/agent-transfers` | The unit whose stock it is; to hand out, it must manage the agent | — | — | ✅ | ✅ |
| View the usage report | `GET /custody/usage-report` | — | — | ✅ | ✅ | ✅ |
| Look up agents and contracts | `GET /custody/retail-agents` | — | — | ✅ | ✅ | ✅ |
| Register or change an agent | `POST /custody/retail-agents`, `PUT /{id}` | — | — | — | ✅ | ✅ |
| Add or terminate a contract | `POST /custody/retail-agents/{id}/contracts`, `/{contractId}/terminate` | — | — | — | ✅ | ✅ |

### User administration

| Action | Endpoint | No role | `catalog_editor` | `custody_operator` | `admin` |
|---|---|:---:|:---:|:---:|:---:|
| View users | `GET /admin/users`, `/{id}` | — | — | — | ✅ |
| Set business roles | `PUT /admin/users/{id}/roles` | — | — | — | ✅ |
| Assign or clear the unit | `PUT /admin/users/{id}/custodian` | — | — | — | ✅ |
| View roles | `GET /admin/roles` | — | — | — | ✅ |
| Create, change or delete a role | `POST /admin/roles`, `PUT /{name}`, `DELETE /{name}` | — | — | — | ✅ |
| View the change history | `GET /admin/access-changes` | — | — | — | ✅ |

Setting roles replaces every role of the user that is in the matrix with the list sent. Sending `admin` gives 400 (`AdminRoleNotAssignable`), and an `admin` role the user already holds is left alone.

Assigning a unit sets the Keycloak attribute `custodian_id` and removes `allowed_custodian_ids`, so the user has exactly that unit. An unknown unit gives 400.

Rules for editing roles:

- `admin` is fixed in code. It is not in the table, cannot be edited, and holds every permission, so no edit can lock administrators out.
- A role code cannot change, and cannot be one that Keycloak already uses, such as `offline_access`, which every user holds.
- Each save sends the version it was based on. If someone else saved first, the answer is 409 and nothing changes.
- A role that still has users cannot be deleted (409).
- Every role change and every change of a user's roles is kept in `access_change`: who, when, before and after. Unit assignments and changes made directly in Keycloak are not.

## Custodian scope

- The units come from the Keycloak attributes `custodian_id` and `allowed_custodian_ids`, which only an administrator can edit. `custodian_id` is also the default working custodian. An `admin` without a unit starts at headquarters (#1).
- `ActorContext.CanViewCustodian` guards reads and `Can(permission, custodianId)` guards writes. Holding headquarters gives `ViewsAllCustodians`; only `admin` and the internal system actor have `ActsForAllCustodians`. The unit tree is read once at startup, because units only change through a migration.
- One user can complete both sides of a transfer only as `admin`, or when assigned several units (the development account `qlac.system`).
- When a user may not view the subordinate's warehouse, the error for recalling too much does not state how much is left there.
- The server stamps the signed-in username on receipts, allocation requests, allocations, adjustments, recalls, temporary declarations, agent transfers, agents and agency contracts, ignoring any name in the request, so the record shows who really acted.

## Frontend

The UI hides what a user cannot do, using `permissions` (the units each permission covers) and `viewableCustodianIds` from `GET /auth/me`. The working custodian can be any warehouse the user views; a custody permission below also needs its reach to cover that warehouse, so headquarters staff see other warehouses read-only. The server is what enforces permissions.

| Screen | Any role | Extra controls | Needs |
|---|---|---|---|
| Tồn kho đơn vị | View | Allocate from a holding | `stock.allocate`, holding available at the working custodian |
| Nhận ấn chỉ (Nhập kho) | View | Record a receipt | `stock.receive` |
| Đề nghị cấp ấn chỉ ("Duyệt đề nghị cấp" for headquarters, which only answers requests) | View | Send a request | `stock.request`, working custodian has a superior |
| | | Withdraw | `stock.request`, working custodian made the request, which is still open |
| | | Allocate, reject | `stock.allocate`, working custodian is the superior and the request is still open |
| Cấp phát & Xác nhận | View | Create an allocation | `stock.allocate`, working custodian has subordinates |
| | | Adjust | `stock.allocate`, working custodian is the sender and receipt is not confirmed |
| | | Confirm receipt | `stock.confirm`, working custodian is the recipient |
| Thu hồi ấn chỉ | View | Request a recall | `stock.recall`, working custodian has subordinates |
| | | Return, reject, confirm, send back, cancel | `stock.recall`, working custodian is the side whose turn it is |
| Mất, hỏng | View | Report lost or damaged certificates | `loss.report` on the working custodian |
| | | Approve, reject | `loss.approve`, working custodian is the direct superior and the report is pending |
| Khai báo phát sinh | View, find a serial | Declare certificates sold | `sales.declare` |
| | | Cancel | `sales.declare`, working custodian made the declaration, which is not cancelled |
| Ấn chỉ giao đại lý | View | Hand out, take back, declare an agent's sales | `agent_stock.transfer`; `sales.declare` |
| Tình hình sử dụng | View, print, export | — | — |
| Đại lý & Hợp đồng | View, search | Add and edit agents, add and terminate contracts | `agents.manage` |
| Mẫu ấn chỉ | View (read-only form) | Create, edit, retire | `catalog.write`, and the template is one the user may edit |
| Lô in ấn chỉ | View (read-only form) | Create, edit, delete | `catalog.write`, and its template is one the user may edit |
| Người dùng | Hidden | View users, set business roles, assign a unit | `isAdmin` |
| Vai trò & Quyền | Hidden | View, create, edit and delete roles, view the history | `isAdmin` |

A signed-in user without a role or without a unit sees only the "Tài khoản chưa được phân quyền" card.

## When a change takes effect

Editing what a role may do applies from the next request. The matrix is held in memory and reloaded after each save, so running a second server would need a way to tell it to reload.

The roles and unit of a user are read from the access token, so a change applies once the token is renewed. The development realm issues 5-minute tokens, and the server renews a browser session's token on the first request in its last 60 seconds (`RefreshLeadTimeSeconds`). **A revoked role or unit can keep working until then.** Signing out and in again applies the change at once.

## Sessions

The browser's `.QLAC.Session` cookie holds only an encrypted session id. The signed-in user and the Keycloak tokens are kept in Redis under `qlac:session:<id>`, encrypted with the server's data protection key, and expire with the refresh token (`RedisTicketStore`). Signing out deletes the entry, so a copied cookie stops working at once. Redis writes every change to an append-only file about once a second, so a crash loses roughly the last second. Losing the Redis volume or the key signs everyone out. While Redis is unreachable, requests with a session cookie fail with 500; bearer tokens keep working.

## Development accounts

From `QLAC.AppHost/keycloak/realms/qlac-realm.json`. The default admin is created separately, from `Auth:DefaultAdmin`.

The public AWS demo has the same accounts except `qlac.system`, with a generated password, and self-registration is off (`QLAC.AppHost/deploy/keycloak/production-realm.jq`).

| Username | `catalog_editor` | `custody_operator` | Unit |
|---|:---:|:---:|---|
| `qlac.system` | ✅ | ✅ | All, default 1 |
| `kt.tsc` | ✅ | ✅ | 1 |
| `qldl.angiang` | ✅ | ✅ | 2 |
| `qldl.binhduong` | ✅ | ✅ | 3 |
| `qldl.vungtau` | ✅ | ✅ | 4 |
| `pkt01.angiang` | — | ✅ | 101 |
| `pkt02.binhduong` | — | ✅ | 102 |

## Changing permissions

To change what a role may do, or add a role, use the "Vai trò & Quyền" page. To add a new permission:

1. Add it to `Permissions`. Give it to existing roles in a migration, or on the page.
2. Apply the permission to the endpoint with `RequireAuthorization(...)`, and repeat the check in the command handler.
3. Add it to `frontend/src/types/permissions.ts` and `frontend/src/features/admin/permission-labels.ts`, and check it with `useCan` or `useHasPermission`.
4. Extend `QLAC.Server.Tests/Custody/CustodyPermissionTests.cs`, then update this file and [TESTS.md](TESTS.md).
