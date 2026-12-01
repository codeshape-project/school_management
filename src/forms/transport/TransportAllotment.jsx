import { useEffect, useMemo, useRef, useState } from "react";
import { Bus, Save, Plus, Printer, Ban, Search, User } from "lucide-react";
import { transportApi } from "../../api/transportApi";
import { notify } from "../../components/Toast";
import PrintPreview from "../../components/PrintPreview";
import { slipHtml } from "../../utils/transportPrint";
import {
  FormShell, Section, Field, SelectField, TextAreaField, ActionButton, DataTable, StatusBadge,
  useFlash, todayISO, day, inputClass, labelClass, MONTHS, currentSession, sessionOptions,
  optionsOf, money,
} from "./transportUi";

/* =========================================================
   TRANSPORT ALLOTMENT
   student -> route -> pickup stop (fee comes from the stop)
   -> vehicle / seat -> months (amount, concession) -> save
========================================================= */

const blank = () => ({
  session: currentSession(), allotDate: todayISO(),
  routeId: "", stopId: "", vehicleId: "", returnVehicleId: "", seatNo: "",
  siblings: "", address: "", remarks: "",
});

const blankMonths = () =>
  MONTHS.map((month, i) => ({ monthNo: i + 1, month, checked: false, amount: "", concession: "", paid: false, receipt: "" }));

// first month (0..11, April = 0) the student starts travelling in
function startIndex(dateISO, session) {
  const d = new Date(`${dateISO}T00:00:00`);
  const schoolYear = d.getMonth() >= 3 ? d.getFullYear() : d.getFullYear() - 1;
  return schoolYear === Number(String(session).slice(0, 4)) ? (d.getMonth() + 9) % 12 : 0;
}

const num = (v) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

