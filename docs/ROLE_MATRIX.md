# Role Matrix

Who may do what in QLAC, as the code enforces it today. For each endpoint's message and behaviour, see [API_CRUD_MATRIX.md](API_CRUD_MATRIX.md).

**A role decides what a user may do, never where.** Every user with a QLAC role sees and acts on every custodian.

## Roles

Roles are Keycloak realm roles, defined in `QlacRoles` (`QLAC.BuildingBlocks/Auth/ActorContext.cs`). QLAC ignores any other Keycloak role. A user may hold several; permissions add up.

| Role | UI label | Purpose | Granted by |
|---|---|---|---|
| `admin` | Quản trị | Manages users and has every business permission | Startup bootstrap (default admin) or directly in Keycloak; never through QLAC's user administration |
| `catalog_editor` | Biên tập danh mục | Maintains certificate templates and print batches | An `admin`, on the "Người dùng" page |
| `custody_operator` | Nghiệp vụ ấn chỉ | Records receipts, allocation requests, allocations, recalls, temporary declarations, agents and agency contracts | An `admin`, on the "Người dùng" page |
| *(none)* | Chưa gán vai trò | Signed in, for example after self-registration, but has no business access | — |

## Permissions

`ActorContext` turns roles into permissions, and `ActorServiceExtensions` exposes them as authorization policies.

| Policy | `ActorContext` property | No role | `catalog_editor` | `custody_operator` | `admin` |
|---|---|:---:|:---:|:---:|:---:|
| `OnboardedUser` | `IsOnboarded` | — | ✅ | ✅ | ✅ |
| `CatalogWrite` | `CanEditCatalog` | — | ✅ | — | ✅ |
| `CustodyWrite` | `CanOperateCustody` | — | — | ✅ | ✅ |
| `UserAdmin` | `IsAdmin` | — | — | — | ✅ |

`ActorContext.System` is the internal actor used at startup. It has both business permissions but is not an admin, and nobody can sign in as it.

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

### Custody

"Acting custodian" is the custodian the request must name. Naming the wrong one gives 409, not 403, because it is a business rule rather than a permission.

| Action | Endpoint | Acting custodian | No role | `catalog_editor` | `custody_operator` | `admin` |
|---|---|---|:---:|:---:|:---:|:---:|
| View custodian stock | `GET /custody/custodians/{custodianId}/stock` | — | — | ✅ | ✅ | ✅ |
| View stock receipts | `GET /custody/stock-receipts`, `/{id}` | — | — | ✅ | ✅ | ✅ |
| Record a stock receipt | `POST /custody/stock-receipts` | Any | — | — | ✅ | ✅ |
| View allocation requests | `GET /custody/allocation-requests`, `/{id}` | — | — | ✅ | ✅ | ✅ |
| Request an allocation | `POST /custody/allocation-requests` | Any unit with a superior | — | — | ✅ | ✅ |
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
| View temporary declarations | `GET /custody/temporary-declarations`, `/{id}` | — | — | ✅ | ✅ | ✅ |
| Find a serial | `GET /custody/serials` | — | — | ✅ | ✅ | ✅ |
| Record a temporary declaration | `POST /custody/temporary-declarations` | Any unit above the holder | — | — | ✅ | ✅ |
| Cancel a temporary declaration | `POST /custody/temporary-declarations/{id}/cancel` | Declaring unit | — | — | ✅ | ✅ |
| View the usage report | `GET /custody/usage-report` | — | — | ✅ | ✅ | ✅ |
| Look up agents and contracts | `GET /custody/retail-agents` | — | — | ✅ | ✅ | ✅ |
| Register or change an agent | `POST /custody/retail-agents`, `PUT /{id}` | — | — | — | ✅ | ✅ |
| Add or terminate a contract | `POST /custody/retail-agents/{id}/contracts`, `/{contractId}/terminate` | — | — | — | ✅ | ✅ |

### User administration

| Action | Endpoint | No role | `catalog_editor` | `custody_operator` | `admin` |
|---|---|:---:|:---:|:---:|:---:|
| View users | `GET /admin/users`, `/{id}` | — | — | — | ✅ |
| Set business roles | `PUT /admin/users/{id}/roles` | — | — | — | ✅ |

Setting roles replaces the user's `catalog_editor` and `custody_operator` roles with the list sent. Sending `admin` gives 400 (`AdminRoleNotAssignable`), and an `admin` role the user already holds is left alone.

## Custodian scope

