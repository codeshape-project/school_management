/* Shared small helpers for the fee forms (receipt, blank receipt, ledger, dues) */

export const CLASS_OPTIONS = [
  "Nursery", "LKG", "UKG", "1", "2", "3", "4", "5", "6", "7", "8", "9", "10", "11", "12",
];
export const SECTION_OPTIONS = ["A", "B", "C", "D"];

export const MODES = ["Cash", "Cheque", "Net Banking", "UPI", "Card", "DD"];
export const NEEDS_REF = ["Cheque", "Net Banking", "UPI"];
export const REF_LABEL = {
  Cheque: "Cheque No.",
  "Net Banking": "Transaction ID",
  UPI: "Transaction ID",
  Card: "Card / Ref. No.",
  DD: "DD No.",
};

const pad = (n) => String(n).padStart(2, "0");

export const todayISO = () => {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

// the school year starts in April: "2026 - 27"
export function currentSession() {
  const d = new Date();
  const y = d.getMonth() >= 3 ? d.getFullYear() : d.getFullYear() - 1;
  return `${y} - ${pad((y + 1) % 100)}`;
}

export function sessionList() {
  const y = Number(currentSession().slice(0, 4));
  return [y - 2, y - 1, y, y + 1].map((n) => `${n} - ${pad((n + 1) % 100)}`);
}

// "Class 5" -> "5"; the receipt class list has no "Class " prefix
export const classValue = (c) =>
  /^select/i.test(String(c || "")) ? "" : String(c || "").replace(/^class\s*/i, "");

export const num = (v) => {
  const n = Number(String(v ?? "").replace(/,/g, "").trim());
  return Number.isFinite(n) ? n : 0;
};

export const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;

export const money = (n) =>
  Number(n || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

// 2026-11-30 -> 30-11-2026
export const isoToDMY = (iso) => (iso ? String(iso).slice(0, 10).split("-").reverse().join("-") : "");
