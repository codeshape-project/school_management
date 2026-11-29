import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { HeartPulse, Save, Plus, X, Users, Stethoscope, Pill, ClipboardList, Trash2 } from "lucide-react";
import { healthApi } from "../../api/healthApi";
import { notify } from "../../components/Toast";
import {
  FormShell, Section, Field, SelectField, TextAreaField, ActionButton, DataTable,
  useFlash, todayISO, inputClass, labelClass,
} from "../library/libraryUi";
import { Suggest, Chip, Toggle } from "./healthParts";
import { OUTCOMES, toOpts, medLabel, nowHHMM, fmtDMY } from "./healthUtils";

const PERSON_TYPES = [
  { value: "student", label: "Student" },
  { value: "staff", label: "Teacher / Staff" },
];

let rowSeed = 0;
const newRow = () => ({ id: ++rowSeed, text: "", med: null, qty: "1", dosage: "" });

const blankForm = () => ({
  date: todayISO(), time: nowHHMM(), problem: "", temperature: "", diagnosis: "",
  outcome: OUTCOMES[0], attendedBy: "",
});

/* =========================================================
   HEALTH RECORD  (student / teacher takes medicine)

   1. choose Student or Teacher, type name / admission no /
      roll no  ->  pick  ->  all details fill automatically
   2. write the problem, add the medicines given
      (type the medicine name - the available stock is shown)
   3. Save  ->  the medicine stock is reduced automatically
========================================================= */

