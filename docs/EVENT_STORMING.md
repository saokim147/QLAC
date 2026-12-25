# Event Storm — Bao Minh Insurance Publication Management (QLAC)

A map of everything that happens to Bao Minh's printed stock — general **Publications** (*ấn phẩm*) and pre-printed insurance **Certificates** (*ấn chỉ*) — from template approval to destruction, rebuilt from the documents in this folder. Terms in **bold** are defined in [GLOSSARY.md](GLOSSARY.md).

This is a desk reconstruction, not a workshop. Every note traces back to a document, and nothing has been checked with Bao Minh staff. Where the flow needed a step that no document describes, the note is marked 🔶.

## What the storm shows

- The life of a blank is a custody chain: printed and received at Headquarters, allocated down level by level, then sold, returned, lost, audited or destroyed. 48 events describe it. The pivot points are the Stock Receipt being recorded, the Certificate being sold, the sale being officially settled, and the audit counts being entered.
- The documents describe two ways a sale reaches the system — a manual one (AC06 then AC07) and one through iBMI — and never say how they relate (H1, H2).
- Three things a warehouse system needs have no process at all: voiding and destroying blanks, what happens to the replaced blank after a reissuance, and what an audit does with variances (H10, H11, H12).
- Not every blank can be tracked by serial number, and one motor blank carries two serials (H4, H14, H15).

## Sources

| Tag | Document | What it contributes |
|---|---|---|
| [S] | `TailieuDacTaModuleQLAC.docx` — functional specification, last edited March 2025 | System model, data flow, processes AC01–AC08, personal-line notes (Table 10), organization structure, template catalog (Table 11), Stock Receipt wireframe |
| [E] | `MoTaCacThucThe.docx` — entity descriptions, July 2025 | Publication, Certificate, Printer, Insurance Product, Policy Certificate, Insured Customer, warehouse events, reports |
| [T] | `ThaoLuanQLAC.pptx` — integration discussion, November 2024 | How iBMI, PSEA, PREMIA and SAP hand data over today, and what QLAC is asked to do |
| [PDF] | The ten certificate print designs | Serial shapes, packaging, plies, branch-specific printing |

`[S AC01.05]` is step AC01.05 of the specification, `[T s4]` is slide 4, `[E Kho]` is the warehouse section of the entity document.

One fact about these sources shapes much of what follows. The eight process diagrams in the specification are embedded Visio drawings by a different author than the surrounding text, and all eight carry a save stamp of 5 August 2005. Processes AC01–AC08 were designed for an operation in which most participants kept paper ledgers and reported by phone and fax. The iBMI integration was written about twenty years later, and the two were never reconciled.

## How to read the notes

| Note | Meaning |
|---|---|
| 🟠 | Domain event — a fact, in past tense, that the business cares about |
| 🔵 | Command — the imperative that makes the event happen |
| 🟡 | Aggregate — the record whose rules are protected |
| 🟣 | Policy — "whenever X happens, do Y" |
| 🟢 | Read model — what the actor must see in order to decide |
| 🩷 | External system — outside QLAC's control |
| 👤 | Actor — who does it |
| ⭐ | Pivotal event — the end of one phase and the start of the next |
| 🔴 H1 … H21 | Hotspot — a conflict, a gap or an open question, listed in section 3 |
| 🔶 | Inferred — no document states this; it is a proposal to keep the flow complete |

## 1. The timeline

```mermaid
flowchart LR
    subgraph P0["Phase 0 - Template and print intake"]
        direction TB
        T1["Certificate Template approved"] --> T2["Print Batch completed"] --> T3["Stock Receipt recorded"]
    end
    subgraph P1["Phase 1 - Allocation down the custody chain"]
        direction TB
        A1["Allocation requested"] --> A2{"Approved"}
        A2 -- yes --> A3["Certificates allocated"] --> A4["Allocation receipt confirmed"]
        A2 -- no --> A5["Ends, no reason recorded"]
    end
    subgraph P2["Phase 2 - Point of sale"]
        direction TB
        S1["Certificate sold to customer - offline"]
        S1 --> S2["Temporary Declaration recorded"]
        S2 --> S3["Settlement Batch submitted"] --> S4{"Verified"}
        S4 -- correct --> S5["Issuance officially settled"] --> S6["Settlement Schedule sent to Accounting"]
        S4 -- wrong --> S7["Ends, no correction loop"]
        S1 --> S8["Serial validated for iBMI"] --> S9["Policy Certificate issued in iBMI"] --> S10["Certificate Issuance recorded from iBMI"]
        S1 --> S11["Reissuance recorded"]
    end
    subgraph P3["Phase 3 - Stock moving back up"]
        direction TB
        C1["Recall recorded"] --> C2["Inter-Unit Loan completed"]
        K1["Audit counts entered - new stock baseline"]
    end
    subgraph P4["Unissued stock leaving the chain"]
        direction TB
        L1["Certificate marked as lost"]
        V1["Certificate voided or damaged - no process"]
    end
    subgraph P5["Phase 4 - End of life"]
        direction TB
        Z1["Certificates destroyed - no process"]
    end
    T3 --> A1
    A4 --> S1
    A4 --> C1
    A4 --> K1
    A4 --> L1
    A4 --> V1
    L1 --> Z1
    V1 --> Z1
    C1 --> Z1
```

