# Bao Minh Insurance Publication Management (QLAC)

The domain governing Bao Minh's printed operational materials and regulated pre-printed insurance certificates, from template promulgation and printing through multi-tier custody, issuance verification, physical stub settlement, audit, and disposal.

**Scope**: this language covers managing printed stock — templates, printing, custody, issuance records, settlement, audit and disposal. It does not cover how insurance products are designed, how policies are priced, or customer identity; those concepts are listed at the end only as references to other systems.

**Proposed terms**: an entry marked 🔶 is our proposal, not something the documents state. Where an entry settles a question that [EVENT_STORMING.md](EVENT_STORMING.md) still lists as open, the hotspot is named instead of an answer.

## Language

### Publication & Template Catalog

**Publication**:
A printed physical material (*Ấn phẩm*) used in Bao Minh's operations—such as pre-printed letterheads, envelopes, or certificates of merit—produced from an approved design and tracked by its **Packaging Unit**.
_Avoid_: Stationery, supply, printed item

**Publication Template**:
The approved design (*mẫu ấn phẩm*) that every **Publication** is printed from, carrying the date it was approved by an authorized level of the organization; a **Certificate Template** is a **Publication Template** with extra rules for insurance blanks.
_Avoid_: Form code, design file, artwork

**Certificate**:
A regulated **Publication** (*Ấn chỉ*) pre-printed as a physical blank insurance form for an **Insurance Product**, already stamped and signed by the organization, carrying legal coverage terms, optional security markings, and often a unique **Serial Number** prior to sale.
_Avoid_: A/C, Ân chỉ, CNBH (before issuance), GCN (before issuance), blank form

**Certificate Template**:
A formally promulgated design specification (*Mẫu ấn chỉ*) defining the regulatory version, **Packaging Unit**, **Serial Schema**, ply count, content mode (*có nội dung* vs. *không nội dung*), and ownership scope of a **Certificate**. The catalog names templates as `67/2023M`, `67/2023V`, `BHTN247`, `BHSKTD`; the print designs carry other codes (`A011`, `A013`, `IE 15`) whose relation to the template name is not stated (H19).
_Avoid_: Form code, design file, product template

**Ownership Scope** 🔶:
A proposed rule saying who may hold a **Certificate Template**'s stock — shared across the whole company and transferable between **Member Companies**, or locked to the single **Member Company** that printed it. No document describes such a rule; it follows from the open question whether a Member Company may print its own stock and where that stock may go (H5).
_Avoid_: Scope, sharing mode, branch-specific flag

**Tracking Mode** 🔶:
A proposed rule saying how a **Certificate Template**'s blanks are followed in stock — by individual **Serial Number**, or by quantity only as with an **Unserialized Certificate**. It follows from the "Không số" forms in the specification's personal-line notes (H4); the documents do not state the rule.
_Avoid_: Serialization flag, tracking type

**Packaging Unit**:
A physical counting unit (*Đơn vị đóng gói / phân phối / quản lý*)—such as a box (*thùng*), ream (*gram giấy*), **Certificate Book**, pad (*tập*), sheet (*tờ*), or card (*thẻ*)—used either as a distribution unit (*đơn vị phân phối*, such as a box) for receiving and handing over, or as a management unit (*đơn vị quản lý*, such as a ream) for counting stock, with fixed conversion ratios between them.
_Avoid_: UoM, pack size, unit of measure

**Serial Schema**:
The numbering rule assigned to a **Certificate Template** 🔶, specifying whether blanks are unserialized (*không số*), numbered by a pattern range (such as `[seq]/IE 15` or `B[seq]/22`), or encoded as a 13-digit GS1 EAN-13 barcode with an optional bundled voluntary serial.
_Avoid_: Barcode format, number mask

**Print Batch**:
A single production run (*Lô in / Lần in*) of a **Publication** or **Certificate Template** executed by a **Printer** on a given date at an agreed unit cost, capturing any **Pre-Printed Signatory** embedded in that run.
_Avoid_: Print job, batch order

