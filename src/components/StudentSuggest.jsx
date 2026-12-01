import { useEffect, useRef, useState } from "react";
import { feeAccountApi } from "../api/feeAccountApi";

/*
  Text box that suggests students while you type (name, computer id, admission no,
  father, phone). Pick one and onPick(student) fills the rest of the form.

  The parent keeps the text (value / onChange), so this box can be the Name field,
  the Computer ID field, etc. Searching starts only when the person types, never
  when the form fills the box by itself.
*/
export default function StudentSuggest({
  value,
  onChange,
  onPick,
  name,
  placeholder = "",
  className = "",
  disabled = false,
  filters = {},
  status = "active",
}) {
  const [items, setItems] = useState([]);
  const [open, setOpen] = useState(false);
  const [state, setState] = useState("idle"); // idle | loading | done | empty | error
  const [active, setActive] = useState(0);
  const timer = useRef(null);
  const requestId = useRef(0);
  const filtersRef = useRef(filters);
  filtersRef.current = filters;

  useEffect(() => () => clearTimeout(timer.current), []);

  function type(text) {
    onChange(text);
    setOpen(true);
    setActive(0);
    clearTimeout(timer.current);

    const term = text.trim();
    const id = ++requestId.current; // answers of older keystrokes are ignored

    if (!term) {
      setItems([]);
      setState("idle");
      return;
    }

    setState("loading");
    timer.current = setTimeout(async () => {
      try {
        const rows = await feeAccountApi.students({ q: term, status, limit: 8, ...filtersRef.current });
        if (id !== requestId.current) return;
        setItems(rows);
        setState(rows.length ? "done" : "empty");
      } catch (err) {
        console.error("Student search error:", err);
        if (id !== requestId.current) return;
        setItems([]);
        setState("error");
      }
    }, 250);
  }

  function choose(student) {
    requestId.current += 1;
    clearTimeout(timer.current);
    setItems([]);
    setState("idle");
    setOpen(false);
    onPick(student);
  }

  const message =
    state === "loading" ? "Searching..." : state === "empty" ? "No student found." : state === "error" ? "Unable to search." : "";

  return (
    <div className="relative min-w-0">
      <input
        name={name}
        value={value ?? ""}
        disabled={disabled}
        placeholder={placeholder}
        autoComplete="off"
        className={className}
        onChange={(e) => type(e.target.value)}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        onKeyDown={(e) => {
          // Enter must never save / submit the form from a search box
          if (e.key === "Enter") {
            e.preventDefault();
            if (open && items[active]) choose(items[active]);
          } else if (e.key === "ArrowDown" && items.length) {
            e.preventDefault();
            setOpen(true);
            setActive((i) => (i + 1) % items.length);
          } else if (e.key === "ArrowUp" && items.length) {
            e.preventDefault();
            setActive((i) => (i - 1 + items.length) % items.length);
          } else if (e.key === "Escape") {
            setOpen(false);
          }
        }}
      />

      {open && (items.length > 0 || message) && (
        <div className="absolute left-0 top-full z-40 mt-0.5 max-h-64 w-[min(340px,92vw)] overflow-auto rounded-md border border-[#0b2a52] bg-white shadow-lg">
          {items.length === 0 ? (
            <p className="px-2 py-1.5 text-[10px] font-semibold text-[#173b5c]/70">{message}</p>
          ) : (
            items.map((s, index) => (
              <button
                type="button"
                key={s.id}
                // mouse down (not click), so the box does not lose focus before the pick
                onMouseDown={(e) => {
                  e.preventDefault();
                  choose(s);
                }}
                onMouseEnter={() => setActive(index)}
                className={`block w-full border-b border-[#e0ebf2] px-2 py-1.5 text-left ${
                  index === active ? "bg-[#e6f0f7]" : "bg-white"
                }`}
              >
                <div className="flex items-center gap-1.5">
                  <span className="truncate text-[11px] font-bold text-slate-800">{s.name || "-"}</span>
                  <span className="ml-auto shrink-0 rounded bg-[#174f7b] px-1.5 py-0.5 text-[9px] font-bold text-[#ffd75a]">
                    {s.computerId || s.admissionNo || "-"}
                  </span>
                </div>
                <div className="mt-0.5 truncate text-[9px] text-[#173b5c]/70">
                  {`Adm: ${s.admissionNo || "-"} | Class: ${s.className || "-"}${s.section ? " - " + s.section : ""} | Father: ${
                    s.fatherName || "-"
                  }`}
                </div>
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
}