General **Publications** (letterheads, envelopes) follow the same custody events as Certificates — receipt, Allocation, Recall, destruction — counted in **Packaging Units** instead of serial numbers, with no issuance or settlement events [E Ấn phẩm] [E Kho].

## 2. The board

54 domain events: 48 in the life of the stock and 6 upstream. Three of the 48 (E04, E43, E71) are only implied or named by the documents, with no process behind them. Two more upstream events (U7, U8) are inferred and marked 🔶.

**Superior** and **Subordinate** are relative roles: the same unit is a Subordinate to the level above and a Superior to the level below [S §3].

### Phase 0 — Template and print intake

Until a Stock Receipt is recorded, nothing is trackable.

| # | 🟠 Domain event | 🔵 Command | 👤 Actor | 🟡 Aggregate | 🟣 Policy, and what happens next | Source |
|---|---|---|---|---|---|---|
| E01 | **Certificate Template approved** (*mẫu ấn phẩm được phê duyệt*) | Approve a template and record the promulgation decision (*quyết định ban hành mẫu*) and its date | An authorized person inside the organization — never named | Certificate Template | Whenever a template is approved, list it in the template catalog (*Danh mục mẫu ấn chỉ*) with `Còn sử dụng = 1` | [E Ấn phẩm] [S §5.2, Table 11] |
| E02 | **Print Batch completed** (*lần in*) | The Printer prints the batch | Printer 🩷 | Print Batch | Whenever a print batch is delivered, record a Stock Receipt. The same template may be printed many times, on different dates, by different Printers | [E Ấn phẩm] 🔶 no print order or approval step is described |
| E03 | ⭐ **Stock Receipt recorded** (*Phiếu nhập kho*) | Record the receipt, one line per template: quantity, from-serial, to-serial, unit price, amount; attach the supporting documents (*chứng từ đính kèm*) | Headquarters accountant (*Kế toán TSC*) — or a Member Company receiving its own branch-printed forms 🔴 H5 | Stock Receipt | The wireframe fixes the arithmetic: 2.000 books × 10 = 20.000 serials, `250000001`–`250020000`; amount = quantity × unit price | [S §2] [S §5.2 wireframe `PN250001`] |
| E04 | **Certificates in stock** (*nhập kho TCT*) | Consequence of E03 | — | Certificate, Certificate Book | Every serialized Certificate now exists with a template, a Serial Number, a book, a Warehouse and the status "in stock". An Unserialized Certificate, or a general Publication, exists only as a quantity 🔴 H4 | [S §2] [S §5.2] 🔶 the per-certificate registration is implied, not described |

Hotspots here: H4, H5, H6, H14, H18, H19.

### Phase 1 — Allocation: stock moves down the chain (AC01)

Repeats at every level: Headquarters → Member Company → Sales Department → Sales Officer → Retail Agent, and into Corporate Agency Partner trees [S §2]. The chain is not a single fixed one — a Retail Agent's Superior may be the Agency Management Officer, a Sales Officer or a team leader (*tổ trưởng*) [S AC01] (H13).

| # | 🟠 Domain event | 🔵 Command | 👤 Actor | 🟡 Aggregate | 🟣 Policy, and what happens next | Source |
|---|---|---|---|---|---|---|
| E11 | **Allocation requested** (*Bảng đề nghị cấp ấn chỉ*) | Submit a request stating the requesting unit, the quantity wanted in books and the Retail Agent to receive it; the serial span is left for the Superior to fill in | Subordinate | Allocation | Whenever a request arrives, the Superior reviews it | [S AC01.01–03] · manual |
| E12 | **Allocation approved** or **Allocation rejected** (*Đồng ý / Không đồng ý*) | Review and decide: look at the Subordinate's settlement and usage record; for a new Retail Agent, check that an Agency Contract exists | Superior | Allocation | Needs the Subordinate's usage report and an agent lookup 🟢, both built. A rejection simply ends the process 🔴 H9 | [S AC01.04] · system + manual |
| E13 | **Certificates allocated** (*giao nhận ấn chỉ*) | Record what was actually handed over — quantity, from-serial, to-serial, receiving agent — then hand over the stock | Superior | Allocation | Whenever stock is handed over, the Subordinate must confirm receipt | [S AC01.05] · system + manual |
| E14 | **Allocation receipt confirmed** | Confirm receipt — in the system, or by signing the Superior's ledger | Subordinate | Allocation | Whenever receipt is confirmed, custody passes to the Subordinate 🔶 (no document says at which step the holder changes) 🔴 H7, H13 | [S AC01.06] |
| E15 | **Subordinate's ledger updated** (*sổ theo dõi*) | Record the receipt in the Subordinate's own paper ledger | Subordinate | — | A manual mirror of E13, kept for later reconciliation. It produces no system event | [S AC01.07] · manual |
| E16 | **Allocation Adjustment submitted** (*Bảng điều chỉnh cấp ấn chỉ*) | Submit what was declared against what was actually handed to the agent, and which agent actually received it | Subordinate | Allocation Adjustment | Whenever the quantity or serials given to the agent differ from what was declared, submit an adjustment | [S AC01.08–10] · manual |
| E17 | **Allocation adjusted** | Look up the earlier allocation and enter the corrected figures | Superior | Allocation | No approval, and no check that the corrected serials are not already issued, lost or settled 🔴 H8 | [S AC01.11] · system |

