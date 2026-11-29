export const CATEGORIES = [
  "Stationery", "Books & Registers", "Furniture", "Cleaning Items", "Sports Items",
  "Lab Equipment", "Electrical", "Printing & Paper", "Uniform", "Kitchen / Canteen", "Other",
];

export const UNITS = ["Pcs", "Box", "Packet", "Bundle", "Ream", "Dozen", "Kg", "Litre", "Meter", "Set", "Pair", "Bottle"];

export const PAYMENT_MODES = ["Cash", "Cheque", "UPI", "Bank Transfer", "Card"];

export const ISSUE_TYPES = [
  { value: "staff", label: "Teacher / Staff" },
  { value: "department", label: "Department" },
  { value: "class", label: "Class" },
  { value: "other", label: "Other" },
];

export const REMOVE_REASONS = [
  { value: "damaged", label: "Damaged / Broken" },
  { value: "lost", label: "Lost" },
  { value: "adjustment", label: "Stock correction" },
];

export const toOpts = (list = []) => list.map((v) => ({ value: v, label: v }));

export const fmtDMY = (iso) => (iso ? String(iso).slice(0, 10).split("-").reverse().join("-") : "-");

export const inr = (value) =>
  Number(value || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

// 12.50 -> "12.5", 3.00 -> "3"
export const plain = (value) => String(Number(value || 0));

export const r2 = (v) => Math.round((Number(v) + Number.EPSILON) * 100) / 100;

const MONEY_KEYS = new Set([
  "subtotal", "discount", "tax", "other_charges", "total", "paid", "due", "rate", "amount",
  "last_rate", "stock_value", "bill_total", "bill_due",
]);

/* how a report cell is shown: money with 2 decimals, quantities without trailing zeros */
export function showCell(column, value) {
  if (value === "" || value === null || value === undefined) return "";
  if (!column.num) return value;
  if (MONEY_KEYS.has(column.key)) return inr(value);
  return plain(value);
}

export const escapeHtml = (v) =>
  String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
