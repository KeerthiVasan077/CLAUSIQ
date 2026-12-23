"""Generate a realistic 3-page mock government notice PDF in /fixtures/sample_notice.pdf."""

from __future__ import annotations

from pathlib import Path

try:
    import pymupdf as fitz
except ImportError:
    import fitz

FIXTURES_DIR = Path(__file__).resolve().parent
OUTPUT_PDF = FIXTURES_DIR / "sample_notice.pdf"

PAGE_W, PAGE_H = 612, 792  # US Letter
MARGIN_X = 54
CONTENT_W = PAGE_W - 2 * MARGIN_X

INK = (0.11, 0.12, 0.15)
MUTED = (0.35, 0.38, 0.44)
RULE = (0.72, 0.75, 0.80)
ACCENT = (0.14, 0.27, 0.45)
BOX_BG = (0.95, 0.96, 0.98)
WARN_BG = (0.99, 0.96, 0.92)
WARN_BORDER = (0.78, 0.50, 0.18)


def draw_header(page: fitz.Page, page_num: int, total_pages: int = 3) -> float:
    if page_num == 1:
        # Official top bar
        page.draw_rect(fitz.Rect(0, 0, PAGE_W, 8), fill=ACCENT, color=None)
        page.insert_text(
            (MARGIN_X, 42),
            "DEPARTMENT OF REVENUE & COMMERCIAL COMPLIANCE",
            fontsize=11,
            fontname="hebo",
            color=ACCENT,
        )
        page.insert_text(
            (MARGIN_X, 56),
            "Office of Municipal Business Licensing  |  400 Civic Center Plaza, Suite 220",
            fontsize=8.5,
            fontname="helv",
            color=MUTED,
        )
        page.insert_text(
            (PAGE_W - MARGIN_X - 135, 42),
            "SAMPLE MOCK NOTICE",
            fontsize=8,
            fontname="hebo",
            color=(0.68, 0.24, 0.16),
        )
        page.insert_text(
            (PAGE_W - MARGIN_X - 135, 55),
            "For Testing Only — Fictional",
            fontsize=7.5,
            fontname="helv",
            color=MUTED,
        )
        page.draw_line((MARGIN_X, 68), (PAGE_W - MARGIN_X, 68), color=ACCENT, width=1.2)
        return 86
    else:
        page.insert_text(
            (MARGIN_X, 38),
            "NOTICE NO. NP-2026-4419  |  COMMERCIAL LICENSE & EXCISE RECONCILIATION",
            fontsize=8,
            fontname="hebo",
            color=MUTED,
        )
        page.insert_text(
            (PAGE_W - MARGIN_X - 55, 38),
            f"Page {page_num} of {total_pages}",
            fontsize=8,
            fontname="helv",
            color=MUTED,
        )
        page.draw_line((MARGIN_X, 46), (PAGE_W - MARGIN_X, 46), color=RULE, width=0.75)
        return 66


def draw_footer(page: fitz.Page, page_num: int, total_pages: int = 3) -> None:
    y = PAGE_H - 36
    page.draw_line((MARGIN_X, y - 10), (PAGE_W - MARGIN_X, y - 10), color=RULE, width=0.5)
    page.insert_text(
        (MARGIN_X, y),
        "NoticePlain Testing Fixture — Fictional Government Notice (Not a Legal Document)",
        fontsize=7.5,
        fontname="helv",
        color=MUTED,
    )
    page.insert_text(
        (PAGE_W - MARGIN_X - 52, y),
        f"Page {page_num} of {total_pages}",
        fontsize=7.5,
        fontname="helv",
        color=MUTED,
    )


def add_box(
    page: fitz.Page,
    y: float,
    height: float,
    text: str,
    title: str | None = None,
    bg=BOX_BG,
    border=ACCENT,
    fontsize: float = 9.0,
) -> float:
    rect = fitz.Rect(MARGIN_X, y, PAGE_W - MARGIN_X, y + height)
    page.draw_rect(rect, fill=bg, color=border, width=0.9)
    inner_y = y + 12
    if title:
        page.insert_text(
            (MARGIN_X + 12, inner_y + 3),
            title,
            fontsize=9.2,
            fontname="hebo",
            color=INK,
        )
        inner_y += 14
    text_rect = fitz.Rect(MARGIN_X + 12, inner_y, PAGE_W - MARGIN_X - 12, y + height - 6)
    rc = page.insert_textbox(text_rect, text, fontsize=fontsize, fontname="helv", color=INK, lineheight=1.3)
    if rc < 0:
        raise RuntimeError(f"Box text overflowed by {-rc:.1f}pt for title={title!r}: {text[:50]!r}")
    return y + height + 14