Hotspots here: H7, H8, H9, H13.

### Phase 2 — Point of sale: a blank becomes a policy

The documents tell two stories here that never meet: a manual one written for a paper operation (2b, 2c) and the iBMI one (2d).

**2a — The sale**

| # | 🟠 Domain event | 🔵 Command | 👤 Actor | 🟡 Aggregate | 🟣 Policy, and what happens next | Source |
|---|---|---|---|---|---|---|
| E21 | ⭐ **Certificate sold to customer** | Fill in the policy details on the blank and hand over the Customer Copy; the Certificate thereby becomes a Policy Certificate | Sales Officer or Retail Agent (*Cán bộ doanh nghiệp / Đại lý / Hình thức khác*) | — happens outside any system | Whenever a Certificate is sold, it is reported (2b), settled (2c) or captured through iBMI (2d) | [S §2] [E Ấn chỉ] [E CNBH] [PDF A011] |

**2b — Temporary Declaration (AC06)**

| # | 🟠 Domain event | 🔵 Command | 👤 Actor | 🟡 Aggregate | 🟣 Policy, and what happens next | Source |
|---|---|---|---|---|---|---|
| E22 | **Issuance reported** (*điện thoại / fax / báo cáo nhanh*) | Report the sale up the chain — agent to Sales Officer at once, Sales Officer to Agency Management Officer by end of day | Subordinate (whoever received the stock directly from the Agency Management Officer) | — | Timing varies by level and by company; the higher the level, the later the system learns | [S AC06.01–02] · manual |
| E23 | **Temporary Declaration recorded** | Record the Certificate as *"Đã phát hành"* with the issue time and the source — phone, fax or quick report | Agency Management Officer | Certificate Issuance Record | Carries no settlement value, yet gets the same status label as E26 🔴 H2 | [S AC06.03] · system |

**2c — Official settlement (AC07)**

| # | 🟠 Domain event | 🔵 Command | 👤 Actor | 🟡 Aggregate | 🟣 Policy, and what happens next | Source |
|---|---|---|---|---|---|---|
| E24 | **Settlement Batch submitted** | Submit the Usage Schedule (*bảng kê tình hình sử dụng ấn chỉ*) together with the stubs (*cùi cuốn ấn chỉ*) | Subordinate | Settlement Batch | Whenever a Settlement Batch arrives, verify it | [S AC07.01] · manual |
| E25 | **Settlement verified** or **Settlement discrepancy found** (*Đúng / Sai*) | Check the stubs and the schedule against the temporary-declaration report and the stock report | Agency Management Officer | Settlement Batch | Needs two reports 🟢. `Sai` ends the process with no correction loop 🔴 H9 | [S AC07.02–03] · system + manual |
| E26 | ⭐ **Issuance officially settled** | Record the Certificate as *"Đã phát hành"* with source *"bảng kê"* | Agency Management Officer | Settlement Batch | Whenever a Settlement Batch is valid, compute revenue and commission for the Subordinate | [S AC07.04] · system |
| E27 | **Settlement Schedule sent to Accounting** (*bảng kê quyết toán với kế toán*) | Prepare the Settlement Schedule for Accounting | Agency Management Officer | Settlement Batch | | [S §2] |
| E28 | **Revenue recognised, commission settled** | Outside QLAC | SAP 🩷 | — | iBMI also exports schedules to SAP, with SAP contract numbers for motorbikes | [S AC07.04] [T s2–3] 🔴 H20 |

**2d — iBMI integration**

| # | 🟠 Domain event | 🔵 Command | 👤 Actor | 🟡 Aggregate | 🟣 Policy, and what happens next | Source |
|---|---|---|---|---|---|---|
| E29 | **Serial validated** or **Serial rejected** for iBMI (*"Có, không có"*) | iBMI asks QLAC whether a certificate number exists (*Truy vấn số CNBH*) | iBMI 🩷 | Certificate | Whenever iBMI asks, answer yes or no; on "not found" iBMI sends the user back to certificate entry (the arrow is labelled *"Từ ấn chỉ không có"*). Today iBMI only checks the barcode's structure 🔴 H3, H15 | [T s2, s4] |
| E30 | **Policy Certificate issued in iBMI** | Issue the CNBH in the order system | iBMI 🩷 | Policy Certificate | Whenever iBMI issues a CNBH, it reports it to QLAC | [S §1] [T s2] |
| E31 | **Certificate Issuance recorded from iBMI** (*Ghi nhận a/c đã phát hành*, *Cung cấp CNBH đã cấp*) | Report issued certificates to QLAC | iBMI 🩷 → QLAC | Certificate Issuance Record | No document says how this relates to E23 and E26, what source value it gets, or whether it covers personal lines — the personal-line half of Slide 4 is empty 🔴 H1 | [S §1] [T s4] |
| E32 | **Policy data exported downstream** | Outside QLAC | PSEA 🩷, PREMIA 🩷, SAP 🩷 | — | Cars go to PSEA then SAP; motorbikes to SAP; group policy H0931 sits in PREMIA; the rest stays in iBMI for statistics | [T s2–3] |

