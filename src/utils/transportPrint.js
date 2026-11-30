import { SCHOOL_INFO } from "../config/schoolInfo";

/* HTML documents for the PrintPreview window (receipt, allotment slip, report) */

const esc = (v) =>
  String(v ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const amt = (n) => Number(n || 0).toFixed(2);
const dmy = (v) => {
  const s = String(v || "").slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s.split("-").reverse().join("-") : s || "-";
};

const STYLE = `
  *{box-sizing:border-box} body{font-family:Arial,Helvetica,sans-serif;font-size:12px;color:#111;margin:0;padding:18px}
  .head{text-align:center;border-bottom:2px solid #0b2a52;padding-bottom:6px;margin-bottom:8px}
  .head h1{margin:0;font-size:18px;color:#0b2a52} .head p{margin:2px 0;font-size:11px}
  .title{text-align:center;font-weight:bold;font-size:13px;margin:6px 0;text-transform:uppercase;letter-spacing:.5px}
  table{width:100%;border-collapse:collapse;margin-top:6px} th,td{border:1px solid #444;padding:3px 6px;text-align:left;font-size:11px}
  th{background:#e6eef5} td.r,th.r{text-align:right} tr.sum td{font-weight:bold;background:#f3f3f3}
  .kv{width:100%} .kv td{border:0;padding:2px 4px} .kv td.k{width:22%;font-weight:bold}
  .grp{background:#dbe9f4;font-weight:bold;padding:4px 6px;margin-top:10px;border:1px solid #444}
  .sign{display:flex;justify-content:space-between;margin-top:34px;font-size:11px}
  .slip{page-break-inside:avoid;border:1px solid #0b2a52;padding:10px;margin-bottom:14px}
  @media print{ body{padding:8px} }
`;

function header(title) {
  return `<div class="head"><h1>${esc(SCHOOL_INFO.name)}</h1><p>${esc(SCHOOL_INFO.address)}</p>${
    SCHOOL_INFO.phone ? `<p>${esc(SCHOOL_INFO.phone)}</p>` : ""
  }</div><div class="title">${esc(title)}</div>`;
}

const wrap = (body) => `<!doctype html><html><head><meta charset="utf-8"><style>${STYLE}</style></head><body>${body}</body></html>`;

/* ---------- fee receipt ---------- */
export function receiptHtml(r) {
  return wrap(`${header("Conveyance Fee Receipt")}
    ${r.status === "cancelled" ? `<p style="text-align:center;color:#b00;font-weight:bold">*** CANCELLED ***</p>` : ""}
    <table class="kv">
      <tr><td class="k">Receipt No.</td><td>${esc(r.receipt_no)}</td><td class="k">Date</td><td>${dmy(r.paid_on)}</td></tr>
      <tr><td class="k">Student</td><td>${esc(r.student_name)}</td><td class="k">Session</td><td>${esc(r.session)}</td></tr>
      <tr><td class="k">Adm. No.</td><td>${esc(r.admission_no || "-")}</td><td class="k">Class</td><td>${esc(r.class_name || "-")} ${esc(r.section || "")}</td></tr>
      <tr><td class="k">Father</td><td>${esc(r.father_name || "-")}</td><td class="k">Vehicle</td><td>${esc(r.vehicle_no)}</td></tr>
      <tr><td class="k">Route / Stop</td><td colspan="3">${esc(r.route_name)} / ${esc(r.stop_name)}</td></tr>
    </table>
    <table><tr><th>Conveyance fee for</th><th class="r">Amount</th></tr>
      <tr><td>${esc(r.months)}</td><td class="r">${amt(r.total)}</td></tr>
      <tr class="sum"><td>Total (${esc(r.payment_mode)}${r.reference_no ? ` - ${esc(r.reference_no)}` : ""})</td><td class="r">${amt(r.total)}</td></tr>
    </table>
    ${r.remarks ? `<p>Remarks: ${esc(r.remarks)}</p>` : ""}
    <div class="sign"><span>Parent / Guardian</span><span>Cashier</span></div>`);
}

/* ---------- allotment slip(s) ---------- */
function slipBody(a, months) {
  const list = (months || []).map((m) => m.month).join(", ");
  return `<div class="slip">${header("Transport Allotment Slip")}
    <table class="kv">
      <tr><td class="k">Allotment No.</td><td>${esc(a.allotment_no || "-")}</td><td class="k">Session</td><td>${esc(a.session)}</td></tr>
      <tr><td class="k">Student</td><td>${esc(a.student_name)}</td><td class="k">Adm. No.</td><td>${esc(a.admission_no || "-")}</td></tr>
      <tr><td class="k">Class</td><td>${esc(a.class_name || "-")} ${esc(a.section || "")}</td><td class="k">Father</td><td>${esc(a.father_name || "-")}</td></tr>
      <tr><td class="k">Route</td><td>${esc(a.route_name)}</td><td class="k">Pickup stop</td><td>${esc(a.stop_name)}</td></tr>
      <tr><td class="k">Vehicle</td><td>${esc(a.vehicle_no)}</td><td class="k">Return vehicle</td><td>${esc(a.return_vehicle_no || a.vehicle_no)}</td></tr>
      <tr><td class="k">Seat No.</td><td>${esc(a.seat_no || "-")}</td><td class="k">Contact</td><td>${esc(a.phone || "-")}</td></tr>
      <tr><td class="k">Address</td><td colspan="3">${esc(a.address || "-")}</td></tr>
      ${list ? `<tr><td class="k">Months</td><td colspan="3">${esc(list)}</td></tr>` : ""}
    </table>
    <div class="sign"><span>Parent / Guardian</span><span>Transport In-charge</span></div></div>`;
}

export const slipHtml = (a, months) => wrap(slipBody(a, months));
export const slipsHtml = (rows) => wrap(rows.map((r) => slipBody(r, null)).join(""));

/* ---------- table report ----------
   groups: [{ name, heads, rows, summary? }]   (rows are arrays of cell text)   */
export function reportHtml({ title, subtitle, groups, footer }) {
  const table = (g) => `
    ${g.name ? `<div class="grp">${esc(g.name)}</div>` : ""}
    <table><thead><tr>${g.heads.map((h, i) => `<th${g.right?.includes(i) ? ' class="r"' : ""}>${esc(h)}</th>`).join("")}</tr></thead>
    <tbody>${g.rows
      .map((row) => `<tr>${row.map((c, i) => `<td${g.right?.includes(i) ? ' class="r"' : ""}>${esc(c)}</td>`).join("")}</tr>`)
      .join("")}
    ${g.summary ? `<tr class="sum">${g.summary.map((c, i) => `<td${g.right?.includes(i) ? ' class="r"' : ""}>${esc(c)}</td>`).join("")}</tr>` : ""}
    </tbody></table>`;
  return wrap(`${header(title)}${subtitle ? `<p style="text-align:center;margin:0 0 6px">${esc(subtitle)}</p>` : ""}
    ${groups.map(table).join("")}${footer ? `<p style="margin-top:10px;font-weight:bold">${esc(footer)}</p>` : ""}`);
}