**Pre-Printed Signatory**:
A branch corporate seal, director facsimile signature, or named staff contact (*Dấu & chữ ký in sẵn*) printed directly onto a branch-printed **Certificate** blank. No process says what happens to remaining stock when the signatory leaves; it is an open question (H11).
_Avoid_: Wet stamp, letterhead contact

### Inventory, Custody & Distribution

**Custodian**:
Any internal unit, **Warehouse**, employee, **Retail Agent**, or **Corporate Agency Partner** node (*Đơn vị / Cá nhân nắm giữ*) holding physical possession and accountability for **Publications** or **Certificates**.
_Avoid_: Holder, owner, account

**Superior**:
The **Custodian** that directly manages a **Subordinate** and receives its allocation requests, loss reports and settlements (*Cấp trên*) — the **Headquarters** accountant for a **Member Company**, the **Agency Management Officer** for a **Sales Department**, depending on the level.
_Avoid_: Manager, parent unit, approver

**Subordinate**:
The **Custodian** that receives stock from, and reports to, its **Superior** (*Cấp dưới*) — a **Sales Department**, a team leader (*tổ trưởng*), **Sales Officer** or **Retail Agent**, depending on the level. The chain is not a single fixed one: a Retail Agent's Superior may be the Agency Management Officer, a Sales Officer or a team leader [S AC01].
_Avoid_: Child unit, report, lower level

**Warehouse**:
A formal storage facility (*Kho ấn phẩm, ấn chỉ*) operated by **Headquarters** (*Kho TCT*) or a **Member Company** (*Kho đơn vị*) that receives printed stock and dispatches it down the custody hierarchy.
_Avoid_: Inventory, ledger, stockroom

**Stock Balance**:
The quantity of **Publications** or **Certificates** a **Custodian** holds that are not yet issued (*Tồn kho / số ấn chỉ còn tồn*).
_Avoid_: On-hand, tồn, stock level

**Stock in Transit** 🔶:
Stock tied to an **Allocation** or **Recall** whose receipt is not yet confirmed (*Ấn chỉ đang giao nhận*); it stays in the giving **Custodian**'s custody but cannot be used for anything else.
_Avoid_: Locked stock, reserved stock, pending stock

**Certificate Book**:
A bound physical container (*Quyển / Tập ấn chỉ*) holding a contiguous **Serial Range** of **Certificates** (such as 10 or 25 sets per book), typically paired with a binding stub (*cùi cuốn*) and, for personal lines, a book-end summary register (*bảng kê tổng hợp*).
_Avoid_: Bundle, stack, pad

**Serial Number**:
The unique pre-printed identifier (*Mã số ấn chỉ / Số seri*) on a serialized **Certificate**, duplicated across the **Customer Copy** and **Retained Copy** on multi-ply forms.
_Avoid_: Số CNBH (before issuance), barcode, policy number

**Unserialized Certificate**:
A **Certificate** printed without a **Serial Number** (*Ấn chỉ không số*), so it can be counted but never looked up individually.
_Avoid_: Blank form, phôi, unnumbered copy

**Serial Range**:
A contiguous, non-overlapping interval of **Serial Numbers** (*Từ số – Đến số*) belonging to a single **Certificate Template**, used to receive, allocate, recall, or audit serialized **Certificates**.
_Avoid_: Number span, batch range

**Voucher**:
The shared document shape (*Phiếu*) of every stock movement — a **Stock Receipt**, an **Allocation** or a **Recall** — recording the kind of item, the quantity, the giving and receiving unit and person, the transaction date, the person who recorded it, and any attached approval.
_Avoid_: Phiếu (unqualified), transaction, movement record

**Stock Receipt**:
An intake voucher (*Phiếu nhập kho*) recording newly printed **Publications** or **Certificates** from a **Print Batch** into a **Warehouse**, capturing quantities, **Serial Ranges**, unit cost, and approval attachments.
_Avoid_: Goods receipt, import slip, PN

**Allocation Request**:
A **Subordinate**'s formal ask (*Bảng đề nghị cấp ấn chỉ*) for a quantity of **Certificates**, naming the **Retail Agent** to receive them and leaving the **Serial Range** for the **Superior** to fill in. It reserves no stock. The Superior answers it with one **Allocation** of the same quantity or less, or rejects it with a reason; until then the Subordinate can withdraw it.
_Avoid_: Đề nghị cấp, requisition, request slip

