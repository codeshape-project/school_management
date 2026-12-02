import { SCHOOL_INFO } from "../config/schoolInfo";
import { amountInWords, inr, slashDate } from "./purchaseSlip";

/* =========================================================
   HALF-A4 SLIP  (same design as the Purchase Slip)

   Used by the Enquiry slip, Registration slip and the
   Transport Allotment slip, so all of them look the same:
     - printed on the TOP HALF of an A4 sheet (210 x 148.5 mm),
       the bottom half stays empty
     - no page margin and no outer border
     - school logo + name + address, navy rule, navy banner
     - bordered info table, optional amount box, signature line

   For many slips in one print (batch) every slip gets exactly
   half a sheet, so two slips fit on one A4 page.
========================================================= */

export { amountInWords, inr, slashDate };

export const esc = (value) =>
  String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

export const clean = (v) => String(v ?? "").trim();

const label = (text) => `<td class="l"><div><span>${esc(text)}</span><span>:</span></div></td>`;

/* ---------------------------------------------------------
   INFO TABLE
   list items:
     ["Label", value]                  two items share one row
     ["Label", value, { full: true }]  uses the whole row
     ["Label", value, { big: true }]   bigger bold value
     { section: "Student Details" }    navy bar across the table
   Long values automatically take the whole row.
--------------------------------------------------------- */
export function infoTable(list) {
  const blocks = []; // table rows, or a heading bar between two tables
  let rows = [];
  let pending = null;

  const flush = () => {
    if (!pending) return;
    const [l, v, o = {}] = pending;
    rows.push(`<tr>${label(l)}<td class="v ${o.big ? "big" : ""}" colspan="3">${esc(clean(v) || "-")}</td></tr>`);
    pending = null;
  };

  const closeTable = () => {
    flush();
    if (!rows.length) return;
    blocks.push(`<table class="info">
    <colgroup><col style="width:16%" /><col style="width:34%" /><col style="width:16%" /><col style="width:34%" /></colgroup>
    ${rows.join("")}
  </table>`);
    rows = [];
  };

  list.forEach((item) => {
    if (item.section) {
      // heading = its own bar with a gap above it; the table below starts fresh
      closeTable();
      blocks.push(`<div class="sec-bar">${esc(item.section)}</div>`);
      return;
    }
    const [l, v, o = {}] = item;
    const full = o.full || clean(v).length > 30;
    if (full) {
      flush();
      pending = item;
      flush();
      return;
    }
    if (!pending) {
      pending = item;
      return;
    }
    const [l1, v1, o1 = {}] = pending;
    rows.push(
      `<tr>${label(l1)}<td class="v ${o1.big ? "big" : ""}">${esc(clean(v1) || "-")}</td>` +
        `${label(l)}<td class="v ${o.big ? "big" : ""}">${esc(clean(v) || "-")}</td></tr>`
    );
    pending = null;
  });
  closeTable();

  return `<div class="grow">${blocks.join("")}</div>`;
}

/* amount box on the right (rows: [label, text, "total" | "paid" | "due" | ""]) + free text on the left */
export function bottomBlock({ words = "", rows = [] }) {
  if (!words && !rows.length) return "";
  const sum = rows.length
    ? `<table class="sum">${rows
        .map(([l, v, kind = ""]) => `<tr class="${kind}"><td class="l">${esc(l)}</td><td class="r">${esc(v)}</td></tr>`)
        .join("")}</table>`
    : "";
  return `<div class="bottom"><div class="words">${words}</div>${sum}</div>`;
}

/* signature lines; "left" is an optional text block (e.g. Thank you) shown before them */
export function footBlock(signs = [], left = "") {
  return `<div class="foot">${left ? `<div class="thanks">${left}</div>` : ""}${signs
    .map((s) => `<div class="sign"><div class="line">${esc(s)}</div></div>`)
    .join("")}</div>`;
}

