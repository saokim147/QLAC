# Test Cases

The high-level test cases of QLAC, grouped by business function. Each case says what is checked and what must happen. The steps are in the test code.

| Suite | Location | Tool | Tests | Needs | Runs in CI |
|---|---|---|---|---|---|
| Backend | `QLAC.Server.Tests/` | xUnit | 195 methods (252 cases, counting each `[InlineData]` and `[MemberData]` row) | Docker | Yes, on pushes to any branch except `main`, when the backend changed |
| Frontend logic | `frontend/src/**/__tests__/` | Vitest | 124 | Node, pnpm | Yes, on pushes to any branch except `main`, when the frontend changed |
| Infrastructure | `infra/tests/` | `tofu test` with a mocked AWS | 3 | OpenTofu | Yes, on pushes to any branch except `main`, when `infra/` or the workflows changed |
| End-to-end | `frontend/e2e/specs/` | Playwright (Chromium) | 23 | The full stack running | Yes, on PRs to `main` that touch the backend, the frontend or the Keycloak realm; not a required check |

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

## How to read the test cases

- **ID**: the function and a number, such as `REC-03`. Ids are stable: a new case takes the next number of its group, and the id of a removed case is not reused.
- **Automated by**: where the case is tested. `…Tests` is a backend class in `QLAC.Server.Tests/`, `….spec.ts` an end-to-end test in `frontend/e2e/specs/`, and `….test.ts` a frontend logic test under `frontend/src/`. One case can cover several test methods.
- Unless a case says otherwise, a refused action changes nothing: no voucher is saved and stock stays as it was.