**2e — Exceptions**

| # | 🟠 Domain event | 🔵 Command | 👤 Actor | 🟡 Aggregate | 🟣 Policy, and what happens next | Source |
|---|---|---|---|---|---|---|
| E33 | **Reissuance requested** | Submit the dossier — a police-certified loss report, or the damaged Certificate — to the original issuer or straight to the company | Insured Customer | Reissuance Case | | [S AC02.01–04] · manual |
| E34 | **Reissuance dossier forwarded** | Forward the dossier | Issuer (Sales Officer or Retail Agent) | Reissuance Case | Whenever an issuer receives a dossier, forward it to the Authorized Approver | [S AC02.05] |
| E35 | **Reissuance approved** or **Reissuance rejected** | Verify with a system lookup, then decide by hand | Authorized Approver | Reissuance Case | Needs a lookup of the original Certificate 🟢 | [S AC02.06] · system + manual |
| E36 | **Replacement Certificate issued** | Fill in a new blank and hand it to the customer | Issuer | Reissuance Case | Whenever a replacement is issued, send the details to the Agency Management Officer | [S AC02.07–09] · manual |
| E37 | **Customer notified of rejection** | Notify the customer | Issuer | Reissuance Case | | [S AC02.12–13] · manual |
| E38 | **Reissuance recorded** | Enter the reissuance in the system | Agency Management Officer | Reissuance Case | Nothing is said about the old Certificate's new status, the link from old serial to new, or whose stock the replacement came from 🔴 H10 | [S AC02.10–11] · system |
| E39 | **Certificate loss reported** (*Báo cáo mất ấn chỉ*) | Report that an unissued Certificate has been lost | Subordinate — any Custodian except the Insured Customer | Loss Report | | [S AC04.01–03] · manual |
| E40 | **Loss accepted** or **Loss report rejected** (*đúng / Không*) | Verify and decide | Superior | Loss Report | A rejection simply ends the process 🔴 H9 | [S AC04.04] · manual |
| E41 | **Certificate marked as lost** | Find the Certificate and change its status | Superior | Certificate | Needs a fast certificate search 🟢. Whenever a loss is accepted, start the company's follow-up procedure | [S AC04.05] · system |
| E42 | **Company follow-up started** | Disciplinary or regulatory steps under company rules | Superior | — | Outside QLAC | [S AC04.06] · manual |
| E43 | **Certificate voided or damaged** (*hư hỏng, hủy bỏ*) | No process described | Unknown | Certificate | Named as an input and counted in the consumption report, but has no workflow, actor or approval 🔴 H11 | [S §1] [E Kho] [E Báo cáo] 🔶 |

Hotspots in Phase 2: H1, H2, H3, H9, H10, H11, H15, H19, H20.

### Phase 3 — Stock moves back up: Recall, Loan, Audit (AC03, AC08, AC05)

| # | 🟠 Domain event | 🔵 Command | 👤 Actor | 🟡 Aggregate | 🟣 Policy, and what happens next | Source |
|---|---|---|---|---|---|---|
| E51 | **Recall quantity decided** | Review the Subordinate's Stock Balance | Superior | Recall | Needs the Subordinate's stock report 🟢 | [S AC03.01] · system |
| E52 | **Recall requested** (*Bảng yêu cầu thu hồi ấn chỉ*) | Send a Recall Request stating the quantity of each certificate type | Superior | Recall | | [S AC03.02–03] · manual |
| E53 | **Certificates collected from sub-units** | Collect the stock from the Subordinate's own subordinates | Subordinate | Recall | Needs stock reports for those sub-units 🟢 | [S AC03.04] · manual |
| E54 | **Subordinate's stock updated for the recall** | Record the recalled figures, in the system or in a ledger | Subordinate | Recall | Both sides record the same movement 🔴 H7 | [S AC03.05] · system + manual |
| E55 | **Certificates returned with a schedule** (*bảng kê*) | Send the physical stock and the schedule | Subordinate | Recall | | [S AC03.06–07] · manual |
| E56 | **Recall recorded** — the Subordinate's stock falls, the Superior's rises | Update the system from the schedule | Superior | Recall | No state for stock in transit, and no check of returned against requested 🔴 H7 | [S AC03.08] · system |
| E57 | **Inter-Unit Loan completed** (*Mượn ấn chỉ*) | Recall from the lender, then allocate to the borrower | Headquarters accountant (between two Member Companies) or Agency Management Officer (between two Sales Departments) | Inter-Unit Loan | Whenever two peers want each other's certificates, recall from the lender, then allocate to the borrower. There is no step for returning the loan 🔴 H17 | [S AC08] |
| E58 | **Audit committee formed** (*Ban kiểm kê*) | Form the committee — Accounting and Statistics, Agency Management, Claims and others | Superior | Inventory Audit | | [S AC05.01] · manual |
| E59 | **Audit scheduled and notified** | Plan the work and give notice | Superior, then Subordinate | Inventory Audit | | [S AC05.02–04] · manual |
| E60 | **Subordinate self-audit completed** | Audit its own subordinates, printing stock reports or using ledgers | Subordinate | Inventory Audit | Needs stock reports 🟢 | [S AC05.05] · system + manual |
| E61 | **Counts reconciled, serial by serial** | Reconcile down to each Serial Number | Superior and Subordinate together | Inventory Audit | | [S AC05.06] · manual |
| E62 | ⭐ **Audit counts entered** — they become the stock baseline | Enter the audited counts | Superior and Subordinate together | Inventory Audit | Whenever audit counts are entered, use them to compute stock from then on 🔴 H12 | [S AC05.06 again and AC05.07 in the table; AC05.07–08 in the diagram] · system |
| E63 | **Audit minutes signed** (*Biên bản đối chiếu / kiểm kê*) | Draft and co-sign the Audit Minutes | Superior and Subordinate together | Inventory Audit | | [S AC05.07] · manual |