def add_para(
    page: fitz.Page,
    y: float,
    text: str,
    height: float,
    fontsize: float = 9.5,
    fontname: str = "helv",
    color=INK,
    lineheight: float = 1.4,
) -> float:
    rect = fitz.Rect(MARGIN_X, y, PAGE_W - MARGIN_X, y + height)
    rc = page.insert_textbox(rect, text, fontsize=fontsize, fontname=fontname, color=color, lineheight=lineheight)
    if rc < 0:
        raise RuntimeError(f"Paragraph text overflowed by {-rc:.1f}pt: {text[:50]!r}")
    return y + height + 8


def add_heading(page: fitz.Page, y: float, text: str) -> float:
    page.insert_text((MARGIN_X, y + 10), text, fontsize=10.5, fontname="hebo", color=ACCENT)
    page.draw_line((MARGIN_X, y + 14), (PAGE_W - MARGIN_X, y + 14), color=RULE, width=0.6)
    return y + 24


def build_pdf() -> Path:
    doc = fitz.open()

    # ---------------- PAGE 1 ----------------
    p1 = doc.new_page(width=PAGE_W, height=PAGE_H)
    y = draw_header(p1, 1)

    # Notice metadata strip
    meta_rect = fitz.Rect(MARGIN_X, y, PAGE_W - MARGIN_X, y + 62)
    p1.draw_rect(meta_rect, fill=BOX_BG, color=RULE, width=0.75)
    p1.insert_text((MARGIN_X + 12, y + 18), "Notice Number: NP-2026-4419", fontsize=9, fontname="hebo", color=INK)
    p1.insert_text((MARGIN_X + 12, y + 34), "Issue Date: December 10, 2026", fontsize=9, fontname="helv", color=INK)
    p1.insert_text((MARGIN_X + 12, y + 50), "Account Class: Small Business Commercial (Tier B)", fontsize=9, fontname="helv", color=INK)
    p1.insert_text((MARGIN_X + 275, y + 18), "Tax Period: Q3 2026 (Jul 1 – Sep 30, 2026)", fontsize=9, fontname="hebo", color=INK)
    p1.insert_text((MARGIN_X + 275, y + 34), "Recipient: Meridian Craft Supply LLC", fontsize=9, fontname="helv", color=INK)
    p1.insert_text((MARGIN_X + 275, y + 50), "Authority: Municipal Code § 14-802(c)", fontsize=9, fontname="helv", color=INK)
    y += 80

    p1.insert_text(
        (MARGIN_X, y + 6),
        "NOTICE OF CONDITIONAL LICENSE HOLD & EXCISE RECONCILIATION REQUIREMENT",
        fontsize=11.5,
        fontname="hebo",
        color=INK,
    )
    y += 22

    y = add_para(
        p1,
        y,
        "Pursuant to Municipal Code § 14-802(c) and Administrative Regulation 2026-09, the Department of Revenue & Commercial Compliance has placed your commercial operating license under conditional review for the Q3 2026 filing period. Automated reconciliation indicates a variance of $1,840.00 between gross receipts reported on Form MBL-Q3 and third-party payment processor settlements transmitted under Information Return 1099-K.",
        height=72,
    )

    y = add_para(
        p1,
        y,
        "This notice is not a final tax assessment. You may resolve the discrepancy without penalty by submitting a reconciliation packet and supporting documentation through the Civic Business Portal, or by requesting a formal review within the statutory timelines specified below. Failure to respond by the stated deadlines will trigger automatic suspension of commercial license renewals and statutory late-compliance surcharges.",
        height=70,
    )

    y = add_heading(p1, y + 4, "SECTION 1. MANDATORY RESPONSE DEADLINES")

    y = add_para(
        p1,
        y,
        "1. Initial Response & Document Upload (January 15, 2027): Submit a completed Form MBL-REC (Reconciliation Worksheet) together with supporting bank or processor statements no later than January 15, 2027. If no submission is received by this date, a conditional compliance penalty of $250.00 will be assessed automatically and interest will begin accruing at 0.75% per month on any unpaid balance.",
        height=64,
    )

    y = add_para(
        p1,
        y,
        "2. Final License Renewal Clearance (February 12, 2027): If your variance remains unresolved or an installment payment plan has not been executed by February 12, 2027, your municipal commercial operating license will be placed on Administrative Hold. Operating under Administrative Hold may result in daily municipal citations of up to $100.00 per day.",
        height=62,
    )

    y = add_para(
        p1,
        y,
        "3. Right to Contest or Appeal (Within 30 Days of Determination): Should you disagree with the Department's subsequent written determination, you must file Form APP-102 (Petition for Administrative Hearing) within 30 calendar days of the determination date. Petitions filed after 30 calendar days are statutorily barred and cannot be reopened except for documented clerical error.",
        height=64,
    )

    y = add_box(
        p1,
        y + 4,
        82,
        "Do not send cash or personal checks with your reconciliation packet. Only electronic submissions uploaded via https://portal.example-city.gov/compliance or certified mail to Suite 220 are accepted for timestamp verification. Phone inquiries do not pause any statutory deadline.",
        title="IMPORTANT PROCEDURAL NOTICE",
        bg=WARN_BG,
        border=WARN_BORDER,
    )

    y = add_para(
        p1,
        y,
        "Summary of Discrepancy: Reported Q3 Gross Receipts = $48,200.00 | Processor-Reported Volume = $50,040.00 | Unexplained Variance = $1,840.00 | Estimated Excise Adjustment (before verification) = $110.40.",
        height=38,
        fontname="hebo",
        fontsize=9.0,
    )

    draw_footer(p1, 1)

    # ---------------- PAGE 2 ----------------
    p2 = doc.new_page(width=PAGE_W, height=PAGE_H)
    y = draw_header(p2, 2)

    y = add_heading(p2, y, "SECTION 2. REQUIRED DOCUMENTS FOR RECONCILIATION")

    y = add_para(
        p2,
        y,
        "To clear the conditional hold under Regulation 2026-09, include every applicable document listed below in PDF format (maximum 10 MB per file). Incomplete packets will be rejected without extending the January 15, 2027 deadline.",
        height=44,
    )

    # Clean table
    col_x = [MARGIN_X, MARGIN_X + 165, MARGIN_X + 345, PAGE_W - MARGIN_X]
    headers = ["Document / Form", "Required Contents & Notes", "Format / Source"]
    row_h = 24
    p2.draw_rect(fitz.Rect(MARGIN_X, y, PAGE_W - MARGIN_X, y + row_h), fill=ACCENT, color=ACCENT)
    for i, h in enumerate(headers):
        p2.insert_text((col_x[i] + 6, y + 15), h, fontsize=8.5, fontname="hebo", color=(1, 1, 1))
    y += row_h

    rows = [
        ("Form MBL-REC\n(Reconciliation Worksheet)", "Itemize refunds, chargebacks, and non-taxable wholesale sales explaining the $1,840.00 gap.", "Signed PDF from portal"),
        ("Form MBL-Q3 Copy\n(Original Filed Return)", "Include the previously submitted Q3 2026 excise return showing the original reported gross receipts.", "PDF with filing receipt"),
        ("Merchant Processor\nStatements (Jul–Sep 2026)", "Monthly settlement summaries showing gross card volume, refunds, and processing fees separately.", "Official CSV or PDF"),
        ("Exempt Sales Certificates\n(Form EX-4, if applicable)", "Required only if any portion of the variance represents tax-exempt resale or nonprofit transactions.", "Signed buyer certificate"),
        ("Business Authorization ID\n(Owner / Officer Proof)", "Government-issued photo ID or Letter of Authorization if submitted by a CPA or representative.", "Legible PDF scan"),
    ]
    for idx, (c1, c2, c3) in enumerate(rows):
        rh = 46
        bg = (1, 1, 1) if idx % 2 == 0 else BOX_BG
        p2.draw_rect(fitz.Rect(MARGIN_X, y, PAGE_W - MARGIN_X, y + rh), fill=bg, color=RULE, width=0.5)
        p2.insert_textbox(fitz.Rect(col_x[0] + 6, y + 6, col_x[1] - 4, y + rh - 4), c1, fontsize=8.2, fontname="hebo", color=INK)
        p2.insert_textbox(fitz.Rect(col_x[1] + 6, y + 6, col_x[2] - 4, y + rh - 4), c2, fontsize=8.0, fontname="helv", color=INK)
        p2.insert_textbox(fitz.Rect(col_x[2] + 6, y + 6, col_x[3] - 4, y + rh - 4), c3, fontsize=8.0, fontname="helv", color=MUTED)
        y += rh

    y += 18
    y = add_heading(p2, y, "SECTION 3. ELIGIBILITY RULES & EXEMPTION THRESHOLDS")

    y = add_para(
        p2,
        y,
        "De Minimis Variance Waiver: Under Municipal Code § 14-802(c)(4), small business licensees with annual gross receipts below $150,000.00 may qualify for a one-time administrative waiver if the unexplained quarterly variance does not exceed $2,000.00 and all prior four quarters were filed on time. Applicants must still submit Form MBL-REC and check Box 4B to claim the waiver.",
        height=68,
    )

    y = add_para(
        p2,
        y,
        "Installment Payment Plan Eligibility: Licensees whose verified excise adjustment exceeds $500.00 may apply for a 6-month installment plan (Form IP-6) provided all current-quarter filings are up to date and an initial down payment of 20% is remitted upon approval.",
        height=54,
    )

    y = add_para(
        p2,
        y,
        "Third-Party Representative Rule: An accountant, bookkeeper, or attorney may communicate with the Department on your behalf only after a signed Power of Attorney (Form POA-22) is on file. Unsigned emails from third parties will not receive account-specific responses.",
        height=54,
    )

    y = add_heading(p2, y + 4, "SECTION 4. HOW TO SUBMIT")
    y = add_para(
        p2,
        y,
        "Online (Recommended): Log in to https://portal.example-city.gov/compliance, select Notice NP-2026-4419, upload all required PDF files, and save the confirmation tracking number.\n"
        "Certified Mail: Department of Revenue & Commercial Compliance, Attn: Reconciliation Unit, 400 Civic Center Plaza, Suite 220, Sample City, ST 00000. Mail must be postmarked on or before January 15, 2027.",
        height=66,
    )

    draw_footer(p2, 2)

    # ---------------- PAGE 3 ----------------
    p3 = doc.new_page(width=PAGE_W, height=PAGE_H)
    y = draw_header(p3, 3)

    y = add_heading(p3, y, "SECTION 5. COMPLIANCE WATCHOUTS & COMMON ERRORS")

    y = add_box(
        p3,
        y + 2,
        88,
        "Do NOT confuse net bank deposits with gross receipts. Third-party processors report gross transaction amounts before deducting merchant fees, refunds, or chargebacks. Reporting net deposits on Form MBL-Q3 without attaching the processor fee summary is the leading cause of delayed reviews.",
        title="WATCHOUT A: GROSS VS. NET RECEIPTS",
        bg=WARN_BG,
        border=WARN_BORDER,
    )

    y = add_box(
        p3,
        y,
        80,
        "The Department will never request immediate payment via gift cards, cryptocurrency, wire transfer, or phone debit authorization. All legitimate payments are processed strictly through the Civic Business Portal using Notice Number NP-2026-4419.",
        title="WATCHOUT B: FRAUD & IMPERSONATION SCAMS",
        bg=WARN_BG,
        border=WARN_BORDER,
    )

    y = add_box(
        p3,
        y,
        78,
        "Uploading partial or corrupted files does not satisfy the January 15, 2027 deadline. Confirm that each PDF opens cleanly, is free of password protection, and displays your confirmation tracking number on screen after submission.",
        title="WATCHOUT C: INCOMPLETE OR LOCKED UPLOADS",
        bg=BOX_BG,
        border=ACCENT,
    )

    y = add_heading(p3, y + 4, "SECTION 6. CONTACT & DETERMINATION TIMELINE")

    y = add_para(
        p3,
        y,
        "The Reconciliation Unit issues written determinations within 20 business days of receiving a complete packet. Keep your portal tracking number for all future correspondence.",
        height=44,
    )

    y = add_para(
        p3,
        y,
        "Taxpayer Assistance Line: (555) 010-4419 (Monday–Friday, 8:30 AM – 4:30 PM local time)\n"
        "Email (General Questions Only): compliance-info@example-city.gov\n"
        "Walk-In Desk: 400 Civic Center Plaza, Suite 220 (appointments recommended)",
        height=56,
    )

    y = add_box(
        p3,
        y + 12,
        74,
        "This document is a fictional sample notice generated for NoticePlain software testing. It does not represent a real government agency, tax obligation, or legal requirement. Always consult a qualified attorney or CPA for real compliance notices.",
        title="FIXTURE DISCLAIMER",
        bg=BOX_BG,
        border=RULE,
        fontsize=8.2,
    )

    draw_footer(p3, 3)

    doc.save(str(OUTPUT_PDF))
    doc.close()
    return OUTPUT_PDF


if __name__ == "__main__":
    path = build_pdf()
    print(f"Generated sample PDF fixture: {path} ({path.stat().st_size} bytes)")
