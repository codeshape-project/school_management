import { useRef, useState } from "react";
import { inputClass, labelClass } from "../library/libraryUi";

/* =========================================================
   SMALL PIECES SHARED BY THE STORE FORMS
========================================================= */

/* Text box with a drop-down of matches. Type -> pick -> the form fills itself.
   Enter picks the first match. */
export function Suggest({
  label, value, onChange, items, getKey, renderItem, onPick,
  placeholder = "", disabled = false, hint,
}) {
  const [open, setOpen] = useState(false);

  return (
    <div className="relative min-w-0">
      {label && <label className={`${labelClass} truncate`}>{label}</label>}
      <input
        value={value}
        disabled={disabled}
        placeholder={placeholder}
        autoComplete="off"
        className={inputClass}
        onChange={(e) => {
          onChange(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            if (open && items.length) {
              onPick(items[0]);
              setOpen(false);
            }
          }
          if (e.key === "Escape") setOpen(false);
        }}
      />

      {open && !disabled && items.length > 0 && (
        <div className="absolute left-0 right-0 top-full z-30 mt-0.5 max-h-56 overflow-auto rounded-md border border-[#0b2a52] bg-white shadow-lg">
          {items.map((it) => (
            <button
              type="button"
              key={getKey(it)}
              // mouse down (not click) so the input does not lose focus first
              onMouseDown={(e) => {
                e.preventDefault();
                onPick(it);
                setOpen(false);
              }}
              className="block w-full border-b border-[#e0ebf2] px-2 py-1.5 text-left text-[11px] font-semibold text-slate-800 hover:bg-[#e6f0f7]"
            >
              {renderItem(it)}
            </button>
          ))}
        </div>
      )}

      {hint && <p className="mt-0.5 text-[9px] font-semibold text-[#173b5c]/70">{hint}</p>}
    </div>
  );
}

const STOCK = {
  out: ["Out of Stock", "bg-rose-100 text-rose-700"],
  low: ["Low Stock", "bg-amber-100 text-amber-700"],
  ok: ["In Stock", "bg-emerald-100 text-emerald-700"],
};

export function StockBadge({ status }) {
  const [text, tone] = STOCK[status] || STOCK.ok;
  return <span className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${tone}`}>{text}</span>;
}

export function StatCard({ label, value, tone = "blue" }) {
  const tones = {
    blue: "border-[#547c98] bg-[#e6f0f7] text-[#0b2a52]",
    green: "border-emerald-400 bg-emerald-50 text-emerald-800",
    amber: "border-amber-400 bg-amber-50 text-amber-800",
    red: "border-rose-400 bg-rose-50 text-rose-800",
  };
  return (
    <div className={`rounded-lg border p-2 shadow-sm ${tones[tone]}`}>
      <p className="text-[10px] font-bold uppercase tracking-wide opacity-80">{label}</p>
      <p className="text-xl font-black">{value}</p>
    </div>
  );
}

export function Chip({ children, tone = "blue" }) {
  const tones = {
    blue: "border-[#79a9c9] bg-[#e6f0f7] text-[#163d5c]",
    green: "border-emerald-300 bg-emerald-50 text-emerald-700",
    red: "border-rose-300 bg-rose-50 text-rose-700",
    gold: "border-amber-300 bg-amber-50 text-amber-700",
  };
  return <span className={`rounded-md border px-2 py-0.5 text-[10px] font-bold ${tones[tone] || tones.blue}`}>{children}</span>;
}

/* two-button switch (Student | Teacher / Staff, Add | Remove ...) */
export function Toggle({ value, onChange, options }) {
  return (
    <div className="flex gap-1.5">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          onClick={() => onChange(o.value)}
          className={`h-7 rounded-md border px-3 text-[11px] font-extrabold transition-all ${
            value === o.value
              ? "border-[#f5d76e] bg-gradient-to-r from-[#f8e8a8] to-[#f3d978] text-[#061a3a]"
              : "border-[#5685a6] bg-[#e4eef6] text-[#153b5a] hover:bg-[#d3e6f3]"
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/* Staff name box: type any name, or pick a staff member from the list
   (used for "Ordered By", "Received By", "Payment Given By", "Issued By") */
export function StaffSuggest({ label, value, onChange, placeholder = "Type a name or pick a staff member", search }) {
  const [items, setItems] = useState([]);
  const timer = useRef(null);

  const change = (text) => {
    onChange(text);
    clearTimeout(timer.current);
    if (!text.trim()) return setItems([]);
    timer.current = setTimeout(async () => {
      try {
        setItems((await search(text.trim())).data || []);
      } catch {
        setItems([]);
      }
    }, 250);
  };

  return (
    <Suggest
      label={label}
      value={value}
      onChange={change}
      items={items}
      getKey={(s) => s.id}
      onPick={(s) => {
        onChange(`${s.name}${s.designation ? ` (${s.designation})` : ""}`);
        setItems([]);
      }}
      placeholder={placeholder}
      renderItem={(s) => (
        <span>
          <b>{s.name}</b> · {s.designation || "-"} {s.department ? `· ${s.department}` : ""}
        </span>
      )}
    />
  );
}