| Group | Function |
|---|---|
| [AUTH](#auth-sign-in-and-sessions) | Sign-in and sessions |
| [USER](#user-users-and-roles) | Users and roles |
| [PERM](#perm-permissions-by-unit) | Permissions by unit |
| [TPL](#tpl-certificate-templates) | Certificate templates |
| [PRN](#prn-printers) | Printers |
| [BAT](#bat-print-batches) | Print batches |
| [REC](#rec-stock-receipts) | Stock receipts |
| [ALL](#all-allocations) | Allocations |
| [ADJ](#adj-allocation-adjustments) | Allocation adjustments |
| [REQ](#req-allocation-requests) | Allocation requests |
| [RCL](#rcl-recalls) | Recalls |
| [DEC](#dec-temporary-declarations) | Temporary declarations |
| [LOSS](#loss-lost-and-damaged-certificates) | Lost and damaged certificates |
| [AGT](#agt-retail-agents-and-contracts) | Retail agents and contracts |
| [AST](#ast-agent-stock) | Agent stock |
| [RPT](#rpt-stock-inquiry-and-usage-report) | Stock inquiry and usage report |
| [STK](#stk-stock-integrity-and-voucher-codes) | Stock integrity and voucher codes |
| [UI](#ui-common-interface-behaviour) | Common interface behaviour |
| [SYS](#sys-api-data-and-infrastructure) | API, data and infrastructure |

## AUTH: Sign-in and sessions

| ID | Test case | Expected result | Automated by |
|---|---|---|---|
| AUTH-01 | Sign in through the Keycloak page with a valid account | The user returns to the app signed in, with the right unit and permissions | `KeycloakIntegrationTests`, `auth-and-user-journeys.spec.ts` |
| AUTH-02 | Sign in with a wrong password | The sign-in page shows an error and no session starts | `KeycloakIntegrationTests`, `auth-and-user-journeys.spec.ts` |
| AUTH-03 | Register a new account | The user is signed in but waits for onboarding, and business data stays closed (403) | `KeycloakIntegrationTests`, `auth-and-user-journeys.spec.ts` |
| AUTH-04 | Keep working when the access token is about to expire, with several requests at once | The session is renewed without a new sign-in | `KeycloakIntegrationTests` |
| AUTH-05 | Use a session after its refresh deadline | 401; the user must sign in again | `KeycloakIntegrationTests` |
| AUTH-06 | Sign out, then reuse the old session cookie | The session no longer works anywhere it was copied to | `KeycloakIntegrationTests`, `auth-and-user-journeys.spec.ts` |
| AUTH-07 | Many users sign in and out at the same time, or one user from several browsers | Each browser keeps its own session, and signing out of one leaves the others | `KeycloakIntegrationTests`, `RedisTicketStoreTests` |
| AUTH-08 | Look at what the browser and Redis store for a session | The cookie holds only an id; the stored session is encrypted, expires with the ticket and cannot be read with another key | `KeycloakIntegrationTests`, `RedisTicketStoreTests` |
| AUTH-09 | Sign out while the session is being renewed | The session always ends | `RedisTicketStoreTests` |
| AUTH-10 | Send a write without the CSRF token | 403 | `KeycloakIntegrationTests` |
| AUTH-11 | Call the API with a bearer token, then with a tampered one | The valid token works; the tampered one gets 401 | `KeycloakIntegrationTests` |
| AUTH-12 | Post credentials directly to the app's login or register address | Refused; only Keycloak takes credentials | `KeycloakIntegrationTests` |
| AUTH-13 | Call business endpoints without signing in | 401 as JSON, not a redirect; the health check and `auth/me` stay open | `EndpointAuthorizationTests` |
| AUTH-14 | Fill in the login and register forms wrongly | Each wrong field shows an error; the password is never trimmed | `form-schemas.test.ts` |

## USER: Users and roles

| ID | Test case | Expected result | Automated by |
|---|---|---|---|
| USER-01 | An admin searches, filters, pages and opens users | The right users appear with their roles, unit and onboarding state; an unknown user gives 404 | `KeycloakIntegrationTests` |
| USER-02 | An admin gives a user business roles | The new set replaces the old one | `KeycloakIntegrationTests`, `user-role-assignment.spec.ts` |
| USER-03 | Assign the `admin` role or an unknown role in the app | Refused; a user who is already an admin stays one | `KeycloakIntegrationTests`, `user-role-assignment.spec.ts` |
| USER-04 | An admin assigns, moves and clears a user's unit | Only the unit changes. A user with a role is onboarded while a unit is assigned; an unknown unit is refused | `KeycloakIntegrationTests`, `user-role-assignment.spec.ts` |
| USER-05 | A newly registered user receives roles and a unit | The user can work on that unit only | `KeycloakIntegrationTests`, `user-role-assignment.spec.ts` |
| USER-06 | An admin creates a role, gives it to a user and changes its permissions | The change applies from the user's next request | `RoleAdminApiTests`, `KeycloakIntegrationTests`, `role-matrix.spec.ts` |
| USER-07 | Delete a role that still has users, then one that has none | The first is refused (409); the second is deleted | `KeycloakIntegrationTests`, `role-matrix.spec.ts` |
| USER-08 | Two admins save the same version of a role | Only one save succeeds; the others get 409 | `RoleAdminApiTests` |
| USER-09 | Save a role with a bad code, unknown or repeated permissions, or an invalid reach; create an existing role; edit `admin` | Refused | `RoleAdminApiTests`, `KeycloakIntegrationTests`, `roleFormSchema.test.ts` |
| USER-10 | Look at the history of role changes | It shows who changed what, with the values before and after | `RoleAdminApiTests`, `KeycloakIntegrationTests`, `role-matrix.spec.ts` |
| USER-11 | A user who is not an admin opens user or role administration | 403 | `EndpointAuthorizationTests`, `RoleAdminApiTests`, `KeycloakIntegrationTests`, `role-matrix.spec.ts` |
| USER-12 | Start the app on a new installation, more than once | One default admin exists and must change the password; users cannot edit their own unit; the two business roles have their starting permissions | `KeycloakIntegrationTests`, `RoleAdminApiTests` |

## PERM: Permissions by unit

| ID | Test case | Expected result | Automated by |
|---|---|---|---|
| PERM-01 | Headquarters, a company, a department and an admin open each warehouse | Headquarters and admins view all; the others view only their own | `UnitTreePermissionTests`, `unit-tree-scope.spec.ts` |
| PERM-02 | Headquarters tries to process stock of another unit | Refused; an admin can | `UnitTreePermissionTests`, `unit-tree-scope.spec.ts` |
| PERM-03 | A permission reaches the own unit, the units below, or every unit | It works exactly that far, and does not widen the user's other permissions | `RoleMatrixTests`, `UnitTreePermissionTests` |
| PERM-04 | Use a user with no role, a role without a unit, or a role without permissions | The first two open nothing; the last can read but not write | `RoleMatrixTests`, `UnitTreePermissionTests`, `CustodyPermissionTests`, `EndpointAuthorizationTests` |
| PERM-05 | Call each custody write with only its own permission, then with every other permission | Only its own permission opens it, in the endpoint and in the handler. A new endpoint fails the test until it is listed | `CustodyPermissionTests` |
| PERM-06 | An admin works without an assigned unit or with an empty role matrix | The admin can still act on every unit | `RoleMatrixTests`, `EndpointAuthorizationTests` |
| PERM-07 | The sender, the recipient and other units open the same voucher | Both sides see it; other units do not | `UnitTreePermissionTests`, `EndpointAuthorizationTests` |
| PERM-08 | Send a false user name with a write | The signed-in user is recorded | `EndpointAuthorizationTests`, `RecallApiTests`, `TemporaryDeclarationApiTests` |
| PERM-09 | Switch the working unit in the app | Only units the user may view are offered, and actions follow the permission at that unit | `workspace-store.test.ts` |
| PERM-10 | Manage templates and agents of other units | Only within the reach of that permission, which does not open those units' warehouses | `UnitTreePermissionTests`, `RoleMatrixTests`, `EndpointAuthorizationTests` |

## TPL: Certificate templates

| ID | Test case | Expected result | Automated by |
|---|---|---|---|
| TPL-01 | Create a template, serialized or by quantity, shared or locked to one unit | Saved. A locked template needs an owner unit, and a serialized one a serial schema | `form-schemas.test.ts`, `serialized-lifecycle.spec.ts`, `quantity-lifecycle.spec.ts` |
| TPL-02 | Submit a template with missing or invalid fields | Each wrong field shows an error | `form-schemas.test.ts`, `validation-and-conflicts.spec.ts` |
| TPL-03 | Reuse the code and version, or the serial schema, of an active template | Refused (409), and the form keeps its input | `validation-and-conflicts.spec.ts` |
| TPL-04 | Change the tracking mode or serial schema after printing or receiving | Refused; the name can still change | `RecallTests`, `validation-and-conflicts.spec.ts` |
| TPL-05 | Retire a template | It becomes read-only and is no longer offered for new receipts or allocations | `AllocationTests`, `validation-and-conflicts.spec.ts` |
| TPL-06 | Search, filter, sort and page the template list | The right rows and totals; invalid values are refused or limited | `CertificateTemplateApiTests`, `template-list-query.test.ts`, `template-pagination.spec.ts` |
| TPL-07 | Upload, view, replace and delete template images | Images are kept unchanged and listed as front, back, then plies | `CertificateTemplateImageApiTests`, `TemplateImageStorageAndMigrationTests` |
| TPL-08 | Upload a file that is not an image, a second front image, or an image for a ply that does not exist | Refused | `CertificateTemplateImageApiTests` |
| TPL-09 | Change images after a print batch exists or the template is retired | Refused; the images can still be viewed | `CertificateTemplateImageApiTests` |

## PRN: Printers

| ID | Test case | Expected result | Automated by |
|---|---|---|---|
| PRN-01 | Create, update and retire a printer | Saved; a retired printer stays in the list and cannot be changed | `PrinterApiTests` |
| PRN-02 | Create a printer with a tax code already in use | Refused (409) | `PrinterApiTests` |
| PRN-03 | Record a print batch with a retired printer | Refused; batches that already use it can still be edited | `PrinterApiTests` |
| PRN-04 | Search, sort and page printers | The right rows and totals; invalid values are refused or limited | `PrinterApiTests` |
| PRN-05 | Different users read and change printers | Every onboarded user reads; only catalog editors of headquarters and admins change | `PrinterApiTests` |

## BAT: Print batches

| ID | Test case | Expected result | Automated by |
|---|---|---|---|
| BAT-01 | Record a print batch | Saved. Serials are required only for serialized templates | `form-schemas.test.ts`, `serialized-lifecycle.spec.ts`, `quantity-lifecycle.spec.ts` |
| BAT-02 | Record serials that overlap an earlier batch | Refused (409) | `PrintBatchTests`, `validation-and-conflicts.spec.ts` |
| BAT-03 | Open a new batch and change its quantity | The next unused serials are suggested, and the last serial follows the quantity unless it was typed | `batch-serial-suggestions.test.ts`, `print-batch-serials.spec.ts` |
| BAT-04 | Edit or delete a batch | Allowed until some of its stock is received, then refused | `PrintBatchTests`, `api.test.ts`, `validation-and-conflicts.spec.ts` |
| BAT-05 | Follow a batch while its stock is received | It moves from not received to partly, then fully received, and shows what is left | `PrintBatchTests`, `print-batch-receiving.spec.ts` |
| BAT-06 | Filter by template, printer and date, and page the list | The right rows, newest first, with the total cost of every filtered batch. The URL keeps the page and filters | `PrintBatchApiTests`, `batch-list-search.test.ts`, `batch-pagination.spec.ts` |
| BAT-07 | Enter an invalid currency or a negative cost | The field shows an error | `form-schemas.test.ts`, `validation-and-conflicts.spec.ts` |

## REC: Stock receipts

| ID | Test case | Expected result | Automated by |
|---|---|---|---|
| REC-01 | Receive all or part of a print batch | The unit's available stock grows by that amount | `AllocationTests`, `CustodyApiTests`, `serialized-lifecycle.spec.ts`, `print-batch-receiving.spec.ts` |
| REC-02 | Receive without a print batch | Refused | `PrintBatchTests`, `form-schemas.test.ts` |
| REC-03 | Receive more than the batch, or serials outside it | Refused | `AllocationTests` |
| REC-04 | Pick a batch on the receipt form | What is left to receive is filled in, and typed serials are kept | `receipt-suggestions.test.ts`, `print-batch-receiving.spec.ts` |
| REC-05 | Pick a template on a receipt line | Only that template's batches are offered, and a batch of another template is cleared | `print-batch-receiving.spec.ts` |
| REC-06 | Receive into an unknown unit, or a locked template into a unit that does not own it | Refused | `AllocationTests`, `validation-and-conflicts.spec.ts` |
| REC-07 | Enter a serial range that does not divide into the quantity, or the wrong packaging unit | Refused | `AllocationTests`, `form-schemas.test.ts` |
| REC-08 | Receive a quantity template | No serials are asked for or stored, and the packaging unit is fixed | `form-schemas.test.ts`, `quantity-lifecycle.spec.ts` |
| REC-09 | Receive the same serials or the rest of one batch twice at the same time | Only one receipt succeeds | `CustodyConcurrencyTests` |
| REC-10 | Edit or delete a batch while it is being received | The change is refused | `CustodyConcurrencyTests` |
| REC-11 | Open a receipt in the list | Lines are grouped by template with the right quantities and costs | `inquiry-roles-and-export.spec.ts` |

## ALL: Allocations

| ID | Test case | Expected result | Automated by |
|---|---|---|---|
| ALL-01 | Allocate stock to a direct subordinate | The stock is in transit and still with the sender | `AllocationTests`, `CustodyApiTests`, `serialized-lifecycle.spec.ts`, `quantity-lifecycle.spec.ts` |
| ALL-02 | The recipient confirms | The stock becomes available there, and touching serial ranges merge | `AllocationTests`, `auth-and-user-journeys.spec.ts`, `serialized-lifecycle.spec.ts` |
| ALL-03 | The sender or another unit confirms, or the recipient confirms twice | Refused | `AllocationTests`, `EndpointAuthorizationTests` |
| ALL-04 | Allocate to itself, a sibling, a superior, a grandchild, another branch or an unknown unit | Refused | `AllocationTests`, `CustodyApiTests`, `form-schemas.test.ts` |
| ALL-05 | Allocate more than is available, stock in transit, or overlapping lines | Refused | `AllocationTests`, `CustodyApiTests` |
| ALL-06 | Allocate the start, middle, end or all of a range, or several ranges at once | Only those serials move; the rest stays available | `AllocationTests` |
| ALL-07 | Allocate a template locked to a branch | Allowed only to the owner and the units below it | `AllocationTests` |
| ALL-08 | Allocate a retired template | Refused | `AllocationTests`, `RecallTests` |
| ALL-09 | Two allocations take the same stock at the same time | Only one succeeds | `CustodyConcurrencyTests` |
| ALL-10 | Open the pending list as the recipient | The allocation is there, and the menu badge matches the number of rows | `CustodyApiTests`, `inquiry-roles-and-export.spec.ts`, `quantity-lifecycle.spec.ts` |

## ADJ: Allocation adjustments

| ID | Test case | Expected result | Automated by |
|---|---|---|---|
| ADJ-01 | The sender corrects the recipient, agent or lines of an unconfirmed allocation | Reserved stock follows the new figures, and the history keeps the old ones with the reason and user | `AllocationAdjustmentTests`, `CustodyApiTests`, `allocation-adjustment.spec.ts` |
| ADJ-02 | Adjust without a reason or lines, as the recipient, or beyond the stock | Refused | `AllocationAdjustmentTests`, `CustodyApiTests`, `form-schemas.test.ts` |
| ADJ-03 | Adjust a confirmed allocation | Refused | `AllocationAdjustmentTests`, `CustodyApiTests` |
| ADJ-04 | The recipient confirms figures that have changed since they were shown | Refused until the recipient has seen the new figures | `CustodyConcurrencyTests`, `allocation-adjustment.spec.ts` |
| ADJ-05 | Adjust an allocation whose template was retired | Its lines can be corrected, but another retired template cannot be added | `AllocationAdjustmentTests` |
| ADJ-06 | Adjust an allocation made for a request | The recipient cannot change; the quantity may exceed the request | `AllocationRequestTests` |

## REQ: Allocation requests

| ID | Test case | Expected result | Automated by |
|---|---|---|---|
| REQ-01 | A unit requests stock from its direct superior | The request is open and reserves nothing | `AllocationRequestTests`, `allocation-request.spec.ts` |
| REQ-02 | The superior allocates what was asked, or less | The request closes and shows the allocation and the amount given | `AllocationRequestTests`, `request-helpers.test.ts`, `allocation-request.spec.ts` |
| REQ-03 | Allocate more than asked, a template not asked for, or to another unit | Refused; the request stays open | `AllocationRequestTests`, `form-schemas.test.ts`, `allocation-request.spec.ts` |
| REQ-04 | The superior rejects, or the requester withdraws | The request closes with the reason and user; a reason is required | `AllocationRequestTests`, `allocation-request.spec.ts` |
| REQ-05 | Another unit answers the request, or someone acts on a closed one | Refused | `AllocationRequestTests`, `UnitTreePermissionTests`, `request-helpers.test.ts` |
| REQ-06 | Request nothing, zero, the same template twice, a retired template or one locked to another unit | Refused | `AllocationRequestTests`, `form-schemas.test.ts` |
| REQ-07 | Headquarters makes a request | Refused, even through an admin | `UnitTreePermissionTests`, `AllocationRequestTests`, `allocation-request.spec.ts` |
| REQ-08 | Two people close the same request at the same time | Only the first succeeds | `CustodyConcurrencyTests` |
| REQ-09 | The superior reviews a request | The agent's contract and the requesting unit's usage are shown | `allocation-review.spec.ts` |

## RCL: Recalls

| ID | Test case | Expected result | Automated by |
|---|---|---|---|
| RCL-01 | A unit recalls stock from a direct subordinate, which returns it, and the unit confirms | Stock moves only on confirmation and merges back into the superior's range | `RecallTests`, `RecallApiTests`, `recall-lifecycle.spec.ts` |
| RCL-02 | The subordinate returns less than asked | A reason is required, and the recall closes once confirmed | `RecallTests`, `recall-lifecycle.spec.ts`, `form-schemas.test.ts` |
| RCL-03 | The superior sends a return back | The subordinate's stock is available again, and both attempts stay in the history | `RecallTests`, `RecallApiTests`, `recall-lifecycle.spec.ts` |
| RCL-04 | Take a step from the wrong side or in the wrong status | Refused | `RecallTests`, `UnitTreePermissionTests`, `recall-helpers.test.ts` |
| RCL-05 | Recall from a unit that is not a direct subordinate | Refused | `RecallTests` |
| RCL-06 | Request more than is available after other open recalls | Refused; rejecting a recall frees its amount | `RecallTests` |
| RCL-07 | Submit a recall or return with missing or invalid fields | Each wrong field shows an error | `RecallTests`, `RecallApiTests`, `form-schemas.test.ts` |
| RCL-08 | Return stock that was allocated away or is in transit | Refused; the rest can be returned with a reason | `RecallTests` |
| RCL-09 | Recall a retired template, or one locked to a branch | A retired one can come back; a locked one goes no higher than its owner | `RecallTests` |
| RCL-10 | Recall from one unit and allocate the stock to a sibling | The sibling receives it | `RecallTests` |
| RCL-11 | Return, cancel, allocate or request the same stock at the same time | Only the first succeeds | `RecallApiTests` |
| RCL-12 | A recall passes its due date without a return | It is marked overdue | `recall-helpers.test.ts` |
| RCL-13 | Confirm an allocation or recall started before a schema or tracking change in older data | It can still be confirmed | `RecallTests` |

## DEC: Temporary declarations

| ID | Test case | Expected result | Automated by |
|---|---|---|---|
| DEC-01 | Declare stock sold by the unit or a unit below it | It is issued and no longer available; the source, time and user are recorded | `TemporaryDeclarationTests`, `TemporaryDeclarationApiTests`, `temporary-declaration.spec.ts` |
| DEC-02 | The declaring unit cancels with a reason | The stock is available again and can be declared again | `TemporaryDeclarationTests`, `TemporaryDeclarationApiTests`, `temporary-declaration.spec.ts` |
| DEC-03 | Another unit cancels, or a declaration is cancelled twice | Refused | `TemporaryDeclarationTests`, `TemporaryDeclarationApiTests`, `temporary-declaration.spec.ts` |
| DEC-04 | Declare, allocate or recall stock already sold | Refused | `TemporaryDeclarationTests` |
| DEC-05 | Declare stock in transit | Refused | `TemporaryDeclarationTests` |
| DEC-06 | Declare for another branch, a superior or an unknown unit | Refused | `TemporaryDeclarationTests`, `UnitTreePermissionTests` |
| DEC-07 | Declare a sale dated before the unit held the stock, or that later stock would have to cover | Refused | `TemporaryDeclarationTests`, `TemporaryDeclarationApiTests` |
| DEC-08 | Declare a late sale after the template is retired | Accepted | `TemporaryDeclarationTests` |
| DEC-09 | Submit missing or invalid fields, or a future time | Each wrong field shows an error | `TemporaryDeclarationTests`, `TemporaryDeclarationApiTests`, `form-schemas.test.ts` |
| DEC-10 | Declare a serial that is being allocated at the same time | Only the first to be saved succeeds | `TemporaryDeclarationApiTests` |

## LOSS: Lost and damaged certificates

| ID | Test case | Expected result | Automated by |
|---|---|---|---|
| LOSS-01 | A unit reports loss or damage and its direct superior approves | The stock leaves for good, as `LOST` or `DAMAGED`, and the usage report shows it | `LossReportTests`, `loss-report.spec.ts` |
| LOSS-02 | The superior rejects a report with a reason | Stock does not change | `LossReportTests`, `loss-report.spec.ts` |
| LOSS-03 | Approve after part of the stock was moved or already written off | Refused | `LossReportTests` |
| LOSS-04 | Report another unit's stock, or decide as anyone but the direct superior | Refused; only `admin` decides a headquarters report | `LossReportTests`, `CustodyPermissionTests` |
| LOSS-05 | Report certificates an agent holds | They leave the agent's stock | `LossReportTests` |
| LOSS-06 | Report more than is held, or an unknown kind | Refused | `LossReportTests` |

## AGT: Retail agents and contracts

| ID | Test case | Expected result | Automated by |
|---|---|---|---|
| AGT-01 | Register an agent with or without a contract | Saved, with the code trimmed and in capitals | `RetailAgentApiTests`, `form-schemas.test.ts`, `allocation-review.spec.ts` |
| AGT-02 | Reuse an agent code or contract number | Refused (409) | `RetailAgentApiTests` |
| AGT-03 | Search by code, name or contract number, and filter by unit or active contract | The right agents, an exact code first | `RetailAgentApiTests`, `agent-helpers.test.ts`, `allocation-review.spec.ts` |
| AGT-04 | Look at contracts with different dates | Each shows upcoming, active, expired or terminated | `RetailAgentApiTests` |
| AGT-05 | Terminate a contract, then add a new one | A reason and a valid date are required; the new contract is active and the old one keeps who ended it and why | `RetailAgentApiTests`, `form-schemas.test.ts`, `allocation-review.spec.ts` |
| AGT-06 | Rename an agent or move it to another unit | Saved; an agent that holds stock can be renamed but not moved | `RetailAgentApiTests`, `AgentTransferTests` |
| AGT-07 | Manage an agent of another unit | Allowed for the agent's unit and the units above it | `UnitTreePermissionTests` |
| AGT-08 | Submit invalid agent or contract data | Refused, naming the field | `RetailAgentApiTests`, `form-schemas.test.ts` |

## AST: Agent stock

| ID | Test case | Expected result | Automated by |
|---|---|---|---|
| AST-01 | Hand stock to an agent | It stays in the unit's custody under that agent and is no longer available to the unit | `AgentTransferTests`, `AgentTransferApiTests`, `agent-stock.test.ts`, `agent-transfer.spec.ts` |
| AST-02 | Take back unsold stock | It is available to the unit again | `AgentTransferTests`, `agent-transfer.spec.ts` |
| AST-03 | Declare stock the agent sold, then cancel | It is issued, then returns to the agent | `AgentTransferTests`, `agent-transfer.spec.ts` |
| AST-04 | Allocate or recall stock held by an agent, or use it for another agent | Refused | `AgentTransferTests` |
| AST-05 | Hand stock to an agent without a contract in force on that day | Refused | `AgentTransferTests`, `agent-transfer.spec.ts` |
| AST-06 | An agent whose contract ended reports sales and returns stock | Accepted; new stock is refused | `AgentTransferTests` |
| AST-07 | Hand out or take back more than is held, or use an agent of another unit | Refused | `AgentTransferTests`, `AgentTransferApiTests`, `agent-transfer.spec.ts` |
| AST-08 | Another unit hands out or reads the unit's agent stock | Headquarters only views; other units see nothing | `AgentTransferApiTests` |
| AST-09 | Submit a slip with missing or invalid fields | Each wrong field shows an error | `AgentTransferTests`, `AgentTransferApiTests`, `form-schemas.test.ts` |
| AST-10 | Sell the last units while they are being handed out | Only the first to be saved succeeds | `AgentTransferApiTests` |

## RPT: Stock inquiry and usage report

| ID | Test case | Expected result | Automated by |
|---|---|---|---|
| RPT-01 | Open the stock page after each movement | Available, in transit and total match the movements | `serialized-lifecycle.spec.ts`, `quantity-lifecycle.spec.ts`, `inquiry-roles-and-export.spec.ts` |
| RPT-02 | Find a serial | Its holder, status and any declaration or agent are shown; an unknown serial gives nothing | `TemporaryDeclarationTests`, `AgentTransferTests`, `inquiry-roles-and-export.spec.ts`, `temporary-declaration.spec.ts` |
| RPT-03 | Export lists to CSV | The file has the right name and figures, and Excel shows Vietnamese correctly | `inquiry-roles-and-export.spec.ts`, `quantity-lifecycle.spec.ts`, `recall-lifecycle.spec.ts` |
| RPT-04 | Run the usage report for a period | Movements count on the Vietnam day they happened, and closing stock opens the next period | `UsageReportTests`, `allocation-review.spec.ts` |
| RPT-05 | Report while vouchers are cancelled, unconfirmed or sent back | They do not count, and closing stock equals the stock held, in transit included | `UsageReportTests` |
| RPT-06 | Report on stock held by agents | Unsold stock stays in the unit's stock | `AgentTransferTests` |
| RPT-07 | Report for headquarters and for a company | Headquarters sees the whole tree; a company sees only itself | `UnitTreePermissionTests` |
| RPT-08 | Report with missing or reversed dates, or an unknown unit | Refused; the page falls back to usable values from the URL | `UsageReportTests`, `RetailAgentApiTests`, `usage-report-search.test.ts` |

## STK: Stock integrity and voucher codes

| ID | Test case | Expected result | Automated by |
|---|---|---|---|
| STK-01 | Run long random series of receipts, reservations and releases | No stock is created, lost or held twice | `RandomStockMovementTests` |
| STK-02 | Ask for more than is in stock | The message names the line and what is left | `CustodyStockTests` |
| STK-03 | Release something other than what was reserved, or reserve for a voucher that is not saved | Refused | `CustodyStockTests` |
| STK-04 | A receipt, confirmation or allocation changes the same stock at the same time as another | No stock is lost; the one that lost gets 409 and can retry | `CustodyConcurrencyTests` |
| STK-05 | Save each kind of voucher | It gets its own code for the year: `PN`, `CP`, `DN`, `GDL` or `TH`, counted from 0001 | `VoucherCodeTests`, `print-batch-receiving.spec.ts` |
| STK-06 | Save vouchers at the same time, after a refused one, or when an old code is already used | Codes are unique, and a refused voucher leaves no gap | `VoucherCodeTests` |

## UI: Common interface behaviour

| ID | Test case | Expected result | Automated by |
|---|---|---|---|
| UI-01 | Reload the page or open a link | The same page, user and unit; an unknown address opens the stock page | `routing-and-persistence.spec.ts`, `workspace-store.test.ts` |
| UI-02 | Hide the sidebar or switch to dark mode, then reload | The choice is kept; dark mode also stays after signing out | `routing-and-persistence.spec.ts`, `layout-store.test.ts`, `theme-store.test.ts` |
| UI-03 | Switch between Vietnamese and English | Labels, messages, plurals and numbers follow the language, and the choice is kept | `translate.test.ts`, `language-store.test.ts`, `api.test.ts` |
| UI-04 | Page through a long list | The page buttons are right at the start, middle and end | `pagination.test.ts` |
| UI-05 | Compare the statuses in a list | Each status of a group has its own colour | `status-tone.test.ts` |
| UI-06 | Type serials in any seeded schema, one range or several | They are read and counted as the server does; wrong formats are refused | `serial-range.test.ts` |
| UI-07 | The server refuses a request or cannot be reached | The error appears on its field or as a message | `api.test.ts`, `validation-and-conflicts.spec.ts` |
| UI-08 | Open screens without permission to change data | Add, edit, retire and delete buttons are hidden | `inquiry-roles-and-export.spec.ts` |
| UI-09 | Send forms and files to the server | Text is trimmed, blank optional fields are sent as empty, and files are sent as uploads | `api.test.ts`, `transport-verify.test.ts` |

## SYS: API, data and infrastructure

| ID | Test case | Expected result | Automated by |
|---|---|---|---|
| SYS-01 | Call the API with version 1, an unknown version or none | Only version 1 answers; the others give 404 | `ApiVersioningTests` |
| SYS-02 | Send invalid data, an unknown id or a conflicting change | 400, 404 or 409, naming the field where there is one | `CustodyApiTests`, `RecallApiTests`, `TemporaryDeclarationApiTests`, `RetailAgentApiTests`, `AgentTransferApiTests` |
| SYS-03 | Ask for a page outside the list or an invalid page size | The page is empty or the size is limited, and the totals stay right | `PagedListTests`, `CertificateTemplateApiTests`, `PrintBatchApiTests` |
| SYS-04 | Seed the catalog twice | The data appears once, is consistent and leaves the unused serial schemas free | `CatalogSeederTests` |
| SYS-05 | Upgrade a database that holds older data | Existing data keeps working, and a removed unit stays while something refers to it | `CustodianMigrationTests`, `RecallTests` |
| SYS-06 | Write invalid or duplicate image rows directly to the database | The database refuses them | `TemplateImageStorageAndMigrationTests` |
| SYS-07 | Change the Keycloak realm by hand, then restart the setup | The settings are repaired; a second run changes nothing, and a wrong admin password only gives a warning | `ReconcilerKeycloakIntegrationTests` |
| SYS-08 | Plan the AWS demo with and without a domain | The address, DNS records, budget limits and server settings are right | `infra/tests/stack.tftest.hcl` |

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

## Test environment

### Backend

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

### End-to-end

These tests drive the real app in a browser, against the real server, database and Keycloak.

- **Address**: `http://localhost:5173`, or set `PLAYWRIGHT_BASE_URL`. Keycloak is expected at `http://localhost:8180`, or set `E2E_KEYCLOAK_URL`.
- **CI stack**: `e2e/stack/compose.yml` starts PostgreSQL, Redis, MinIO, Keycloak and the published server, which also serves the built web app, on the default addresses above. Its data is thrown away with the containers. It uses host networking, so Docker Desktop needs that setting turned on.
- **Time zone**: the browser runs in `Asia/Ho_Chi_Minh`, the zone the server uses to group stock movements by day. On a UTC runner, "today" in forms and reports would otherwise be the previous day from 00:00 to 07:00 Vietnam time.
- **In CI**: two parallel jobs run half of the tests each, on their own stack (`--shard`). When one fails, its `browser-test-report-<n>` artifact holds the Playwright report, traces, videos and container logs for 7 days.
- **One at a time, no retries**: tests share a database, and an active serial schema can belong to only one template.
- **Ids**: ids of created records come from the API response. Units, packaging units, printers and serial schemas are found by name in `support/reference.ts`.
- **Unique codes**: `runTag` adds a random suffix to codes and to the names of registered users and new roles, because data from earlier runs stays in the database. Stock totals are compared with a starting value for the same reason.
- **Login**: tests that open a page without logging in are signed in as `qlac.system`. Seeded users share the password `Qlac@123`.
- **Timeout**: 45 s per test; the quantity, serialized, recall, adjustment, request, review, declaration, loss and agent stock tests allow 120 s, and the validation and print batch receiving tests 90 s.
- **Cleanup**: templates passed to `trackTemplate` are retired after the test, even if it fails. Receipts and allocations remain.
- **Browser errors**: a passing test fails if the page threw an uncaught exception.
- **Voucher codes**: the server makes them, so tests read the code of a saved voucher with `api.savedVoucher(...)`.
- **Print batches**: `api.receiveStock` records a print batch for each line that names none.
- **Page objects**: `e2e/pages/` holds the clicks and form filling for each screen.

## Keeping this file current

When you add, rename or change a test:

1. Find the case it belongs to and update the expected result and "Automated by" if they changed.
2. Add a case only for a new behaviour, not for each test method.
3. Update the counts in the first table.
