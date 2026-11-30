import { useEffect, useMemo, useState } from "react";
import { IndianRupee, AlertCircle, CheckCircle2, Printer, Download, X, Wallet } from "lucide-react";
import { transportApi } from "../../api/transportApi";
import { notify } from "../../components/Toast";
import PrintPreview from "../../components/PrintPreview";
import { reportHtml, receiptHtml } from "../../utils/transportPrint";
import {
  FormShell, Section, Field, SelectField, ActionButton, DataTable, todayISO,
  currentSession, sessionOptions, monthOptions, currentMonthName, groupRows, money,
  optionsOf, downloadCsv, PAY_MODES,
} from "./transportUi";

const GROUPS = ["Vehicle Wise", "Route Wise", "Class Wise"].map((g) => ({ value: g, label: g }));
const sum = (rows, key) => rows.reduce((t, r) => t + Number(r[key] || 0), 0);

export default function ConveyanceAmount({ onClose }) {
  const [form, setForm] = useState({ session: currentSession(), uptoMonth: currentMonthName(), groupwise: "Vehicle Wise", vehicleId: "" });
  const [vehicles, setVehicles] = useState([]);
  const [view, setView] = useState(null); // "dues" | "paid" - what is on screen
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(false);
  const [preview, setPreview] = useState(null);

  // fee collection panel for one student
  const [pay, setPay] = useState(null); // { row, picked:Set(monthId), date, mode, ref, remarks }
  const [saving, setSaving] = useState(false);

  const set = (k) => (v) => {
    setForm((f) => ({ ...f, [k]: v }));
    setView(null);
    setPay(null);
  };

  useEffect(() => {
    (async () => {
      try {
        setVehicles((await transportApi.vehicles({ status: "all" })).data || []);
      } catch (e) {
        notify.error(e.message);
      }
    })();
  }, []);

  async function load(which) {
    setLoading(true);
    setPay(null);
    try {
      const res = await transportApi.reportDues({
        session: form.session, uptoMonth: form.uptoMonth, vehicleId: form.vehicleId, view: which,
      });
      setRows(res.data || []);
      setView(which);
    } catch (err) {
      setRows([]);
      setView(null);
      notify.error(err.message);
    } finally {
      setLoading(false);
    }
  }

  const grouped = useMemo(() => groupRows(rows, form.groupwise), [rows, form.groupwise]);
  const dues = view === "dues";
  const amountKey = dues ? "due" : "paid";
  const subtitle = `Session ${form.session} | Up to ${form.uptoMonth} | ${form.groupwise}`;

  const tableFor = (list) => ({
    heads: ["#", "Student", "Adm. No.", "Class", "Route / Stop", "Vehicle", dues ? "Months Due" : "Months Paid", dues ? "Due" : "Paid"],
    rows: list.map((r, i) => [
      i + 1, r.student_name, r.admission_no || "-", `${r.class_name || "-"} ${r.section || ""}`.trim(),
      `${r.route_name} / ${r.stop_name}`, r.vehicle_no, (dues ? r.due_month_names : r.paid_month_names) || "-", money(r[amountKey]),
    ]),
    right: [7],
    summary: ["", "Total", "", "", "", "", "", money(sum(list, amountKey))],
  });

  function print() {
    setPreview({
      title: dues ? "Conveyance Dues" : "Conveyance Paid",
      html: reportHtml({
        title: dues ? "Conveyance Dues Report" : "Conveyance Paid Report", subtitle,
        groups: grouped.map(([g, list]) => ({ name: `${g} (${list.length} students)`, ...tableFor(list) })),
        footer: `Total ${dues ? "dues" : "paid"}: ${money(sum(rows, amountKey))} | Students: ${rows.length}`,
      }),
    });
  }

  function exportCsv() {
    const heads = ["Group", ...tableFor([]).heads];
    const out = [];
    grouped.forEach(([g, list]) => tableFor(list).rows.forEach((r) => out.push([g, ...r])));
    downloadCsv(`conveyance-${view}-${form.session.replace(/\s/g, "")}.csv`, heads, out);
  }

  /* ---------- collect fee ---------- */
  function openPay(row) {
    setPay({ row, picked: new Set(row.due_months.map((m) => m.id)), date: todayISO(), mode: "Cash", ref: "", remarks: "" });
  }

  function togglePick(id) {
    setPay((p) => {
      const picked = new Set(p.picked);
      picked.has(id) ? picked.delete(id) : picked.add(id);
      return { ...p, picked };
    });
  }

  const payTotal = pay ? pay.row.due_months.filter((m) => pay.picked.has(m.id)).reduce((t, m) => t + m.payable, 0) : 0;

  async function receive() {
    if (!pay || saving) return;
    if (!pay.picked.size) return notify.error("Select at least one month.");
    setSaving(true);
    try {
      const res = await transportApi.collect({
        allotmentId: pay.row.id, monthIds: [...pay.picked], paidOn: pay.date,
        paymentMode: pay.mode, referenceNo: pay.ref, remarks: pay.remarks,
      });
      notify.success(`Fee received. Receipt ${res.data.receipt_no}`);
      setPay(null);
      setPreview({ title: `Receipt ${res.data.receipt_no}`, html: receiptHtml(res.data) });
      load("dues");
    } catch (err) {
      notify.error(err.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <FormShell
        icon={<IndianRupee size={15} strokeWidth={2.8} />}
        title="Conveyance Status"
        onClose={onClose}
        onSubmit={(e) => e.preventDefault()}
        width="1180px"
        footer={
          <>
            <ActionButton danger disabled={loading} icon={<AlertCircle size={14} />} text="Dues" onClick={() => load("dues")} />
            <ActionButton green disabled={loading} icon={<CheckCircle2 size={14} />} text="Paid" onClick={() => load("paid")} />
            {view && rows.length > 0 && <ActionButton icon={<Printer size={14} />} text="Print" onClick={print} />}
            {view && rows.length > 0 && <ActionButton icon={<Download size={14} />} text="Export CSV" onClick={exportCsv} />}
          </>
        }
      >
        <Section title="Filters">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
            <SelectField label="Session" value={form.session} onChange={set("session")} options={sessionOptions()} placeholder="Session" />
            <SelectField label="Up to Month" value={form.uptoMonth} onChange={set("uptoMonth")} options={monthOptions()} placeholder="Month" />
            <SelectField label="Groupwise" value={form.groupwise} onChange={set("groupwise")} options={GROUPS} placeholder="Group" />
            <SelectField label="Vehicle" value={form.vehicleId} onChange={set("vehicleId")} placeholder="All vehicles" options={optionsOf(vehicles, (v) => v.vehicle_no)} />
          </div>
          <p className="mt-1.5 text-[10px] text-[#173b5c]/70">
            Dues = unpaid months from April up to the chosen month. Paid = fee already received for those months.
          </p>
        </Section>

        {pay && (
          <Section title={`Receive Fee - ${pay.row.student_name} (${pay.row.vehicle_no})`} className="mt-2" tone="b">
            <div className="flex flex-wrap gap-x-4 gap-y-1">
              {pay.row.due_months.map((m) => (
                <label key={m.id} className="flex items-center gap-1.5 text-[11px] font-semibold text-[#173b5c]">
                  <input type="checkbox" checked={pay.picked.has(m.id)} onChange={() => togglePick(m.id)} className="h-3.5 w-3.5 accent-[#174f7b]" />
                  {m.month} <span className="text-slate-500">({money(m.payable)})</span>
                </label>
              ))}
            </div>
            <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-5">
              <Field label="Date" type="date" value={pay.date} max={todayISO()} onChange={(v) => setPay((p) => ({ ...p, date: v }))} />
              <SelectField label="Mode" value={pay.mode} onChange={(v) => setPay((p) => ({ ...p, mode: v }))} placeholder="Mode" options={PAY_MODES.map((m) => ({ value: m, label: m }))} />
              <Field label="Reference / Cheque No." value={pay.ref} onChange={(v) => setPay((p) => ({ ...p, ref: v }))} />
              <Field label="Remarks" value={pay.remarks} onChange={(v) => setPay((p) => ({ ...p, remarks: v }))} />
              <div className="flex items-end gap-2">
                <div className="min-w-0 flex-1 rounded-md border border-[#0b2a52] bg-white px-2 py-1 text-[11px] font-black text-[#173b5c]">Total {money(payTotal)}</div>
              </div>
            </div>
            <div className="mt-2 flex gap-2">
              <ActionButton green disabled={saving} icon={<Wallet size={14} />} text={saving ? "Saving..." : "Receive Fee"} onClick={receive} />
              <ActionButton icon={<X size={14} />} text="Close" onClick={() => setPay(null)} />
            </div>
          </Section>
        )}

        {view && (
          <Section title={`${dues ? "Dues" : "Paid"} - ${subtitle}`} className="mt-2">
            <div className="mb-1.5 flex flex-wrap gap-2 text-[11px] font-bold text-[#173b5c]">
              <span className="rounded bg-[#e6f0f7] px-2 py-1">Students: {rows.length}</span>
              <span className={`rounded px-2 py-1 ${dues ? "bg-red-100 text-red-700" : "bg-emerald-100 text-emerald-700"}`}>
                Total {dues ? "Dues" : "Paid"}: {money(sum(rows, amountKey))}
              </span>
            </div>
            {rows.length === 0 ? (
              <p className="py-6 text-center text-sm font-semibold text-slate-500">
                {dues ? "No dues. Everyone has paid up to this month." : "No fee has been received for these filters."}
              </p>
            ) : (
              <div className="space-y-2">
                {grouped.map(([g, list]) => {
                  const t = tableFor(list);
                  return (
                    <div key={g}>
                      <h4 className="mb-1 rounded bg-[#dbe9f4] px-2 py-1 text-[11px] font-bold text-[#173b5c]">{g} ({list.length} students)</h4>
                      <DataTable
                        heads={dues ? [...t.heads, "Action"] : t.heads}
                        rows={[
                          ...t.rows.map((r, i) =>
                            dues
                              ? [...r, <button key="b" type="button" onClick={() => openPay(list[i])} className="rounded border border-emerald-600 bg-emerald-600 px-2 py-0.5 text-[10px] font-extrabold text-white hover:bg-emerald-700">Receive</button>]
                              : r
                          ),
                          [...t.summary.map((c, n) => <b key={n}>{c}</b>), ...(dues ? [""] : [])],
                        ]}
                        maxHeight="300px"
                      />
                    </div>
                  );
                })}
              </div>
            )}
          </Section>
        )}
      </FormShell>
      {preview && <PrintPreview title={preview.title} html={preview.html} pageWidth={794} pageHeight={700} onClose={() => setPreview(null)} />}
    </>
  );
}
