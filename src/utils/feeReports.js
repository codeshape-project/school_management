import { SCHOOL_INFO } from "../config/schoolInfo";

/* Printable HTML for the Student Ledger and the Fee Dues list */

const esc = (v) =>
  String(v ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const money = (n) =>
  Number(n || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const dmy = (v) => {
  const s = String(v || "").slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s.split("-").reverse().join("-") : s || "-";
};

const STYLE = `
  @page{size:A4;margin:0}
  *{box-sizing:border-box} body{font-family:Arial,Helvetica,sans-serif;font-size:12px;color:#111;margin:0;padding:14mm}
  .head{text-align:center;border-bottom:2px solid #0b2a52;padding-bottom:6px;margin-bottom:8px}
  .head h1{margin:0;font-size:18px;color:#0b2a52} .head p{margin:2px 0;font-size:11px}
  .title{text-align:center;font-weight:bold;font-size:13px;margin:6px 0;text-transform:uppercase;letter-spacing:.5px}
  table{width:100%;border-collapse:collapse;margin-top:6px} th,td{border:1px solid #444;padding:3px 6px;text-align:left;font-size:11px}
  th{background:#e6eef5} td.r,th.r{text-align:right} tr.sum td{font-weight:bold;background:#f3f3f3}
  .kv{width:100%} .kv td{border:0;padding:2px 4px} .kv td.k{width:16%;font-weight:bold}
  h3{margin:12px 0 2px;font-size:12px} .note{font-size:10px;color:#444;margin-top:6px}
`;
const wrap = (body) => `<!doctype html><html><head><meta charset="utf-8"><style>${STYLE}</style></head><body>${body}</body></html>`;
const header = (title) =>
  `<div class="head"><h1>${esc(SCHOOL_INFO.name)}</h1><p>${esc(SCHOOL_INFO.address)}</p></div><div class="title">${esc(title)}</div>`;

/* one student's ledger */
export function ledgerHtml(account) {
  const s = account.student;
  const t = account.totals;
  const lines = account.lines
    .map(
      (l) => `<tr><td>${esc(l.label)}</td><td class="r">${money(l.amount)}</td><td class="r">${money(l.paid)}</td>
        <td class="r">${money(l.discount)}</td><td class="r">${money(l.due)}</td><td>${esc(l.status)}</td></tr>`
    )
    .join("");
  const receipts = [...account.receipts, ...account.legacyReceipts]
    .map(
      (r) => `<tr><td>${dmy(r.date)}</td><td>${esc(r.recNo)}${r.legacy ? " (old)" : ""}</td><td>${esc(r.payFor || "-")}</td>
        <td>${esc(r.mode || "-")}</td><td class="r">${money(r.discount)}</td><td class="r">${money(r.paid)}</td></tr>`
    )
    .join("");

  return wrap(`${header("Student Fee Ledger")}
    <table class="kv">
      <tr><td class="k">Name</td><td>${esc(s.name)}</td><td class="k">Session</td><td>${esc(account.session)}</td></tr>
      <tr><td class="k">Father</td><td>${esc(s.fatherName || "-")}</td><td class="k">As on</td><td>${dmy(account.asOn)}</td></tr>
      <tr><td class="k">Adm. No.</td><td>${esc(s.admissionNo || "-")}</td><td class="k">Computer ID</td><td>${esc(s.computerId || "-")}</td></tr>
      <tr><td class="k">Class</td><td>${esc(account.className || "-")} ${esc(s.section || "")}</td><td class="k"></td><td></td></tr>
    </table>
    <h3>Fee Details</h3>
    <table><thead><tr><th>Fee</th><th class="r">Fee Amount</th><th class="r">Paid</th><th class="r">Discount</th><th class="r">Due</th><th>Status</th></tr></thead>
      <tbody>${lines}<tr class="sum"><td>Total</td><td class="r">${money(t.expected)}</td><td class="r">${money(t.cleared)}</td>
        <td class="r">${money(t.discount)}</td><td class="r">${money(t.due)}</td><td></td></tr></tbody></table>
    <h3>Receipts</h3>
    <table><thead><tr><th>Date</th><th>Receipt No.</th><th>Paid For</th><th>Mode</th><th class="r">Discount</th><th class="r">Paid</th></tr></thead>
      <tbody>${receipts || `<tr><td colspan="6">No receipts.</td></tr>`}</tbody></table>
    <p class="note"><b>Due till ${dmy(account.asOn)}:</b> ${money(t.balanceNow)} &nbsp;|&nbsp; <b>Balance for the session:</b> ${money(t.balance)}${
      t.legacyPaid ? ` &nbsp;|&nbsp; Earlier receipts (old format, deducted): ${money(t.legacyPaid)}` : ""
    }</p>`);
}

/* list of students with dues */
export function duesHtml({ rows, subtitle }) {
  const body = rows
    .map(
      (r, i) => `<tr><td>${i + 1}</td><td>${esc(r.name)}</td><td>${esc(r.admissionNo || "-")}</td>
        <td>${esc(r.className || "-")} ${esc(r.section || "")}</td><td>${esc(r.fatherName || "-")}</td><td>${esc(r.phone || "-")}</td>
        <td>${esc((r.monthsDue || []).join(", ") || "-")}</td><td class="r">${money(r.balanceNow)}</td><td class="r">${money(r.due)}</td></tr>`
    )
    .join("");
  const total = rows.reduce((s, r) => s + Number(r.balanceNow || 0), 0);
  const full = rows.reduce((s, r) => s + Number(r.due || 0), 0);
  return wrap(`${header("Fee Dues Report")}<p style="text-align:center;margin:0 0 6px">${esc(subtitle)}</p>
    <table><thead><tr><th>#</th><th>Student</th><th>Adm. No.</th><th>Class</th><th>Father</th><th>Phone</th><th>Months Due</th>
      <th class="r">Due Till Date</th><th class="r">Session Balance</th></tr></thead>
      <tbody>${body}<tr class="sum"><td colspan="7">Total (${rows.length} students)</td><td class="r">${money(total)}</td><td class="r">${money(full)}</td></tr></tbody></table>`);
}