**Allocation**:
A formal downward transfer (*Cấp phát ấn chỉ*, also called *phân phối* — `AC01`) of **Publications** or **Certificates** from a **Superior** to a **Subordinate**, made in answer to an **Allocation Request** or directly by the Superior. Custody passes when the Subordinate confirms receipt; until then it is **Stock in Transit**.
_Avoid_: Issuance (selling to a customer), export, cấp (unqualified)

**Allocation Adjustment**:
A formal correction (*Điều chỉnh cấp phát* — `AC01`) updating the recorded recipient, quantity, or **Serial Range** of a prior **Allocation** when actual physical handover differed from the initial declaration. The giving **Custodian** makes it, with a reason, while the stock is still **Stock in Transit**, and the Allocation keeps what it said before; once receipt is confirmed, a **Recall** is used instead.
_Avoid_: Re-allocation, edit slip

**Recall Request**:
A **Superior**'s formal demand (*Bảng yêu cầu thu hồi ấn chỉ*) stating how many **Certificates** of each type a **Subordinate** must return.
_Avoid_: Thu hồi (use for the Recall itself), return notice

**Recall**:
A formal upward return (*Thu hồi ấn chỉ* — `AC03`) of unused **Publications** or **Certificates** from a **Subordinate** back to a **Superior**, begun with a **Recall Request** and reducing the Subordinate's **Stock Balance** while increasing the Superior's.
_Avoid_: Return, clawback, pull-back

**Inter-Unit Loan**:
A transfer (*Mượn ấn chỉ* — `AC08`) of HQ-shared **Certificates** between two peer **Member Companies** or two peer **Sales Departments**, executed by their common **Superior** as a **Recall** from the lender followed by an **Allocation** to the borrower.
_Avoid_: Peer transfer, swap

**Loss Report**:
A declaration (*Phiếu mất, hỏng* — `AC04`) by the warehouse keeper of the **Custodian** holding them that unissued **Certificates** were lost, or damaged while a print batch was transported or while stored. The direct **Superior** approves or rejects it. Once approved, the Certificates leave stock for good; there is no "found again" step.
_Avoid_: Biên bản hủy, báo mất of an issued Certificate (that is `AC02`)

**Destruction Order**:
A disposal record removing spoiled, damaged or obsolete **Publications** and **Certificates** from stock. Voiding and destruction are named as inputs and report columns but have no described process, actor or approval (H11); the fields and approval of this record are therefore undefined.
_Avoid_: Void, cancellation, write-off

**Inventory Audit**:
A periodic or ad-hoc physical stocktaking (*Kiểm kê ấn chỉ* — `AC05`) conducted by an audit committee (*Ban kiểm kê*) down to individual **Serial Numbers**, whose co-signed **Audit Minutes** set the new baseline for subsequent **Stock Balances**.
_Avoid_: Stock check, cycle count

**Audit Minutes**:
The record (*Biên bản đối chiếu / kiểm kê ấn chỉ*) of an **Inventory Audit**'s reconciled counts, signed by both the **Superior** and the **Subordinate**.
_Avoid_: Audit report, biên bản (unqualified)

### Reporting

**Stock Report**:
A statement of the **Stock Balance** held by each **Custodian**, by month, quarter or year (*Báo cáo tồn kho*).
_Avoid_: Inventory report, tồn kho (unqualified)

**Consumption Report**:
A statement of how many **Publications** or **Certificates** have been consumed — sold, destroyed, or used — by day, month, quarter or year and by unit (*Báo cáo tiêu thụ*).
_Avoid_: Usage report, bán (unqualified)

**Usage Report**:
A statement of how a **Custodian** and every unit below it used their stock in a period (*Báo cáo tình hình sử dụng ấn chỉ*, `AC01.04`): opening stock, received, recalled from below, allocated down, returned up, issued and closing stock, by unit and template. The **Superior** reads it before an **Allocation**. Until **Settlement Batches** exist, issued figures come from **Temporary Declarations** and are not settled.
_Avoid_: Consumption report, usage schedule, báo cáo sử dụng (unqualified)