export default function HealthRecordForm({ onClose }) {
  const [personType, setPersonType] = useState("student");
  const [q, setQ] = useState("");
  const [people, setPeople] = useState([]);
  const [person, setPerson] = useState(null);

  const [form, setForm] = useState(blankForm);
  const [rows, setRows] = useState(() => [newRow()]);
  const [meds, setMeds] = useState([]);
  const [visits, setVisits] = useState([]);
  const [busy, setBusy] = useState(false);
  const [flash, showFlash] = useFlash();

  const set = (key) => (value) => setForm((f) => ({ ...f, [key]: value }));
  const isStaff = personType === "staff";

  /* ---------- medicines (loaded once, filtered while typing) ---------- */
  const loadMeds = useCallback(async () => {
    try {
      setMeds((await healthApi.medicines({ status: "active" })).data || []);
    } catch (err) {
      notify.error(err.message);
    }
  }, []);

  /* ---------- recent records (or the history of the chosen person) ---------- */
  const loadVisits = useCallback(async () => {
    try {
      const res = await healthApi.visits(
        person ? { personType, personId: person.id, limit: 20 } : { limit: 15 }
      );
      setVisits(res.data || []);
    } catch (err) {
      notify.error(err.message);
    }
  }, [person, personType]);

  useEffect(() => {
    loadMeds();
  }, [loadMeds]);

  useEffect(() => {
    loadVisits();
  }, [loadVisits]);

  /* ---------- person search (starts after the first letter) ---------- */
  const requestId = useRef(0);
  useEffect(() => {
    if (person || !q.trim()) {
      setPeople([]);
      return undefined;
    }
    const id = ++requestId.current;
    const timer = setTimeout(async () => {
      try {
        const res = await healthApi.searchPeople(personType, q.trim());
        if (id === requestId.current) setPeople(res.data || []);
      } catch (err) {
        if (id === requestId.current) notify.error(err.message);
      }
    }, 250);
    return () => clearTimeout(timer);
  }, [q, person, personType]);

  function changeType(value) {
    setPersonType(value);
    setPerson(null);
    setQ("");
    setPeople([]);
  }

  function pickPerson(p) {
    setPerson(p);
    setQ(`${p.name}${p.admissionNo ? ` (${p.admissionNo})` : ""}`);
    setPeople([]);
  }

  function typePerson(value) {
    setQ(value);
    setPerson(null); // typing again = choose another person
  }

  /* ---------- medicine rows ---------- */
  const updateRow = (id, patch) => setRows((list) => list.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  const removeRow = (id) => setRows((list) => (list.length > 1 ? list.filter((r) => r.id !== id) : [newRow()]));

  function reset() {
    setPerson(null);
    setQ("");
    setPeople([]);
    setForm(blankForm());
    setRows([newRow()]);
  }

  /* ---------- save ---------- */
  async function save(e) {
    e?.preventDefault();
    if (!person) return notify.error(`Search and select the ${isStaff ? "teacher / staff" : "student"} first.`);
    if (!form.problem.trim()) return notify.error("Enter the health problem / reason for the visit.");
    if (form.date > todayISO()) return notify.error("Date cannot be in the future.");

    const filled = rows.filter((r) => r.text.trim() || r.med);
    for (const [i, r] of filled.entries()) {
      const n = i + 1;
      if (!r.med) return notify.error(`Medicine row ${n}: pick the medicine from the list.`);
      const qty = Number(r.qty);
      if (!Number.isInteger(qty) || qty < 1) return notify.error(`Medicine row ${n}: enter a valid quantity.`);
      if (qty > r.med.quantity) {
        return notify.error(`Only ${r.med.quantity} ${r.med.unit || "units"} of ${r.med.name} are available.`);
      }
    }

    setBusy(true);
    try {
      const res = await healthApi.createVisit({
        personType,
        personId: person.id,
        ...form,
        items: filled.map((r) => ({ medicineId: r.med.id, quantity: Number(r.qty), dosage: r.dosage })),
      });
      notify.success(`Health record saved. Record No: ${res.data.visitNo}`);
      showFlash("Saved Successfully");
      reset();
      await Promise.all([loadMeds(), loadVisits()]);
    } catch (err) {
      notify.error(err.message);
      await loadMeds(); // stock may have changed
    } finally {
      setBusy(false);
    }
  }

  async function cancelVisit(v) {
    if (!window.confirm(`Cancel record ${v.visit_no}? The medicines will go back into the stock.`)) return;
    try {
      const res = await healthApi.cancelVisit(v.id);
      notify.success(res.message);
      await Promise.all([loadMeds(), loadVisits()]);
    } catch (err) {
      notify.error(err.message);
    }
  }

  const activeHistory = useMemo(() => visits.filter((v) => v.status === "active").length, [visits]);

  return (
    <FormShell
      icon={<HeartPulse size={15} strokeWidth={2.8} />}
      title="Health Record - Medicine Given"
      onClose={onClose}
      onSubmit={save}
      flash={flash}
      width="1180px"
      footer={
        <>
          <ActionButton icon={<Plus size={14} strokeWidth={2.5} />} text="New" onClick={reset} />
          <ActionButton icon={<Save size={14} strokeWidth={2.5} />} text={busy ? "Saving..." : "Save"} submit green disabled={busy} />
          <ActionButton icon={<X size={14} strokeWidth={2.5} />} text="Exit" danger onClick={onClose} />
        </>
      }
    >
      {/* ---------------- person ---------------- */}
      <Section title="Student / Teacher Information" icon={<Users size={13} />}>
        <div className="grid grid-cols-1 gap-2 lg:grid-cols-[auto_minmax(0,1fr)] lg:items-end">
          <div>
            <label className={labelClass}>Who took the medicine</label>
            <Toggle value={personType} onChange={changeType} options={PERSON_TYPES} />
          </div>
          <Suggest
            label={isStaff ? "Search Teacher / Staff (name / staff id / mobile) *" : "Search Student (name / admission no / roll no) *"}
            value={q}
            onChange={typePerson}
            items={people}
            getKey={(p) => `${p.type}-${p.id}`}
            onPick={pickPerson}
            placeholder={isStaff ? "Type a name or staff id" : "Type a name, admission no or roll no"}
            renderItem={(p) => (
              <span>
                <b>{p.name}</b> · {p.admissionNo || "-"} · {p.className || "-"} {p.section || ""}
                {p.rollNo ? ` · Roll ${p.rollNo}` : ""}
              </span>
            )}
          />
        </div>

        <div className="mt-2 grid grid-cols-2 gap-2 md:grid-cols-4">
          <Field label={isStaff ? "Teacher / Staff Name" : "Student Name"} value={person?.name || ""} disabled />
          <Field label={isStaff ? "Department" : "Class"} value={person?.className || ""} disabled />
          <Field label={isStaff ? "Designation" : "Section"} value={person?.section || ""} disabled />
          <Field label={isStaff ? "Staff ID" : "Admission No"} value={person?.admissionNo || ""} disabled />
          {!isStaff && <Field label="Roll No" value={person?.rollNo || ""} disabled />}
          <Field label="Father Name" value={person?.fatherName || ""} disabled />
          <Field label="Mobile" value={person?.phone || ""} disabled />
          <Field label="Blood Group" value={person?.bloodGroup || ""} disabled />
        </div>

        {person && (
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            <Chip tone="green">Selected</Chip>
            <Chip tone="gold">Earlier health records: {activeHistory}</Chip>
          </div>
        )}
      </Section>

      {/* ---------------- health details ---------------- */}
      <Section title="Health Details" icon={<Stethoscope size={13} />} className="mt-2">
        <div className="grid grid-cols-2 gap-2 md:grid-cols-5">
          <Field label="Date *" type="date" max={todayISO()} value={form.date} onChange={set("date")} />
          <Field label="Time" type="time" value={form.time} onChange={set("time")} />
          <Field label="Temperature (°F)" value={form.temperature} onChange={set("temperature")} placeholder="e.g. 99.4" />
          <SelectField label="Outcome" value={form.outcome} onChange={set("outcome")} options={toOpts(OUTCOMES)} placeholder="Select" />
          <Field label="Attended By" value={form.attendedBy} onChange={set("attendedBy")} placeholder="Nurse / teacher name" />
        </div>
        <div className="mt-2 grid grid-cols-1 gap-2 md:grid-cols-2">
          <TextAreaField label="Health Problem / Symptoms *" value={form.problem} onChange={set("problem")} placeholder="e.g. Fever and headache since morning" />
          <TextAreaField label="Diagnosis / Advice" value={form.diagnosis} onChange={set("diagnosis")} placeholder="Optional" />
        </div>
      </Section>

      {/* ---------------- medicines ---------------- */}
      <Section title="Medicines Given (stock reduces on Save)" icon={<Pill size={13} />} className="mt-2">
        <div className="space-y-2">
          {rows.map((r, i) => (
            <MedicineRow
              key={r.id}
              index={i + 1}
              row={r}
              meds={meds}
              onChange={(patch) => updateRow(r.id, patch)}
              onRemove={() => removeRow(r.id)}
            />
          ))}
        </div>

        <div className="mt-2 flex flex-wrap items-center gap-2">
          <ActionButton icon={<Plus size={14} strokeWidth={2.5} />} text="Add Another Medicine" onClick={() => setRows((l) => [...l, newRow()])} />
          {!meds.length && (
            <span className="text-[10px] font-bold text-red-600">
              No medicines in stock yet - add them in "Add Medicine" first.
            </span>
          )}
        </div>
      </Section>

      {/* ---------------- recent ---------------- */}
      <Section
        title={person ? `Health History - ${person.name}` : "Recent Health Records"}
        icon={<ClipboardList size={13} />}
        className="mt-2"
      >
        <DataTable
          maxHeight="230px"
          heads={["Record No", "Date", "Name", "Class / Dept", "Problem", "Medicines Given", "Outcome", "Status", "Action"]}
          rows={visits.map((v) => [
            <b key="n">{v.visit_no}</b>,
            `${fmtDMY(v.visit_date)}${v.visit_time ? ` ${v.visit_time}` : ""}`,
            v.person_name,
            `${v.class_name || "-"} ${v.section || ""}`,
            <span key="p" className="block max-w-[200px] truncate" title={v.problem}>{v.problem}</span>,
            <span key="m" className="block max-w-[220px] truncate" title={v.medicines}>{v.medicines || "-"}</span>,
            v.outcome || "-",
            <span key="s" className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${v.status === "active" ? "bg-emerald-100 text-emerald-700" : "bg-rose-100 text-rose-700"}`}>
              {v.status === "active" ? "Active" : "Cancelled"}
            </span>,
            v.status === "active" ? (
              <button
                key="c"
                type="button"
                onClick={() => cancelVisit(v)}
                title="Cancel this record (medicines return to stock)"
                className="flex h-6 w-6 items-center justify-center rounded border border-red-300 bg-red-50 text-red-600 hover:bg-red-600 hover:text-white"
              >
                <Trash2 size={12} />
              </button>
            ) : (
              "-"
            ),
          ])}
        />
      </Section>
    </FormShell>
  );
}

/* ---------------------------------------------------------
   one medicine row: name (search) | available | qty | dosage
--------------------------------------------------------- */
function MedicineRow({ index, row, meds, onChange, onRemove }) {
  const items = useMemo(() => {
    const t = row.text.trim().toLowerCase();
    const list = t
      ? meds.filter((m) => `${m.name} ${m.strength || ""} ${m.med_no} ${m.category || ""}`.toLowerCase().includes(t))
      : meds;
    return list.slice(0, 8);
  }, [row.text, meds]);

  const qty = Number(row.qty) || 0;
  const left = row.med ? row.med.quantity - qty : null;

  function pick(m) {
    if (m.quantity <= 0) {
      notify.error(`${m.name} is out of stock.`);
      return;
    }
    onChange({ med: m, text: medLabel(m), qty: row.qty || "1" });
  }

  return (
    <div className="grid grid-cols-2 items-end gap-2 rounded-md border border-[#7ca7c2] bg-[#e9f2f8] p-1.5 md:grid-cols-[28px_minmax(0,2fr)_150px_90px_minmax(0,1.4fr)_32px]">
      <span className="hidden pb-1.5 text-center text-[11px] font-black text-[#163d5c] md:block">{index}</span>

      <div className="col-span-2 md:col-span-1">
        <Suggest
          label="Medicine Name"
          value={row.text}
          onChange={(v) => onChange({ text: v, med: null })}
          items={items}
          getKey={(m) => m.id}
          onPick={pick}
          placeholder="Type the medicine name"
          renderItem={(m) => (
            <span className={m.quantity <= 0 ? "text-slate-400" : ""}>
              <b>{medLabel(m)}</b> · {m.category || "-"} ·{" "}
              <span className={m.quantity <= 0 ? "font-bold text-red-600" : m.quantity <= m.reorder_level ? "font-bold text-amber-600" : "font-bold text-emerald-700"}>
                {m.quantity <= 0 ? "Out of stock" : `${m.quantity} ${m.unit || ""} available`}
              </span>
            </span>
          )}
        />
      </div>

      <div>
        <label className={labelClass}>Available</label>
        <input
          disabled
          value={row.med ? `${row.med.quantity} ${row.med.unit || ""}` : ""}
          className={inputClass}
          placeholder="-"
        />
      </div>

      <div>
        <label className={labelClass}>Quantity *</label>
        <input
          type="number"
          min="1"
          max={row.med?.quantity || undefined}
          value={row.qty}
          onChange={(e) => onChange({ qty: e.target.value })}
          className={inputClass}
        />
      </div>

      <div className="col-span-2 md:col-span-1">
        <label className={labelClass}>
          Dosage / Instructions
          {left !== null && qty > 0 && (
            <span className={`ml-1 font-extrabold ${left < 0 ? "text-red-600" : "text-emerald-700"}`}>
              {left < 0 ? `(only ${row.med.quantity} available)` : `(${left} left after)`}
            </span>
          )}
        </label>
        <input
          value={row.dosage}
          onChange={(e) => onChange({ dosage: e.target.value })}
          placeholder="e.g. 1 tablet after food, 2 times a day"
          className={inputClass}
        />
      </div>

      <button
        type="button"
        onClick={onRemove}
        title="Remove this medicine"
        className="flex h-7 w-8 items-center justify-center rounded-md border border-red-300 bg-red-50 text-red-600 hover:bg-red-600 hover:text-white"
      >
        <Trash2 size={13} />
      </button>
    </div>
  );
}