Hotspots here: H7, H12, H16, H17.

### Phase 4 — End of life

| # | 🟠 Domain event | 🔵 Command | 👤 Actor | 🟡 Aggregate | 🟣 Policy, and what happens next | Source |
|---|---|---|---|---|---|---|
| E71 | **Certificates destroyed** (*Hủy*) | No process described | Unknown | Destruction Order | The entity document asks *"hủy khi nào? bởi ai?"* and counts "đã hủy" in consumption, but answers neither 🔴 H11 | [E Kho] [E Báo cáo] 🔶 |

### Upstream and master data

| # | 🟠 Domain event | Source and notes |
|---|---|---|
| U1 | **Organization structure defined** — the internal tree, and a Corporate Agency Partner attached to a Member Company or to Headquarters | [S §5.1] 🔴 H16 |
| U2 | **Agency Contract signed** | [S AC01.04] — looked up before stock is allocated to a new Retail Agent; the system holding it is not named, so QLAC keeps its own register |
| U3 | **Retail Agent registered** — code and name | [S AC01.01, AC01.04] |
| U4 | **Printer registered** — name, Tax Code, address, business line | [E Nhà in] |
| U5 | **Insurance Product defined** — benefits, sums insured, premium formula, approved discounts | [E Sản phẩm BH] — adjacent domain, outside QLAC |
| U6 | **Insured Customer registered**, or the shared Walk-In Customer code used for a small sale | [E Khách hàng] — adjacent domain, outside QLAC |
| U7 🔶 | **Certificate Template retired** | Implied by `Còn sử dụng = 0` [S Table 11]; no actor or process is described (H11) |
| U8 🔶 | **Pre-Printed Signatory no longer valid** | Implied by the branch forms printed with a seal, a signature and a named staff member [PDF]; no process says what happens to the remaining stock (H11) |

## 3. Hotspots

Ordered by how much they change the model.

### Tier 1 — these change the model

**H1 · Two issuance pipelines that never meet.** [S §1] and [T s4] say iBMI reports issued certificates to QLAC. [S AC06–AC07], written for a paper operation, say agents phone in sales and later hand over stubs, and the Agency Management Officer types the result in. No document says which products take which route, how two records of the same sale are told apart, or what QLAC should do for personal lines — the personal-line half of Slide 4 is empty. *Which products are issued through iBMI, and is a sale reported by iBMI a settled sale?*

**H2 · "Đã phát hành" is one label for two different facts.** A Temporary Declaration [S AC06.03] and an official settlement [S AC07.04] both set the status to *"Đã phát hành"*; only the recorded source differs, and only the second has settlement value. *Are these two statuses, or one status plus a separate settlement flag?*

Working design since 2026-12-24, not yet confirmed: one stock status, issued, linked to the Temporary Declaration that set it. Settlement (AC07) is not built and would be recorded separately.

**H3 · A yes-or-no answer is not enough to validate a blank.** Slide 4 has QLAC answer *"Có, không có"*, and iBMI today only checks the barcode's structure [T s2]. Nothing says whether the blank must be unused, held by the unit or agent doing the issuance, of a template still in use, or not lost. *What must be true of a Certificate for iBMI to accept it?*

**H4 · Not every blank has a serial number.** Four of the seven personal-line forms in Table 10 are *"Không số"*, and [PDF] confirm the Bình Dương, An Giang and Bà Rịa – Vũng Tàu forms are loose sheets printed four to an A4 page, with a blank `Số GCN:` line where one exists at all. Two more are *"không số trên tập"* with only a book-level range [S Table 10] — yet the print designs of those two booklets carry a per-sheet serial placeholder (`…/IE 15`, `…/IB 15`) [PDF]. Every process AC01–AC07 and the Stock Receipt screen assume a from–to serial span. *Is a template without serials tracked by quantity only, and are those booklets individually numbered or not?*