### Verification, Reconciliation & Settlement

**Customer Copy**:
The tear-off or loose physical copy (*Liên 1*) of an issued **Certificate** handed to the **Insured Customer** as proof of insurance coverage.
_Avoid_: Original copy, front sheet

**Retained Copy**:
The carbonless duplicate sheet (*Liên 2 / Bản lưu*) or binding stub (*cùi cuốn*) kept by Bao Minh after issuing a multi-ply **Certificate** and returned for verification during a **Settlement Batch**.
_Avoid_: Carbon copy, counterfoil

**Certificate Issuance Record**:
A consumption record (*Ghi nhận phát hành ấn chỉ*) marking a physical **Certificate** (and any bundled voluntary secondary serial on the same sheet) as issued against a **Policy Certificate**, capturing issuance time, sales channel, declared premium, and **Issuance Source**.
_Avoid_: Policy, contract, sale

**Issuance Source**:
Where QLAC learned that a **Certificate** was issued (*Nguồn thông tin cung cấp*) — phone, fax, quick report or usage schedule (*bảng kê*) — recorded with the issue time on every **Certificate Issuance Record**.
_Avoid_: Channel, declaration type

**Temporary Declaration**:
An early notification (*Khai báo phát sinh tạm thời* — `AC06`) of a sold **Certificate** submitted via phone, fax, or rapid report for operational visibility that carries no revenue or commission settlement authority. The **Custodian** who sold it, or a unit above it, records it; the **Certificate** stays in that Custodian's custody but leaves its **Stock Balance**. The unit that recorded it can cancel it with a reason, which puts the stock back. It can name the **Retail Agent** who sold the Certificate; the stock then comes from, and returns to, what that agent holds.
_Avoid_: Provisional policy, soft issuance

**Usage Schedule**:
A **Subordinate**'s list (*Bảng kê tình hình sử dụng ấn chỉ*) of the **Certificates** it has used, submitted with its **Retained Copies** to be settled.
_Avoid_: Bảng kê (unqualified), usage report

**Settlement Batch**:
The formal reconciliation (*Quyết toán ấn chỉ* — `AC07`) of a **Subordinate**'s **Usage Schedule** and returned **Retained Copies** against prior **Allocations** and **Temporary Declarations**, authorizing official revenue recognition and commission payout.
_Avoid_: Closing, billing run, bảng kê

**Settlement Schedule**:
The statement (*Bảng kê quyết toán*) that the **Agency Management Officer** prepares for Accounting from a verified **Settlement Batch**.
_Avoid_: Bảng kê (unqualified), accounting report

**Reissuance Case**:
An authorized replacement (*Hồ sơ phát hành lại / Cấp mới* — `AC02`) of an already-issued **Certificate** that was lost (supported by a police-certified loss report) or damaged by the **Insured Customer**. The old blank's new status, the link from old serial to new, and whether the replacement is the same policy or a new one are not stated (H10).
_Avoid_: Re-print, endorsement, duplicate

**Authorized Approver**:
The person (*Người có thẩm quyền*) entitled to approve or reject a **Reissuance Case**.
_Avoid_: Approver, manager

### Organization & Distribution Network

**Headquarters**:
The root organizational node (*Tổng Công ty / Trụ sở chính*) of Bao Minh that promulgates **Certificate Templates**, operates the central **Warehouse**, allocates HQ-shared stock to **Member Companies**, and mediates cross-branch **Inter-Unit Loans**.
_Avoid_: TCT, TSC, Head Office, HQ

**Member Company**:
A regional subsidiary branch (*Công ty thành viên / Đơn vị*, such as Bao Minh An Giang or Bao Minh Bình Dương) directly beneath **Headquarters** that operates a branch **Warehouse**, owns any branch-locked **Certificate Templates**, and oversees local departments and agents.
_Avoid_: Branch, ĐV, ĐVTV, unit

**Agency Management Officer**:
The **Member Company** officer (*Cán bộ quản lý đại lý*) who operates the branch **Warehouse**, verifies **Agency Contracts**, executes **Allocations** and **Recalls**, and reconciles **Settlement Batches** before submitting settlement schedules to accounting.
_Avoid_: CB QLĐL, NV QLĐL, warehouse clerk

