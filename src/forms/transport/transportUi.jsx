export * from "../library/libraryUi";

export const MONTHS = [
  "April", "May", "June", "July", "August", "September",
  "October", "November", "December", "January", "February", "March",
];

export const PAY_MODES = ["Cash", "Cheque", "Online", "UPI", "Card", "DD"];

const sessionLabel = (startYear) => `${startYear} - ${String((startYear + 1) % 100).padStart(2, "0")}`;

// the school year starts in April
export function currentSession() {
  const d = new Date();
  return sessionLabel(d.getMonth() >= 3 ? d.getFullYear() : d.getFullYear() - 1);
}

export function sessionOptions() {
  const y = Number(currentSession().slice(0, 4));
  return [y - 2, y - 1, y, y + 1].map((n) => ({ value: sessionLabel(n), label: sessionLabel(n) }));
}

export const monthOptions = (withAll = false) => [
  ...(withAll ? [{ value: "All", label: "All Months" }] : []),
  ...MONTHS.map((m) => ({ value: m, label: m })),
];

// current month name in school-year order
export const currentMonthName = () => MONTHS[(new Date().getMonth() + 9) % 12];

export const money = (n) =>
  Number(n || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export const optionsOf = (list, label, value = (x) => x.id) =>
  list.map((x) => ({ value: String(value(x)), label: label(x) }));

/* group rows by Vehicle / Route / Class */
export function groupRows(rows, groupwise) {
  const key = groupwise === "Route Wise" ? "route_name" : groupwise === "Class Wise" ? "class_name" : "vehicle_no";
  const map = new Map();
  rows.forEach((r) => {
    const g = r[key] || "Not Assigned";
    if (!map.has(g)) map.set(g, []);
    map.get(g).push(r);
  });
  return [...map.entries()].sort(([a], [b]) => String(a).localeCompare(String(b), undefined, { numeric: true }));
}

export function downloadCsv(filename, heads, rows) {
  const cell = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const text = [heads, ...rows].map((r) => r.map(cell).join(",")).join("\r\n");
  const blob = new Blob(["\ufeff" + text], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
