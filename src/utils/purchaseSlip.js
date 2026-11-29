import { SCHOOL_INFO } from "../config/schoolInfo";

/* =========================================================
   PURCHASE SLIP

   Same look as the Enquiry slip (Georgia school name, navy
   rule, navy banner, bordered table, signature line) but:
     - printed on the TOP HALF of an A4 sheet (210 x 148.5 mm)
       the bottom half stays empty
     - no page margin and no outer border
     - bigger school logo, matching the size of the title
     - items, total, paid amount and balance due are shown
   More than about 8 items simply continue down the sheet.
========================================================= */

const escapeHtml = (value) =>
  String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

const clean = (v) => String(v ?? "").trim();

// "2026-07-05" -> "05/07/2026"
export function slashDate(value) {
  const raw = clean(value);
  const m = raw.match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : raw;
}

export const inr = (value) =>
  Number(value || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const qtyText = (value) => String(Number(value || 0));

/* ---------- 12500.5 -> "Rupees Twelve Thousand Five Hundred and Fifty Paise Only" ---------- */

const ONES = [
  "", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven",
  "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen",
];
const TENS = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];

function below100(n) {
  return n < 20 ? ONES[n] : `${TENS[Math.floor(n / 10)]}${n % 10 ? ` ${ONES[n % 10]}` : ""}`;
}

function below1000(n) {
  const h = Math.floor(n / 100);
  const rest = n % 100;
  return `${h ? `${ONES[h]} Hundred` : ""}${h && rest ? " " : ""}${rest ? below100(rest) : ""}`;
}

function indianWords(n) {
  if (n === 0) return "Zero";
  const parts = [];
  const crore = Math.floor(n / 10000000);
  const lakh = Math.floor((n % 10000000) / 100000);
  const thousand = Math.floor((n % 100000) / 1000);
  const rest = n % 1000;
  if (crore) parts.push(`${indianWords(crore)} Crore`);
  if (lakh) parts.push(`${below100(lakh)} Lakh`);
  if (thousand) parts.push(`${below100(thousand)} Thousand`);
  if (rest) parts.push(below1000(rest));
  return parts.join(" ");
}

export function amountInWords(amount) {
  const value = Math.round((Number(amount) || 0) * 100) / 100;
  const rupees = Math.floor(value);
  const paise = Math.round((value - rupees) * 100);
  return `Rupees ${indianWords(rupees)}${paise ? ` and ${below100(paise)} Paise` : ""} Only`;
}

/* =========================================================
   SLIP HTML
   purchase = the object returned by the server (getPurchase)
========================================================= */