**H5 · Who prints, and who pays.** Table 10 asks *"TCT in hay đ/v in?"* for all seven personal-line forms and leaves the answer column blank; it also asks whether the printing cost is stationery expense or something else, and whether Headquarters cares at all under a lump-sum budget [S Table 10]. The branch forms carry a pre-printed seal, a director's signature and — on the Bình Dương form — a named staff member's phone number [PDF]. *Can a Member Company receive its own print run, and is branch-printed stock confined to that Member Company?*

**H6 · Stock-in has a screen and no process.** The Stock Receipt exists as a wireframe (`PN250001`) [S §5.2] and one sentence in the data flow [S §2]. There is no AC process and no approval step, and the screen has no printer, no receiving warehouse and three unnamed buttons for attachments. *Who authorises a print run, and who confirms the receipt?*

**H7 · Two parties record the same movement.** In a recall the Subordinate updates the system [S AC03.05] and then the Superior updates it again from the schedule [S AC03.08]. In an allocation, stock is handed over in one step [S AC01.05] and receipt confirmed in another [S AC01.06]. Nothing says when custody changes hands or what state the stock is in between. *Does custody pass on handover or on confirmation, and which side is the single recorder?*

Decided on 2026-12-23 for recalls, matching how allocations already work: custody passes on confirmation. The Subordinate records the return, which puts the stock in transit but leaves it with the Subordinate. The Superior confirms receipt, and only then does the stock become the Superior's. If the figures do not match the schedule, the Superior sends the return back instead of correcting it.

### Tier 2 — missing processes

**H8 · An Allocation Adjustment has no gate.** The Superior simply looks up the earlier allocation and types new figures [S AC01.11] — no approval, and no check that the serials being reassigned are not already issued, lost or settled. *Is an adjustment a corrective record that keeps the original, and what must it validate?*

Decided on 2026-12-24: only the Superior who gave the stock can adjust, with a reason and only until the Subordinate confirms receipt; after that, a recall corrects it. The Allocation keeps what it said before each adjustment. The new serials and quantities must be available in the Superior's stock or already held by this Allocation, so issued or lost ones cannot be used.

**H9 · Every rejection is a dead end.** A refused allocation [S AC01.04], a refused loss report [S AC04.04] and a failed settlement check [S AC07.03] all jump straight to "end" — no reason captured, nobody told, no resubmission. *What should happen on each?*

Decided on 2026-12-24 for allocation requests: a rejection needs a reason, which the Subordinate sees on the request. Nobody is notified outside the system, and the Subordinate sends a new request instead of reopening the old one. Making the Allocation is the approval, one Allocation answers one request, and a Superior may still allocate without a request. Rejected loss reports and settlements are still open.

**H10 · Reissuance leaves the old blank in limbo.** AC02 ends with the new serial being entered [S AC02.11]; the entity document adds only *"hủy CNBH cũ, cấp CNBH mới với nội dung như cũ"* [E Kho]. Nothing says what status the old Certificate gets, whether old and new are linked, whose stock the replacement blank comes from, or whether iBMI must also reissue the policy. *What happens to the old Certificate, and is the replacement a new policy or the same one?*

**H11 · Nothing ever voids or destroys a blank.** "Hư hỏng, hủy bỏ" appear in the input list [S §1] and "đã hủy" in the consumption report [E Báo cáo]; the entity document asks *"hủy khi nào? bởi ai?"* [E Kho]. No process answers. Also uncovered: stock of a retired template (`Còn sử dụng = 0` [S Table 11]) and branch stock bearing a departed signatory [PDF]. *What is the void-and-destroy process, and who approves it?*

**H12 · An audit resets the baseline silently.** Entered counts *"sẽ được sử dụng để tính tồn kho sau này"* [S AC05], but nothing says what happens to a serial that is short or surplus, whether a shortage becomes a loss, or how book stock is reconciled to the count. *What status do variances get, and does an audit overwrite history?*

### Tier 3 — rules and definitions still open

**H13 · Who is actually online.** The AC processes are written for actors who may keep only paper ledgers [S AC01.04–07, AC03.05, AC05.05], and an allocation request names the receiving agent while the Subordinate may be a whole department [S AC01.01], and a Retail Agent's Superior may be a team leader rather than a Sales Department [S AC01]. *Which Custodians use the system today, and is custody tracked down to the named Retail Agent?*

**H14 · The units do not line up.** Table 11 lists `BHTN247` and `BHSKTD` as `Tờ` × `8` [S Table 11]; the motor templates are `Quyển` × `10`, which the wireframe arithmetic confirms; the personal booklets in [PDF] hold 25 sets per book; the branch forms are four cards per A4 sheet; general Publications use `thùng` → `gram giấy` [E Ấn phẩm]. *What are the real packaging units and conversion ratios for each template?*

**H15 · One motor blank, two serials.** `A011` and `A012` carry an EAN-13 barcode for the compulsory cover and a separate voluntary serial (`…/H2A/23`, `…/H3A/23`) plus `Số HĐ` on the same sheet [PDF]. One blank can therefore back two policies. *Which serial does iBMI validate, and how is the voluntary part recorded?*

**H16 · Corporate agency distribution is undefined.** A Corporate Agency Partner may hang off a Member Company or off Headquarters, with a *"Hình thức 02: Phân phối theo định nghĩa"* and no further explanation [S §5.1]. *What is "phân phối theo định nghĩa", and who allocates into a partner tree?*