**Sales Department**:
An underwriting and sales division (*Phòng khai thác / Phòng nghiệp vụ*) within a **Member Company** that requests **Certificates** from the **Agency Management Officer** and distributes them to **Sales Officers** and **Retail Agents**.
_Avoid_: Phòng NV, Phòng KT, business unit

**Sales Officer**:
An internal employee (*Khai thác viên*) within a **Sales Department** who holds **Certificates** to sell directly to **Insured Customers** or distribute stock to assigned **Retail Agents**.
_Avoid_: KTV, underwriter, salesperson

**Retail Agent**:
An external individual sales agent (*Đại lý bán lẻ*) authorized under an active **Agency Contract** to hold allocated **Certificates**, sell policies, and submit periodic **Settlement Batches**.
_Avoid_: Agent, broker, collaborator

**Agency Contract**:
The legal agreement (*Hợp đồng đại lý*) between Bao Minh and a **Retail Agent**. Before stock is allocated to a *new* Retail Agent, the Superior checks that a contract exists [S AC01.04]; whether it is checked for other allocations is not stated. QLAC keeps its own register of agents and contracts, because the source system is not named; the check informs the Superior and does not block the **Allocation**. An **Agent Transfer** to the agent does need a contract in force on that day.
_Avoid_: Partner agreement, mandate

**Agent Transfer**:
A slip by which a **Custodian** hands **Certificates** from its own stock to a **Retail Agent** it manages, or takes unsold ones back (*Phiếu giao đại lý / nhận lại từ đại lý*). The agent does not sign in, so the Custodian records it and it takes effect at once. The Certificates stay in the Custodian's custody but leave its **Stock Balance** while the agent holds them.
_Avoid_: Allocation, agent allocation

**Corporate Agency Partner**:
An external institutional distribution partner (*Đối tác đại lý tổ chức*) structured as a multi-level hierarchy that attaches either beneath a **Member Company** or directly beneath **Headquarters** under configured distribution rules.
_Avoid_: B2B partner, channel, institutional agent

### Printing Suppliers & Procurement

**Printer**:
An external printing vendor or supplier (*Nhà in*) identified by its **Tax Code** that produces **Print Batches** of **Publications** and **Certificates** for **Headquarters** or a **Member Company**.
_Avoid_: Nhà cung cấp, vendor, customer (supplier class)

**Tax Code**:
The legal tax or business-registration identifier (*Mã số thuế*) of an organization, where dependent accounting sub-units without their own identifier append a three-digit sequential suffix starting at `001` to the parent organization's identifier.
_Avoid_: MST, business license, TIN

### Adjacent Insurance Core Concepts

**Insurance Product**:
A defined coverage offering (*Sản phẩm bảo hiểm*) across motor (`BH XeCG`) or personal lines (`BHCN`) specifying insured benefits, sums insured (*STBH*), premium calculation formulas, approved discount rules, and coverage terms referenced by a **Certificate Template**.
_Avoid_: SP BH, tariff, plan

**Policy Certificate**:
The legally binding insurance contract summary (*Chứng nhận bảo hiểm / Hợp đồng bảo hiểm*) issued to an **Insured Customer** upon sale—recording policyholder, beneficiary, insured object, effective period, sum insured, premium, and VAT—backed by one or more physical **Certificates**.
_Avoid_: CNBH, GCN, GCNBH, Ấn chỉ (after issuance)

**Insured Customer**:
An individual or organization (*Khách hàng được bảo hiểm*) purchasing or covered by a **Policy Certificate**, explicitly distinct from a **Printer**, **Retail Agent**, or **Corporate Agency Partner**.
_Avoid_: KH, client, buyer, account

**Walk-In Customer**:
A shared generic customer code (*Khách hàng vãng lai*) used for simple, fixed-sum-insured products sold via pre-printed **Certificates** so low-premium sales do not proliferate master customer records, with individual insured details stored directly on the **Policy Certificate**.
_Avoid_: KH vãng lai, anonymous customer, guest