export default function TransportAllotment({ onClose }) {
  const [form, setForm] = useState(blank);
  const [months, setMonths] = useState(blankMonths);
  const [student, setStudent] = useState(null); // { id, name, admission_no, ... }
  const [loaded, setLoaded] = useState(null); // allotment being edited
  const [vehicles, setVehicles] = useState([]);
  const [routes, setRoutes] = useState([]);
  const [studentQ, setStudentQ] = useState("");
  const [found, setFound] = useState([]);
  const [searching, setSearching] = useState(false);
  const [list, setList] = useState([]);
  const [listQ, setListQ] = useState("");
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState("");
  const [flash, showFlash] = useFlash();
  const timer = useRef(null);
  const reqId = useRef(0);

  const readOnly = loaded?.status === "cancelled";
  const set = (k) => (v) => setForm((f) => ({ ...f, [k]: v }));

  /* ---------- data ---------- */
  async function loadVehicles(session = form.session) {
    try {
      setVehicles((await transportApi.vehicles({ status: "active", session })).data || []);
    } catch (e) {
      notify.error(e.message);
    }
  }

  async function loadList(session = form.session, q = listQ) {
    try {
      setList((await transportApi.allotments({ session, q, status: "all" })).data || []);
    } catch (e) {
      notify.error(e.message);
    }
  }

  useEffect(() => {
    (async () => {
      try {
        setRoutes((await transportApi.routes({ status: "active" })).data || []);
      } catch (e) {
        notify.error(e.message);
      }
    })();
    return () => clearTimeout(timer.current);
  }, []);

  useEffect(() => {
    loadVehicles(form.session);
    loadList(form.session, listQ);
    // eslint-disable-next-line
  }, [form.session]);

  /* ---------- derived ---------- */
  const route = routes.find((r) => String(r.id) === String(form.routeId));
  // stops of the route; a retired stop of a loaded allotment is kept so it still shows
  const stops = useMemo(() => {
    const base = route?.stops || [];
    if (loaded && String(loaded.route_id) === String(form.routeId) && !base.some((s) => s.id === loaded.stop_id)) {
      return [...base, { id: loaded.stop_id, stopName: loaded.stop_name, monthlyFee: loaded.stop_fee }];
    }
    return base;
  }, [route, loaded, form.routeId]);
  const stop = stops.find((s) => String(s.id) === String(form.stopId));
  const vehicle = vehicles.find((v) => String(v.id) === String(form.vehicleId));

  const totals = months.reduce(
    (t, m) =>
      m.checked
        ? { amount: t.amount + num(m.amount), conc: t.conc + num(m.concession), pay: t.pay + num(m.amount) - num(m.concession) }
        : t,
    { amount: 0, conc: 0, pay: 0 }
  );
  const checkedCount = months.filter((m) => m.checked).length;

  /* ---------- student search ---------- */
  function onStudentType(value) {
    setStudentQ(value);
    clearTimeout(timer.current);
    const id = ++reqId.current;
    if (value.trim().length < 2) {
      setFound([]);
      setSearching(false);
      return;
    }
    setSearching(true);
    timer.current = setTimeout(async () => {
      try {
        const res = (await transportApi.students(value.trim())).data || [];
        if (id === reqId.current) setFound(res);
      } catch (e) {
        if (id === reqId.current) notify.error(e.message);
      } finally {
        if (id === reqId.current) setSearching(false);
      }
    }, 300);
  }

  async function pickStudent(s) {
    setFound([]);
    setStudentQ("");
    // already travelling this session -> open that allotment instead of making a second one
    if ((s.allotted_sessions || []).includes(form.session)) {
      try {
        const rows = (await transportApi.allotments({ session: form.session, status: "active", q: s.admission_no || s.name })).data || [];
        const hit = rows.find((r) => String(r.student_id) === String(s.id));
        if (hit) {
          await openAllotment(hit.id);
          notify.info(`${s.name} already has a transport allotment for ${form.session}. It is open for editing.`);
          return;
        }
      } catch (e) {
        notify.error(e.message);
        return;
      }
    }
    setStudent(s);
    setLoaded(null);
    setForm((f) => ({ ...f, address: s.address || "" }));
  }

  /* ---------- route / stop / months ---------- */
  function applyFee(fee, keepChecked = true) {
    const start = startIndex(form.allotDate, form.session);
    setMonths((prev) => {
      const anyChecked = prev.some((m) => m.checked);
      return prev.map((m, i) => {
        if (m.paid) return m;
        const checked = keepChecked && anyChecked ? m.checked : i >= start;
        return { ...m, checked, amount: checked || m.amount !== "" ? String(fee) : "" };
      });
    });
  }

  function onRoute(value) {
    const r = routes.find((x) => String(x.id) === String(value));
    setForm((f) => ({
      ...f,
      routeId: value,
      stopId: "",
      vehicleId: r?.vehicle_id ? String(r.vehicle_id) : f.vehicleId,
    }));
    setMonths((prev) => prev.map((m) => (m.paid ? m : { ...m, amount: "", concession: "" })));
  }

  function onStop(value) {
    setForm((f) => ({ ...f, stopId: value }));
    const s = stops.find((x) => String(x.id) === String(value));
    if (s) applyFee(s.monthlyFee);
  }

  function setMonth(i, patch) {
    setMonths((prev) => prev.map((m, n) => (n === i ? { ...m, ...patch } : m)));
  }

  function toggleMonth(i, checked) {
    const fee = stop ? String(stop.monthlyFee) : "";
    setMonth(i, { checked, amount: checked && months[i].amount === "" ? fee : months[i].amount });
  }

  function allMonths(on) {
    const fee = stop ? String(stop.monthlyFee) : "";
    setMonths((prev) => prev.map((m) => (m.paid ? m : { ...m, checked: on, amount: on && m.amount === "" ? fee : m.amount })));
  }

  /* ---------- load / reset ---------- */
  function reset() {
    setForm((f) => ({ ...blank(), session: f.session }));
    setMonths(blankMonths());
    setStudent(null);
    setLoaded(null);
    setStudentQ("");
    setFound([]);
  }

  async function openAllotment(id) {
    try {
      const a = (await transportApi.allotment(id)).data;
      setLoaded(a);
      setStudent({ id: a.student_id, name: a.student_name, admission_no: a.admission_no, class_name: a.class_name, section: a.section, father_name: a.father_name, computer_id: a.computer_id, phone: a.phone });
      setForm({
        session: a.session, allotDate: String(a.allot_date).slice(0, 10),
        routeId: String(a.route_id), stopId: String(a.stop_id), vehicleId: String(a.vehicle_id),
        returnVehicleId: a.return_vehicle_id ? String(a.return_vehicle_id) : "",
        seatNo: a.seat_no || "", siblings: a.siblings || "", address: a.address || "", remarks: a.remarks || "",
      });
      const byNo = new Map((a.months || []).map((m) => [m.month_no, m]));
      setMonths(
        MONTHS.map((month, i) => {
          const m = byNo.get(i + 1);
          return m
            ? { monthNo: i + 1, month, checked: true, amount: String(m.amount), concession: m.concession ? String(m.concession) : "", paid: !!m.paid, receipt: m.receipt_no || "" }
            : { monthNo: i + 1, month, checked: false, amount: "", concession: "", paid: false, receipt: "" };
        })
      );
    } catch (e) {
      notify.error(e.message);
    }
  }

  /* ---------- save / cancel ---------- */
  async function submit(e) {
    e.preventDefault();
    if (busy || readOnly) return;
    if (!loaded && !student) return notify.error("Search and select the student first.");
    if (!form.routeId) return notify.error("Select a route.");
    if (!form.stopId) return notify.error("Select the pickup stop.");
    if (!form.vehicleId) return notify.error("Select a vehicle.");
    if (!checkedCount) return notify.error("Select at least one month.");

    const bad = months.find((m) => m.checked && num(m.concession) > num(m.amount));
    if (bad) return notify.error(`${bad.month}: concession cannot be more than the amount.`);

    setBusy(true);
    try {
      const payload = {
        ...form,
        studentId: student?.id,
        months: months.filter((m) => m.checked).map((m) => ({ monthNo: m.monthNo, amount: m.amount, concession: m.concession || 0 })),
      };
      const res = await transportApi.saveAllotment(payload, loaded?.id);
      showFlash(loaded ? "Updated Successfully" : "Saved Successfully");
      await openAllotment(res.data.id);
      loadList();
      loadVehicles();
    } catch (err) {
      notify.error(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function cancelAllotment() {
    if (!loaded || loaded.status !== "active") return;
    const reason = window.prompt(`Cancel transport allotment of ${loaded.student_name}?\nReason (optional):`);
    if (reason === null) return;
    try {
      await transportApi.cancelAllotment(loaded.id, { reason });
      showFlash("Allotment Cancelled");
      await openAllotment(loaded.id);
      loadList();
      loadVehicles();
    } catch (err) {
      notify.error(err.message);
    }
  }

  function printSlip() {
    if (!loaded) return notify.error("Save the allotment first, then print the slip.");
    setPreview(slipHtml(loaded, loaded.months));
  }

  /* ---------- render ---------- */
  const seatInfo = vehicle
    ? `Capacity ${vehicle.capacity}  |  Allotted ${vehicle.allotted}  |  Vacant ${Math.max(vehicle.capacity - vehicle.allotted, 0)}`
    : "Select a vehicle to see its seats";

  return (
    <>
      <FormShell
        icon={<Bus size={15} strokeWidth={2.8} />}
        title="Transport Allotment"
        onClose={onClose}
        onSubmit={submit}
        flash={flash}
        width="1180px"
        footer={
          <>
            <ActionButton submit green disabled={busy || readOnly} icon={<Save size={14} />} text={loaded ? "Update" : "Save"} />
            <ActionButton icon={<Plus size={14} />} text="New" onClick={reset} />
            <ActionButton icon={<Printer size={14} />} text="Print Slip" onClick={printSlip} disabled={!loaded} />
            <ActionButton danger icon={<Ban size={14} />} text="Cancel Allotment" onClick={cancelAllotment} disabled={!loaded || readOnly} />
          </>
        }
      >
        {readOnly && (
          <div className="mb-2 rounded-md border border-red-300 bg-red-50 px-3 py-1.5 text-[11px] font-bold text-red-700">
            This allotment was cancelled{loaded.cancelled_on ? ` on ${day(loaded.cancelled_on)}` : ""}
            {loaded.cancel_reason ? ` (${loaded.cancel_reason})` : ""}. It cannot be changed.
          </div>
        )}

        <div className="grid grid-cols-1 gap-2 lg:grid-cols-[minmax(0,1fr)_260px]">
          {/* STUDENT + TRANSPORT DETAILS */}
          <Section title="Student & Transport Details" icon={<User size={12} />}>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 md:grid-cols-4">
              <SelectField label="Session" value={form.session} onChange={set("session")} options={sessionOptions()} placeholder="Session" disabled={!!loaded} />
              <Field label="Allotment Date" type="date" value={form.allotDate} onChange={set("allotDate")} disabled={readOnly} />
              <Field label="Student" value={student?.name || ""} disabled placeholder="Search and select a student" />
              <Field label="Adm. No." value={student?.admission_no || ""} disabled />
              <Field label="Class" value={student ? `${student.class_name || ""} ${student.section || ""}`.trim() : ""} disabled />
              <Field label="Father's Name" value={student?.father_name || ""} disabled />
              <Field label="Computer ID" value={student?.computer_id || ""} disabled />
              <Field label="Contact" value={student?.phone || ""} disabled />
            </div>

            <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2 md:grid-cols-4">
              <SelectField
                label="Route *" value={form.routeId} onChange={onRoute} placeholder="Select route" disabled={readOnly}
                options={optionsOf(routes, (r) => r.name)}
              />
              <SelectField
                label="Pickup Stop *" value={form.stopId} onChange={onStop} placeholder={form.routeId ? "Select stop" : "Select route first"}
                disabled={readOnly || !form.routeId}
                options={optionsOf(stops, (s) => `${s.stopName} - ${money(s.monthlyFee).replace(".00", "")}`)}
              />
              <SelectField
                label="Vehicle *" value={form.vehicleId} onChange={set("vehicleId")} placeholder="Select vehicle" disabled={readOnly}
                options={optionsOf(vehicles, (v) => `${v.vehicle_no} (${v.capacity} seats)`)}
              />
              <SelectField
                label="Return Vehicle" value={form.returnVehicleId} onChange={set("returnVehicleId")} placeholder="Same as vehicle" disabled={readOnly}
                options={optionsOf(vehicles, (v) => v.vehicle_no)}
              />
              <Field label="Seat No." value={form.seatNo} onChange={set("seatNo")} disabled={readOnly} />
              <Field label="Siblings" value={form.siblings} onChange={set("siblings")} disabled={readOnly} placeholder="Names of brothers / sisters" />
              <div className="min-w-0 md:col-span-2">
                <label className={labelClass}>Seats on this vehicle ({form.session})</label>
                <div className={`${inputClass} flex items-center bg-[#eef4f9] text-[#173b5c]`}>{seatInfo}</div>
              </div>
            </div>

            <div className="mt-2 grid grid-cols-1 gap-2 md:grid-cols-2">
              <TextAreaField label="Address" value={form.address} onChange={set("address")} rows={2} />
              <TextAreaField label="Remarks" value={form.remarks} onChange={set("remarks")} rows={2} />
            </div>
          </Section>

          {/* SEARCH STUDENT */}
          <Section title="Search Student" tone="b">
            <div className="relative">
              <Search size={12} className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                value={studentQ}
                onChange={(e) => onStudentType(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && e.preventDefault()}
                placeholder="Name, adm. no., father, phone..."
                className={`${inputClass} pl-7`}
                autoComplete="off"
              />
            </div>
            <div className="mt-2 h-[170px] overflow-y-auto rounded-md border border-[#a2b9c8] bg-[#edf4f8] p-1 lg:h-[285px]">
              {found.length === 0 ? (
                <p className="px-1 py-1 text-[10px] font-semibold text-[#173b5c]/70">
                  {searching ? "Searching..." : studentQ.trim().length < 2 ? "Type at least 2 letters to search." : "No student found."}
                </p>
              ) : (
                found.map((s) => {
                  const has = (s.allotted_sessions || []).includes(form.session);
                  return (
                    <button
                      type="button" key={s.id} onClick={() => pickStudent(s)}
                      className="mb-1 block w-full rounded-md border border-[#79a9c9] bg-white px-2 py-1 text-left hover:border-[#0b5fa5] hover:bg-[#eef6fb]"
                    >
                      <div className="flex items-center gap-1.5">
                        <span className="truncate text-[11px] font-bold text-[#173b5c]">{s.name}</span>
                        {has && <span className="ml-auto shrink-0 rounded bg-sky-100 px-1 text-[9px] font-bold text-sky-700">ALLOTTED</span>}
                      </div>
                      <div className="truncate text-[9px] text-[#173b5c]/70">
                        {s.admission_no || s.record_no} | Class {s.class_name || "-"} {s.section || ""} | {s.father_name || "-"}
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </Section>
        </div>

        {/* MONTH-WISE */}
        <Section title="Month-wise Fee" className="mt-2">
          <div className="mb-1.5 flex flex-wrap items-center gap-2">
            <ActionButton icon={null} text="Select All" onClick={() => allMonths(true)} disabled={readOnly} />
            <ActionButton icon={null} text="Clear" onClick={() => allMonths(false)} disabled={readOnly} />
            <span className="text-[10px] font-semibold text-[#173b5c]/80">
              Amount comes from the selected stop. Paid months are locked.
            </span>
          </div>
          <div className="overflow-x-auto rounded-md border border-[#567b94] bg-[#e3edf5] p-1">
            <div className="min-w-[640px]">
              <div className="grid grid-cols-[28px_110px_1fr_1fr_1fr_1.3fr] rounded-md border border-[#7698ad] bg-[#c7dce9] text-[10px] font-black text-[#173b5c]">
                {["", "Month", "Amount", "Concession", "Payable", "Status"].map((h, i) => (
                  <div key={i} className="px-1.5 py-1">{h}</div>
                ))}
              </div>
              <div className="mt-1 space-y-1">
                {months.map((m, i) => (
                  <div key={m.month} className={`grid grid-cols-[28px_110px_1fr_1fr_1fr_1.3fr] items-center gap-1 rounded-md border border-[#a2b9c8] px-1 py-1 ${m.checked ? "bg-[#edf4f8]" : "bg-[#f5f8fb] opacity-70"}`}>
                    <input
                      type="checkbox" checked={m.checked} disabled={m.paid || readOnly}
                      onChange={(e) => toggleMonth(i, e.target.checked)} className="h-3.5 w-3.5 accent-[#174f7b]"
                    />
                    <span className="text-[11px] font-bold text-[#173b5c]">{m.month}</span>
                    <input
                      type="number" min="0" className={inputClass} value={m.amount} disabled={!m.checked || m.paid || readOnly}
                      onChange={(e) => setMonth(i, { amount: e.target.value })}
                    />
                    <input
                      type="number" min="0" className={inputClass} value={m.concession} disabled={!m.checked || m.paid || readOnly}
                      onChange={(e) => setMonth(i, { concession: e.target.value })}
                    />
                    <span className="px-2 text-[11px] font-bold text-slate-800">{m.checked ? money(num(m.amount) - num(m.concession)) : "-"}</span>
                    <span className="px-1 text-[10px] font-bold">
                      {m.paid ? <span className="text-emerald-700">Paid ({m.receipt})</span> : m.checked && loaded ? <span className="text-amber-700">Due</span> : ""}
                    </span>
                  </div>
                ))}
              </div>
              <div className="mt-1 grid grid-cols-[28px_110px_1fr_1fr_1fr_1.3fr] items-center gap-1 rounded-md border border-[#7698ad] bg-[#c7dce9] px-1 py-1 text-[11px] font-black text-[#173b5c]">
                <span />
                <span>Total ({checkedCount})</span>
                <span className="px-2">{money(totals.amount)}</span>
                <span className="px-2">{money(totals.conc)}</span>
                <span className="px-2">{money(totals.pay)}</span>
                <span />
              </div>
            </div>
          </div>
          {loaded && (
            <p className="mt-1 text-[10px] font-bold text-[#173b5c]">
              {loaded.allotment_no} | Paid {money(loaded.total_paid)} | Due {money(loaded.total_due)}
            </p>
          )}
        </Section>

        {/* LIST */}
        <Section title={`Allotments - ${form.session}`} className="mt-2">
          <div className="mb-1.5 flex items-end gap-2">
            <div className="min-w-[200px] flex-1">
              <Field label="Search" value={listQ} onChange={(v) => { setListQ(v); loadList(form.session, v); }} placeholder="Student, class, route, stop, vehicle..." />
            </div>
          </div>
          <DataTable
            heads={["No.", "Student", "Class", "Route", "Stop", "Vehicle", "Seat", "Payable", "Paid", "Due", "Status"]}
            rows={list.map((a) => [
              a.allotment_no, a.student_name, `${a.class_name || "-"} ${a.section || ""}`, a.route_name, a.stop_name,
              a.vehicle_no, a.seat_no || "-", money(a.total_payable), money(a.total_paid), money(a.total_due),
              <StatusBadge key="s" value={a.status} />,
            ])}
            onRowClick={(i) => openAllotment(list[i].id)}
            selectedIndex={list.findIndex((a) => a.id === loaded?.id)}
            maxHeight="220px"
            empty="No transport allotments for this session."
          />
        </Section>
      </FormShell>

      {preview && <PrintPreview title="Transport Allotment Slip" html={preview} pageWidth={794} pageHeight={1123} onClose={() => setPreview("")} />}
    </>
  );
}