**H17 · A loan that is never returned.** AC08 is a recall from the lender followed by an allocation to the borrower [S AC08] — after which the stock is simply the borrower's. Whether stock printed by a Member Company may be lent is not addressed; the catalog has no ownership or sharing column [S Table 11] 🔶. *Is an Inter-Unit Loan a permanent transfer or a time-limited one?*

**H18 · Serial rules are unstated.** Three serial shapes appear: `250000001` (nine digits; the leading `25` may be the year — my reading) [S §5.2]; EAN-13 with two different company prefixes, `4081` and `4065` [PDF]; and suffixes such as `…/IE 15` or `B…/22` [PDF]. Nothing states the format per template, the uniqueness scope, an overlap check on receipt, or whether a book may be split. *What is the serial rule per template, and are ranges checked for overlap?*

**H19 · One blank, three codes.** The same motor blank is `A011` (mã ấn chỉ), `67/2023M` (mẫu) and `…/H2A/23` (serial suffix). Table 11 describes `67/2023M` as the *voluntary* motorcycle certificate [S Table 11], while the printed `A011` carries a compulsory cover and a voluntary cover [PDF]. *Which code identifies a Certificate Template, and how do the others relate to it?*

**H20 · Where money truth lives.** The entity document wants revenue reports inside QLAC [E Báo cáo], while revenue and commission are computed from settlement data [S AC07.04] and land in SAP through iBMI [T s2–3]. Each blank has a unit price [S §5.2], but no document says whether a lost blank is charged to anyone. The glossary's **Certificate Issuance Record** already assumes a premium snapshot, which the specification does not list among QLAC's managed fields [S §5.2]. *Does QLAC store premium per Certificate, or only report what iBMI sends?*

**H21 · No permissions, no audit trail.** No document states who may see or move another unit's stock, or that changes must be logged. *Is access scoped to a Superior's own subtree?*

## 4. Aggregates and the rules they protect

A first design-level sketch. Rules marked 🔶 are proposals; where a rule is simply missing, the hotspot is named instead.

| 🟡 Aggregate | 🔵 Commands it accepts | 🟠 Events it emits | Rules the documents state | Rules only implied 🔶, or missing |
|---|---|---|---|---|
| Certificate Template | Approve; retire | E01 | Has a promulgation decision and an approval date; carries a packaging unit and a count per unit; has a "still in use" flag [E Ấn phẩm] [S Table 11] | 🔶 Stock of a retired template can no longer be allocated; a sale reported late can still be declared |
| Stock Receipt | Record | E03, E04 | One receipt may cover several templates; every receipt has its own code; lines carry quantity, from-serial, to-serial, unit price and amount; supporting documents are attached [S §5.2] [E Kho] | 🔶 Serial spans of one template never overlap |
| Certificate | Transfer custody; mark issued, lost, voided or replaced | E14, E23, E26, E31, E38, E41, E43, E71 | One holder and one status at a time (*ai đang nắm giữ*, *tình trạng*) [S §5.2] | 🔶 Only the current holder can issue it, and only once; a lost or voided Certificate can never be issued |
| Allocation | Request; approve or reject; record the handover; confirm receipt; adjust | E11–E17 | The Superior records the actual serials; the Subordinate confirms receipt; an adjustment refers back to the original Allocation [S AC01] | 🔶 Serials must come from the Superior's own stock. The missing approval on an adjustment (H8) is a gap, not a rule |
| Recall | Decide; request; record on each side | E51–E56 | Net effect: the Subordinate's stock falls, the Superior's rises [S AC03] | 🔶 Returned serials must be unissued |
| Loss Report | Submit; accept or reject; mark lost | E39–E41 | Covers only blanks not yet issued; may be filed by any holder except the customer [S AC04] | |
| Certificate Issuance Record | Record a Temporary Declaration; record an official settlement; record from iBMI | E23, E26, E31 | Holds the status, the issue time and the Issuance Source; a Temporary Declaration has no settlement value; the *"bảng kê"* source drives revenue and commission [S AC06–AC07] | 🔶 One record per Certificate; temporary-to-official is a progression, not a second issuance |
| Settlement Batch | Submit; verify; confirm | E24–E27 | Only a direct recipient of the Agency Management Officer settles; needs the Usage Schedule and the stubs; checked against two reports [S AC07] | |
| Reissuance Case | Submit a dossier; approve or reject; record | E33–E38 | The dossier is a police-certified loss report or the damaged blank; a person decides [S AC02] | 🔶 The old Certificate becomes "replaced" and is linked to the new one |
| Inventory Audit | Form a committee; enter counts; sign minutes | E58–E63 | Counted serial by serial; the entered counts become the baseline; the minutes are co-signed [S AC05] | 🔶 Every variance gets a status and a reason |
| Destruction Order | None described | E71 | — | 🔶 Approval, a witness and a list of the serials destroyed |

**One document shape for every movement?** [E Kho] proposes a single shape — code, type, kind of item, quantity, giving unit and person, receiving unit and person, transaction date, the person who recorded it, attached approval. It fits Allocation and Recall, which have two parties. It does not fit a Loss Report, a Settlement Batch or an Inventory Audit, which have one.

