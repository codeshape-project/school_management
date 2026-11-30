import { useEffect, useMemo, useState } from "react";
import { Bus, Search, Printer, RefreshCw, Download } from "lucide-react";
import { transportApi } from "../../api/transportApi";
import { notify } from "../../components/Toast";
import PrintPreview from "../../components/PrintPreview";
import { reportHtml, slipsHtml } from "../../utils/transportPrint";
import {
  FormShell, Section, Field, SelectField, ActionButton, DataTable,
  currentSession, sessionOptions, monthOptions, groupRows, money, optionsOf, downloadCsv,
} from "./transportUi";

const REPORT_TYPES = ["Student", "Expected Collection", "Expected Collection Detail", "Student Allotment Slip"];
const GROUPS = ["Vehicle Wise", "Route Wise", "Class Wise"].map((g) => ({ value: g, label: g }));

const initial = () => ({ session: currentSession(), month: "All", groupwise: "Vehicle Wise", vehicleId: "", search: "" });

const sum = (rows, key) => rows.reduce((t, r) => t + Number(r[key] || 0), 0);

export default function ConveyanceStudent({ onClose }) {
  const [type, setType] = useState("Student");
  const [form, setForm] = useState(initial);
  const [vehicles, setVehicles] = useState([]);
  const [rows, setRows] = useState([]);
  const [shown, setShown] = useState(null); // filters used for the rows on screen
  const [loading, setLoading] = useState(false);
  const [preview, setPreview] = useState(null);

  const set = (k) => (v) => {
    setForm((f) => ({ ...f, [k]: v }));
    setShown(null);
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

  async function show(e) {
    e?.preventDefault();
    setLoading(true);
    try {
      const res = await transportApi.reportStudents({
        session: form.session, month: form.month, vehicleId: form.vehicleId, q: form.search.trim(),
      });
      setRows(res.data || []);
      setShown({ ...form, type });
    } catch (err) {
      setRows([]);
      setShown(null);
      notify.error(err.message);
    } finally {
      setLoading(false);
    }
  }

  const grouped = useMemo(() => groupRows(rows, form.groupwise), [rows, form.groupwise]);
  const monthText = form.month === "All" ? "All Months" : form.month;
  const subtitle = `Session ${form.session} | ${monthText} | ${form.groupwise}`;

  /* ----- the table(s) for the chosen report type, as plain arrays (screen, print and CSV share them) ----- */
  const view = useMemo(() => {
    const cls = (r) => `${r.class_name || "-"} ${r.section || ""}`.trim();
    if (type === "Expected Collection") {
      const body = grouped.map(([g, list]) => [g, list.length, money(sum(list, "amount")), money(sum(list, "concession")), money(sum(list, "payable"))]);
      return [{
        heads: [form.groupwise.replace(" Wise", ""), "Students", "Amount", "Concession", "Expected"],
        rows: body, right: [1, 2, 3, 4],
        summary: ["Total", rows.length, money(sum(rows, "amount")), money(sum(rows, "concession")), money(sum(rows, "payable"))],
      }];
    }
    if (type === "Expected Collection Detail") {
      return grouped.map(([g, list]) => ({
        name: `${g} (${list.length} students)`,
        heads: ["#", "Student", "Adm. No.", "Class", "Route / Stop", "Amount", "Concession", "Expected"],
        rows: list.map((r, i) => [i + 1, r.student_name, r.admission_no || "-", cls(r), `${r.route_name} / ${r.stop_name}`, money(r.amount), money(r.concession), money(r.payable)]),
        right: [5, 6, 7],
        summary: ["", "Total", "", "", "", money(sum(list, "amount")), money(sum(list, "concession")), money(sum(list, "payable"))],
      }));
    }
    return grouped.map(([g, list]) => ({
      name: `${g} (${list.length} students)`,
      heads: ["#", "Student", "Adm. No.", "Class", "Father", "Phone", "Route", "Stop", "Vehicle", "Return Veh.", "Seat"],
      rows: list.map((r, i) => [i + 1, r.student_name, r.admission_no || "-", cls(r), r.father_name || "-", r.phone || "-", r.route_name, r.stop_name, r.vehicle_no, r.return_vehicle_no || r.vehicle_no, r.seat_no || "-"]),
    }));
  }, [type, grouped, rows, form.groupwise]);

  function print() {
    if (type === "Student Allotment Slip") {
      setPreview({ title: "Student Allotment Slips", html: slipsHtml(rows) });
    } else {
      setPreview({ title: type, html: reportHtml({ title: `Conveyance - ${type}`, subtitle, groups: view, footer: `Total students: ${rows.length}` }) });
    }
  }

  function exportCsv() {
    const heads = ["Group", ...view[0].heads];
    const out = [];
    view.forEach((g) => g.rows.forEach((r) => out.push([g.name || "", ...r])));
    downloadCsv(`conveyance-${type.toLowerCase().replace(/\s+/g, "-")}-${form.session.replace(/\s/g, "")}.csv`, heads, out);
  }

  const total = rows.length;

  return (
    <>
      <FormShell
        icon={<Bus size={15} strokeWidth={2.8} />}
        title="Conveyance Student Report"
        onClose={onClose}
        onSubmit={show}
        width="1180px"
        footer={
          <>
            <ActionButton submit green disabled={loading} icon={<Search size={14} />} text={loading ? "Loading..." : "Show Report"} />
            <ActionButton icon={<RefreshCw size={14} />} text="Reset" onClick={() => { setForm(initial()); setRows([]); setShown(null); }} />
            {shown && total > 0 && <ActionButton icon={<Printer size={14} />} text={type === "Student Allotment Slip" ? "Print Slips" : "Print"} onClick={print} />}
            {shown && total > 0 && type !== "Student Allotment Slip" && <ActionButton icon={<Download size={14} />} text="Export CSV" onClick={exportCsv} />}
          </>
        }
      >
        <Section title="Report">
          <div className="mb-2 grid grid-cols-1 gap-x-4 gap-y-1.5 border-b border-[#c3d8e7] pb-2 sm:grid-cols-4">
            {REPORT_TYPES.map((t) => (
              <label key={t} className="flex items-center gap-1.5 text-[11px] font-semibold text-[#173b5c]">
                <input type="radio" name="reportType" checked={type === t} onChange={() => { setType(t); setShown(null); }} className="h-3.5 w-3.5 accent-[#174f7b]" />
                {t}
              </label>
            ))}
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-5">
            <SelectField label="Session" value={form.session} onChange={set("session")} options={sessionOptions()} placeholder="Session" />
            <SelectField label="Month" value={form.month} onChange={set("month")} options={monthOptions(true)} placeholder="Month" />
            <SelectField label="Groupwise" value={form.groupwise} onChange={set("groupwise")} options={GROUPS} placeholder="Group" />
            <SelectField label="Vehicle" value={form.vehicleId} onChange={set("vehicleId")} placeholder="All vehicles" options={optionsOf(vehicles, (v) => v.vehicle_no)} />
            <Field label="Search Student" value={form.search} onChange={set("search")} placeholder="Name, adm. no., class, phone, stop" />
          </div>
        </Section>

        {shown && (
          <Section title={`${shown.type} - ${subtitle}`} className="mt-2">
            <div className="mb-1.5 flex flex-wrap gap-2 text-[11px] font-bold text-[#173b5c]">
              <span className="rounded bg-[#e6f0f7] px-2 py-1">Students: {total}</span>
              {shown.type !== "Student" && shown.type !== "Student Allotment Slip" && (
                <span className="rounded bg-[#e6f0f7] px-2 py-1">Expected: {money(sum(rows, "payable"))}</span>
              )}
            </div>
            {total === 0 ? (
              <p className="py-6 text-center text-sm font-semibold text-slate-500">No allotted students found for these filters.</p>
            ) : (
              <div className="space-y-2">
                {(type === "Student Allotment Slip" ? groupRows(rows, form.groupwise).map(([g, list]) => ({
                  name: `${g} (${list.length} students)`,
                  heads: ["#", "Allotment No.", "Student", "Class", "Route", "Stop", "Vehicle", "Seat"],
                  rows: list.map((r, i) => [i + 1, r.allotment_no, r.student_name, `${r.class_name || "-"} ${r.section || ""}`, r.route_name, r.stop_name, r.vehicle_no, r.seat_no || "-"]),
                })) : view).map((g, i) => (
                  <div key={i}>
                    {g.name && <h4 className="mb-1 rounded bg-[#dbe9f4] px-2 py-1 text-[11px] font-bold text-[#173b5c]">{g.name}</h4>}
                    <DataTable heads={g.heads} rows={g.summary ? [...g.rows, g.summary.map((c, n) => <b key={n}>{c}</b>)] : g.rows} maxHeight="320px" />
                  </div>
                ))}
              </div>
            )}
          </Section>
        )}
      </FormShell>
      {preview && <PrintPreview title={preview.title} html={preview.html} onClose={() => setPreview(null)} />}
    </>
  );
}
