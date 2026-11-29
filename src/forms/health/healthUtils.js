export const CATEGORIES = [
  "Tablet", "Capsule", "Syrup", "Injection", "Ointment / Cream",
  "Eye / Ear Drops", "Powder / ORS", "Antiseptic / First Aid", "Other",
];

export const UNITS = ["Strip", "Tablet", "Capsule", "Bottle", "Vial", "Tube", "Packet", "Sachet", "Pcs"];

export const OUTCOMES = [
  "Given medicine & returned to class",
  "Rested in sick room",
  "Sent home",
  "Referred to doctor / hospital",
  "Check-up only",
];

export const REMOVE_REASONS = [
  { value: "expired", label: "Expired" },
  { value: "damaged", label: "Damaged / Broken" },
  { value: "adjustment", label: "Stock correction" },
];

export const toOpts = (list = []) => list.map((v) => ({ value: v, label: v }));

export const medLabel = (m) => `${m.name}${m.strength ? ` ${m.strength}` : ""}`;

export const nowHHMM = () => {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
};

export const fmtDMY = (iso) => (iso ? String(iso).slice(0, 10).split("-").reverse().join("-") : "-");

export const escapeHtml = (v) =>
  String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