/* ---------------------------------------------------------
   THE PAGE
   slips = [{ banner: "PURCHASE SLIP", body: "<table>...</table>..." }]
--------------------------------------------------------- */
export function slipDocument({ title, slips, batch = false, bordered = false }) {
  const logoUrl = `${window.location.origin}${SCHOOL_INFO.logo}`;
  const contactLine = [SCHOOL_INFO.address, SCHOOL_INFO.phone].filter(Boolean).join("  |  ");

  const one = (s) => `<div class="slip ${batch ? "fixed" : ""} ${bordered ? "bordered" : ""}">
  <div class="head">
    <div class="logo-box"><img src="${logoUrl}" alt="" onerror="this.style.visibility='hidden'" /></div>
    <div class="titles">
      <h1>${esc(SCHOOL_INFO.name)}</h1>
      ${contactLine ? `<p>${esc(contactLine)}</p>` : ""}
    </div>
    <div class="logo-space"></div>
  </div>
  <hr class="rule" />
  <div class="banner">${esc(s.banner)}</div>
  ${s.body}
</div>`;

  return `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<title>${esc(title)}</title>
<style>
  /* A4 sheet, no margin: each slip fills HALF a sheet, the rest stays empty */
  @page { size: A4 portrait; margin: 0; }
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; }
  body {
    font-family: Arial, Helvetica, sans-serif;
    color: #111;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
  .slip { width: 210mm; min-height: 148.4mm; padding: 5mm 9mm 5mm; display: flex; flex-direction: column; }
  .slip > * { flex-shrink: 0; }
  /* thin border around the slip (kept 3 mm inside the paper edge so printers do not cut it) */
  .slip.bordered { width: 204mm; min-height: 142.4mm; margin: 3mm; border: 0.35mm solid #0b2a5b; }
  .slip.bordered.fixed { height: 142.4mm; }
  table.info td { vertical-align: middle; }
  .slip.fixed { height: 148.4mm; min-height: 0; overflow: hidden; page-break-inside: avoid; break-inside: avoid; }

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
    display: table;
    margin: 0 auto 5px;
    padding: 3px 28px;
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
  table.info td { padding: 5px 7px; font-size: 11.5px; word-break: break-word; }
  table.info td.l { font-weight: 700; color: #0b2a5b; }
  table.info td.l div { display: flex; justify-content: space-between; gap: 3px; white-space: nowrap; }
  table.info td.big { font-size: 13.5px; font-weight: 800; color: #0b2a5b; }
  .sec-bar {
    margin: 9px 0 6px;
    padding: 7px 10px;
    background: #dfeaf5;
    border: 1px solid #0b2a5b;
    border-left: 5px solid #0b2a5b;
    color: #0b2a5b;
    font-size: 11.5px;
    font-weight: 800;
    letter-spacing: 1.2px;
    text-transform: uppercase;
  }

  .bottom { display: flex; gap: 10px; margin-top: 8px; align-items: flex-start; }
  .words { flex: 1; font-size: 11.5px; line-height: 1.45; color: #0b2a5b; }
  .words .w {
    font-family: Georgia, "Times New Roman", serif; font-style: italic; font-weight: 700; font-size: 11.5px;
    margin-bottom: 3px;
  }
  .words .p { font-size: 11px; color: #222; }
  .words b { color: #0b2a5b; }

  table.sum { width: 66mm; flex: 0 0 66mm; }
  table.sum td { padding: 3px 7px; font-size: 11.5px; }
  table.sum td.l { font-weight: 700; color: #0b2a5b; }
  table.sum td.r { text-align: right; }
  table.sum tr.total td { background: #0b2a5b; color: #fff; font-weight: 800; font-size: 11.5px; }
  table.sum tr.paid td { font-weight: 800; }
  table.sum tr.due td { font-weight: 800; font-size: 11.5px; color: #0b2a5b; background: #e8eef8; }

  .foot { margin-top: 17mm; display: flex; justify-content: space-between; align-items: flex-end; gap: 14px; }
  .thanks { flex: 1; }
  .thanks .t1 { font-family: Georgia, "Times New Roman", serif; font-style: italic; font-weight: 700; font-size: 14px; color: #0b2a5b; }
  .thanks .t2 { font-family: Georgia, "Times New Roman", serif; font-style: italic; font-size: 10.5px; color: #0b2a5b; margin-top: 1px; }
  .sign { flex: 0 0 48mm; text-align: center; }
  .sign .line { border-top: 1.5px solid #0b2a5b; padding-top: 3px; font-weight: 700; font-size: 11px; color: #0b2a5b; }
  tr { page-break-inside: avoid; }
</style>
</head>
<body>
${slips.map(one).join("\n")}
</body>
</html>`;
}