- The Keycloak attributes `custodian_id` and `allowed_custodian_ids` only pick the default working custodian. Without them it is headquarters (#1).
- The acting custodian comes from the request and is not checked against those attributes. One `custody_operator` can therefore complete both sides of a transfer, such as requesting stock and approving the request, or sending an allocation and confirming its receipt. **The system does not enforce separation of duties between custodians.**
- The server stamps the signed-in username on receipts, allocation requests, allocations, adjustments, recalls, temporary declarations, agents and agency contracts, ignoring any name in the request, so the record shows who really acted.
- Handlers still call `CanAccessCustodian`, and `CatalogCommandRules` still checks template ownership. Neither restricts anyone today, because every role has global scope (`HasGlobalCustodianScope`).

## Frontend

The UI hides what a user cannot do, using the flags from `GET /auth/me`. The server is what enforces permissions.

| Screen | Any role | Extra controls | Needs |
|---|---|---|---|
| Tồn kho đơn vị | View | Allocate from a holding | `canOperateCustody`, holding available at the working custodian |
| Nhận ấn chỉ (Nhập kho) | View | Record a receipt | `canOperateCustody` |
| Đề nghị cấp ấn chỉ | View | Send a request | `canOperateCustody`, working custodian has a superior |
| | | Withdraw | `canOperateCustody`, working custodian made the request, which is still open |
| | | Allocate, reject | `canOperateCustody`, working custodian is the superior and the request is still open |
| Cấp phát & Xác nhận | View | Create an allocation | `canOperateCustody`, working custodian has subordinates |
| | | Adjust | `canOperateCustody`, working custodian is the sender and receipt is not confirmed |
| | | Confirm receipt | `canOperateCustody`, working custodian is the recipient |
| Thu hồi ấn chỉ | View | Request a recall | `canOperateCustody`, working custodian has subordinates |
| | | Return, reject, confirm, send back, cancel | `canOperateCustody`, working custodian is the side whose turn it is |
| Khai báo phát sinh | View, find a serial | Declare certificates sold | `canOperateCustody`, working custodian has units below it |
| | | Cancel | `canOperateCustody`, working custodian made the declaration, which is not cancelled |
| Tình hình sử dụng | View, print, export | — | — |
| Đại lý & Hợp đồng | View, search | Add and edit agents, add and terminate contracts | `canOperateCustody` |
| Mẫu ấn chỉ | View (read-only form) | Create, edit, retire | `canEditCatalog` |
| Lô in ấn chỉ | View (read-only form) | Create, edit, delete | `canEditCatalog` |
| Người dùng | Hidden | View users, set business roles | `isAdmin` |

A signed-in user with no role sees only the "Tài khoản chưa được gán vai trò" card.

## When a role change takes effect

Roles are read from the access token, so a change applies once the token is renewed. The development realm issues 5-minute tokens, and the server renews a browser session's token on the first request in its last 60 seconds (`RefreshLeadTimeSeconds`). **A revoked role can keep working until then.** Signing out and in again applies the change at once.

## Development accounts

From `QLAC.AppHost/keycloak/realms/qlac-realm.json`. The default admin is created separately, from `Auth:DefaultAdmin`.

The public AWS demo has the same accounts except `qlac.system`, with a generated password, and self-registration is off (`QLAC.AppHost/deploy/keycloak/production-realm.jq`).

| Username | `catalog_editor` | `custody_operator` | Default custodian |
|---|:---:|:---:|---|
| `qlac.system` | ✅ | ✅ | 1 |
| `kt.tsc` | ✅ | ✅ | 1 |
| `qldl.angiang` | ✅ | ✅ | 2 |
| `qldl.binhduong` | ✅ | ✅ | 3 |
| `qldl.vungtau` | ✅ | ✅ | 4 |
| `pkt01.angiang` | — | ✅ | 101 |
| `pkt02.binhduong` | — | ✅ | 102 |
| `ktv.nguyenvana` | — | ✅ | 201 |

## Changing permissions

1. Update the role or rule in `ActorContext`, and the policy in `ActorServiceExtensions` if there is a new one.
2. Apply the policy to the endpoint with `RequireAuthorization(...)`, and repeat the check in the command handler.
3. Update the UI flags in `frontend/src/hooks/auth.ts`.
4. For a new role, also update `qlac-realm.json`, `AssignUserRolesHandler.AssignableRoles` and `frontend/src/features/admin/user-labels.ts`.
5. Extend `QLAC.Server.Tests/Auth/EndpointAuthorizationTests.cs`, then update this file and [TESTS.md](TESTS.md).