### The status words the documents use

| Status word in the documents | What it means here | Set by |
|---|---|---|
| *còn tồn* | in stock, not issued | E04 |
| *phân phối / lưu thông* | handed down the chain | E13, E14 |
| *Đã phát hành*, temporary source | reported by phone, fax or quick report; not settleable | E23 |
| *Đã phát hành*, source *bảng kê* | officially settled | E26 |
| *mất* | lost before issue | E41 |
| *hư hỏng*, *hủy bỏ* | damaged or voided | E43 |
| *phát hành lại* | named in AC02 as the process, not as a status of the old blank; the status the replaced Certificate gets is unstated 🔴 H10 | E38 |

Sources: [S §1] [S AC02] [S AC04] [S AC06] [S AC07]. Two different facts share one label — that is H2.

## 5. External systems

| 🩷 System | What it does in this domain | Direction | Source |
|---|---|---|---|
| iBMI (*Hệ thống QLĐH – phân hệ cấp đơn*) | Issues the CNBH; asks QLAC whether a serial is valid; reports issued certificates to QLAC | iBMI ↔ QLAC | [S §1] [T s2, s4] |
| PSEA | Receives car data from iBMI and feeds SAP | iBMI → PSEA → SAP | [T s2] |
| PREMIA | Holds group policy H0931; sends contract and claims data to iBMI | PREMIA → iBMI | [T s3] |
| SAP | Accounting; receives schedules from iBMI, and the Settlement Schedule from the Agency Management Officer 🔶 | iBMI → SAP; QLAC → SAP 🔶 | [T s2–3] [S §2] |
| Agency-contract register | Says whether a Retail Agent has a contract; consulted before allocating to a new agent | QLAC → register | [S AC01.04] — the system is not named; until it is, contracts are entered in QLAC |
| Printer | Produces Print Batches | offline → Stock Receipt | [E Nhà in] |
| Police | Certifies the customer's loss report | offline | [S AC02.01] |

## 6. Read models

| 🟢 Read model | Needed for | Source |
|---|---|---|
| The Subordinate's usage and settlement report (*báo cáo tình hình sử dụng ấn chỉ của cấp dưới*) | Allocation approval (E12) | [S AC01.04] |
| Retail Agent search and contract lookup | Allocation to a new agent (E12) | [S AC01.04] |
| Stock report by unit (*báo cáo tồn kho*) — a Superior's view of a Subordinate, or a Subordinate's view of its sub-units | Recall decision (E51), collection (E53), audit (E60), settlement check (E25) | [S AC03.01, AC03.04, AC05.05, AC07.03] |
| Certificate search (*tra cứu ấn chỉ nhanh*) | Marking a blank lost (E41); verifying a reissuance (E35) | [S AC04.05, AC02.06] |
| Temporary-declaration report (*báo cáo tình hình khai báo phát sinh tạm thời*) | Settlement check (E25) | [S AC07.03] |
| Lookup of the earlier allocation | Allocation adjustment (E17) | [S AC01.11] |
| The serial lookup answer given to iBMI | Validation (E29) | [T s4] |
| Stock, consumption and revenue reports by unit and period | Management reporting | [E Báo cáo] [S §1] |

## 7. Where the events belong (draft contexts)

| Context | Events | Kind |
|---|---|---|
| Catalog and procurement | E01, E02, U4, U7, U8 | Supporting |
| Custody and distribution | E03, E04, E11–E17, E39–E43, E51–E63, E71, U1–U3 | Core |
| Verification and settlement | E21–E38 | Core |
| Insurance core and accounting | E28, E30, E32, U5, U6 | Adjacent — outside QLAC |

The boundary that matters is between the two core contexts and iBMI: E29 to E31 are the only place where a QLAC answer can stop a sale.

## 8. Terms this storm added to the glossary

The storm could not be written with the terms already in [GLOSSARY.md] before it. Eleven were added for it, each a word the documents already use:

- **Superior**, **Subordinate** (*cấp trên, cấp dưới*) — the two ends of every custody movement
- **Allocation Request** (*bảng đề nghị cấp ấn chỉ*) and **Recall Request** (*bảng yêu cầu thu hồi ấn chỉ*)
- **Usage Schedule** (*bảng kê tình hình sử dụng ấn chỉ*) and **Settlement Schedule** (*bảng kê quyết toán*)
- **Audit Minutes** (*biên bản đối chiếu / kiểm kê*)
- **Issuance Source** (*nguồn thông tin cung cấp*)
- **Unserialized Certificate** (*ấn chỉ không số*) and **Stock Balance** (*tồn kho*)
- **Authorized Approver** (*người có thẩm quyền*)

Still unnamed, and waiting on a decision: the list of Certificate statuses (H2, H11) and whether an iBMI-reported sale is its own Issuance Source (H1).

The glossary also holds later entries that are our proposals rather than the documents' words — **Ownership Scope**, **Tracking Mode**, **Serial Schema** — and entries such as **Voucher**, **Stock Report** and **Walk-In Customer** that the storm refers to without listing above.