export function buildPurchaseSlipHtml(purchase) {
  const e = escapeHtml;
  const logoUrl = `${window.location.origin}${SCHOOL_INFO.logo}`;
  const contactLine = [SCHOOL_INFO.address, SCHOOL_INFO.phone].filter(Boolean).join("  |  ");

  const cell = (label, value) =>
    `<td class="l"><div><span>${label}</span><span>:</span></div></td><td class="v">${e(clean(value) || "-")}</td>`;

  const rows = purchase.items
    .map(
      (it, i) => `
      <tr>
        <td class="c">${i + 1}</td>
        <td class="t">${e(it.name)}</td>
        <td class="r">${qtyText(it.quantity)}</td>
        <td class="c">${e(it.unit || "-")}</td>
        <td class="r">${inr(it.rate)}</td>
        <td class="r">${inr(it.amount)}</td>
      </tr>`
    )
    .join("");

  // extra lines only when they have a value
  const extra = [
    ["Discount", purchase.discount, "-"],
    ["GST / Tax", purchase.tax, "+"],
    ["Other Charges", purchase.otherCharges, "+"],
  ]
    .filter(([, v]) => Number(v) > 0)
    .map(([label, v, sign]) => `<tr><td class="l">${label}</td><td class="r">${sign} ${inr(v)}</td></tr>`)
    .join("");

  const paidLine = purchase.payments?.length
    ? purchase.payments
        .map((p) => `${inr(p.amount)} (${e(p.mode || "Cash")}${p.ref_no ? ` - ${e(p.ref_no)}` : ""}, ${slashDate(p.payment_date)})`)
        .join("; ")
    : "No payment made yet";

  const statusClass = purchase.payStatus === "Paid" ? "ok" : purchase.payStatus === "Unpaid" ? "bad" : "mid";

  return `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<title>Purchase Slip ${e(purchase.purchaseNo)}</title>
<style>
  /* A4 sheet, no margin: the slip fills the TOP HALF, the bottom half stays empty */
  @page { size: A4 portrait; margin: 0; }
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; }
  body {
    font-family: Arial, Helvetica, sans-serif;
    color: #111;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
  .slip { width: 210mm; min-height: 148.5mm; padding: 5mm 9mm 4mm; }

  .head { display: flex; align-items: center; gap: 12px; }
  .logo-box, .logo-space { width: 84px; flex: 0 0 84px; }
  .logo-box img { width: 84px; height: 84px; object-fit: contain; display: block; }
  .titles { flex: 1; text-align: center; }
  .titles h1 {
    margin: 0;
    font-family: Georgia, "Times New Roman", serif;
    font-size: 31px;
    line-height: 1.15;
    font-weight: 700;
    color: #0b2a5b;
  }
  .titles p { margin: 4px 0 0; font-size: 11.5px; line-height: 1.3; font-weight: 600; color: #0b2a5b; }

  .rule { border: 0; border-top: 2px solid #0b2a5b; margin: 4px 0 5px; }

  .banner {
    width: 42%;
    margin: 0 auto 5px;
    padding: 3px 0;
    text-align: center;
    background: #0b2a5b;
    color: #fff;
    font-size: 13.5px;
    font-weight: 800;
    letter-spacing: 0.5px;
    border-radius: 6px;
  }

  table { width: 100%; border-collapse: collapse; }
  td, th { border: 1px solid #0b2a5b; }
  table.info { table-layout: fixed; }
  table.info td { padding: 2px 6px; font-size: 10.5px; word-break: break-word; }
  table.info td.l { font-weight: 700; color: #0b2a5b; }
  table.info td.l div { display: flex; justify-content: space-between; gap: 3px; white-space: nowrap; }
  table.info td.big { font-size: 12.5px; font-weight: 800; color: #0b2a5b; }

  table.items { margin-top: 5px; }
  table.items th {
    background: #0b2a5b; color: #fff; font-size: 10.5px; font-weight: 700; padding: 3px 5px;
    border-color: #0b2a5b;
  }
  table.items td { padding: 1.8px 6px; font-size: 10.5px; }
  table.items td.c { text-align: center; }
  table.items td.r { text-align: right; }
  table.items td.t { text-align: left; }

  .bottom { display: flex; gap: 10px; margin-top: 5px; align-items: flex-start; }
  .words { flex: 1; font-size: 10.5px; line-height: 1.45; color: #0b2a5b; }
  .words .w {
    font-family: Georgia, "Times New Roman", serif; font-style: italic; font-weight: 700; font-size: 11.5px;
    margin-bottom: 3px;
  }
  .words .p { font-size: 10px; color: #222; }
  .words b { color: #0b2a5b; }
  .badge { display: inline-block; margin-top: 4px; padding: 2px 9px; border-radius: 4px; font-weight: 800; font-size: 10.5px; color: #fff; }
  .badge.ok { background: #15803d; } .badge.mid { background: #b45309; } .badge.bad { background: #b91c1c; }

  table.sum { width: 66mm; flex: 0 0 66mm; }
  table.sum td { padding: 1.8px 6px; font-size: 10.5px; }
  table.sum td.l { font-weight: 700; color: #0b2a5b; }
  table.sum td.r { text-align: right; }
  table.sum tr.total td { background: #0b2a5b; color: #fff; font-weight: 800; font-size: 11.5px; }
  table.sum tr.paid td { font-weight: 800; }
  table.sum tr.due td { font-weight: 800; font-size: 11.5px; color: #0b2a5b; background: #e8eef8; }

  .foot { margin-top: 15px; display: flex; justify-content: space-between; gap: 14px; }
  .sign { flex: 1; text-align: center; }
  .sign .line { border-top: 1.5px solid #0b2a5b; padding-top: 3px; font-weight: 700; font-size: 10px; color: #0b2a5b; }
  tr { page-break-inside: avoid; }
</style>
</head>
<body>
<div class="slip">

  <div class="head">
    <div class="logo-box"><img src="${logoUrl}" alt="" onerror="this.style.visibility='hidden'" /></div>
    <div class="titles">
      <h1>${e(SCHOOL_INFO.name)}</h1>
      ${contactLine ? `<p>${e(contactLine)}</p>` : ""}
    </div>
    <div class="logo-space"></div>
  </div>

  <hr class="rule" />

  <div class="banner">PURCHASE SLIP</div>

  <table class="info">
    <colgroup>
      <col style="width:16%" /><col style="width:34%" />
      <col style="width:16%" /><col style="width:34%" />
    </colgroup>
    <tr>
      <td class="l"><div><span>Purchase No.</span><span>:</span></div></td>
      <td class="v big">${e(purchase.purchaseNo)}</td>
      ${cell("Date", slashDate(purchase.date))}
    </tr>
    <tr>
      ${cell("Bought From", purchase.supplier.name)}
      ${cell("Bill No.", purchase.billNo)}
    </tr>
    <tr>
      ${cell("Supplier Phone", purchase.supplier.phone)}
      ${cell("Address", purchase.supplier.address)}
    </tr>
    <tr>
      ${cell("Ordered By", purchase.orderedBy)}
      ${cell("Received By", purchase.receivedBy)}
    </tr>
    <tr>
      ${cell("Payment Mode", purchase.paymentMode || (purchase.paid > 0 ? "Cash" : "Credit"))}
      ${cell("Payment By", purchase.paidBy)}
    </tr>
  </table>

  <table class="items">
    <colgroup>
      <col style="width:7%" /><col style="width:41%" /><col style="width:10%" />
      <col style="width:10%" /><col style="width:15%" /><col style="width:17%" />
    </colgroup>
    <thead>
      <tr><th>S.No</th><th>Item</th><th>Qty</th><th>Unit</th><th>Rate (₹)</th><th>Amount (₹)</th></tr>
    </thead>
    <tbody>${rows}</tbody>
  </table>

  <div class="bottom">
    <div class="words">
      <div class="w">${e(amountInWords(purchase.total))}</div>
      <div class="p"><b>Payment:</b> ${paidLine}</div>
      ${purchase.remarks ? `<div class="p"><b>Remark:</b> ${e(purchase.remarks)}</div>` : ""}
      <span class="badge ${statusClass}">${e(purchase.payStatus.toUpperCase())}</span>
    </div>

    <table class="sum">
      <tr><td class="l">Sub Total</td><td class="r">${inr(purchase.subtotal)}</td></tr>
      ${extra}
      <tr class="total"><td>Total Amount</td><td class="r">₹ ${inr(purchase.total)}</td></tr>
      <tr class="paid"><td class="l">Paid Amount</td><td class="r">₹ ${inr(purchase.paid)}</td></tr>
      <tr class="due"><td class="l">Balance Due</td><td class="r">₹ ${inr(purchase.due)}</td></tr>
    </table>
  </div>

  <div class="foot">
    <div class="sign"><div class="line">Ordered By</div></div>
    <div class="sign"><div class="line">Received By</div></div>
    <div class="sign"><div class="line">Authorized Signatory</div></div>
  </div>

</div>
</body>
</html>`;
}
