import { useState } from "react";
import { AlertCircle, Search, Printer, Download, X } from "lucide-react";
import { feeAccountApi } from "../../api/feeAccountApi";
import { notify } from "../../components/Toast";
import StudentSuggest from "../../components/StudentSuggest";
import PrintPreview from "../../components/FeePrintPreview";
import { duesHtml, ledgerHtml } from "../../utils/feeReports";
import {
  FormShell, Section, Field, SelectField, ActionButton, DataTable, inputClass, labelClass,
} from "../library/libraryUi";
import { CLASS_OPTIONS, SECTION_OPTIONS, currentSession, sessionList, todayISO, money } from "./feeCommon";

/* =========================================================
   FEE DUES
   - type a student -> that student's dues month by month
   - or choose class / section -> every student with dues
========================================================= */

const options = (list) => list.map((v) => ({ value: v, label: v }));
const dmy = (v) => (v ? String(v).slice(0, 10).split("-").reverse().join("-") : "-");

function downloadCsv(filename, heads, rows) {
  const cell = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const text = [heads, ...rows].map((r) => r.map(cell).join(",")).join("\r\n");
  const url = URL.createObjectURL(new Blob(["\ufeff" + text], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export default function FeeDues({ onClose }) {
  const [f, setF] = useState({ session: currentSession(), className: "", section: "", asOn: todayISO(), q: "", all: false });
  const [rows, setRows] = useState(null); // null = nothing shown yet
  const [loading, setLoading] = useState(false);
  const [account, setAccount] = useState(null); // one student's dues
  const [print, setPrint] = useState("");

  const set = (k) => (v) => setF((x) => ({ ...x, [k]: v }));

  async function show(e) {
    e?.preventDefault();
    setLoading(true);
    setAccount(null);
    try {
      const res = await feeAccountApi.dues({
        session: f.session, className: f.className, section: f.section, asOn: f.asOn, q: f.q.trim(),
        onlyDue: f.all ? "false" : "true",
      });
      setRows(res);
    } catch (err) {
      setRows(null);
      notify.error(err.message);
    } finally {
      setLoading(false);
    }
  }

  async function openStudent(studentId) {
    try {
      setAccount(await feeAccountApi.account({ studentId, session: f.session, asOn: f.asOn }));
    } catch (err) {
      notify.error(err.message);
    }
  }

  const subtitle = `Session ${f.session} | As on ${dmy(f.asOn)}${f.className ? ` | Class ${f.className}` : ""}${f.section ? ` | Section ${f.section}` : ""}`;
  const totalNow = (rows || []).reduce((s, r) => s + Number(r.balanceNow || 0), 0);
  const totalFull = (rows || []).reduce((s, r) => s + Number(r.due || 0), 0);

  return (
    <>
      <FormShell
        icon={<AlertCircle size={15} strokeWidth={2.8} />}
        title="Fee Dues"
        onClose={onClose}
        onSubmit={show}
        width="1180px"
        footer={
          <>
            <ActionButton submit green disabled={loading} icon={<Search size={14} />} text={loading ? "Loading..." : "Show Dues"} />
            {rows && rows.length > 0 && <ActionButton icon={<Printer size={14} />} text="Print" onClick={() => setPrint(duesHtml({ rows, subtitle }))} />}
            {rows && rows.length > 0 && (
              <ActionButton
                icon={<Download size={14} />} text="Export CSV"
                onClick={() =>
                  downloadCsv("fee-dues.csv",
                    ["Student", "Adm. No.", "Class", "Section", "Father", "Phone", "Months Due", "Due Till Date", "Session Balance"],
                    rows.map((r) => [r.name, r.admissionNo, r.className, r.section, r.fatherName, r.phone, (r.monthsDue || []).join(", "), r.balanceNow, r.due]))
                }
              />
            )}
            <ActionButton icon={<X size={14} />} text="Exit" onClick={onClose} />
          </>
        }
      >
        <Section title="Find Dues">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-6">
            <SelectField label="Session" value={f.session} onChange={(v) => v && set("session")(v)} options={options(sessionList())} placeholder="Session" />
            <SelectField label="Class" value={f.className} onChange={set("className")} options={options(CLASS_OPTIONS)} placeholder="All classes" />
            <SelectField label="Section" value={f.section} onChange={set("section")} options={options(SECTION_OPTIONS)} placeholder="All sections" />
            <Field label="Dues As On" type="date" value={f.asOn} onChange={(v) => v && set("asOn")(v)} />
            <div className="min-w-0 sm:col-span-2">
              <label className={labelClass}>Student (name / computer id)</label>
              <StudentSuggest
                value={f.q} onChange={set("q")} className={inputClass} placeholder="Type to find one student"
                onPick={(s) => { setF((x) => ({ ...x, q: s.name })); setRows(null); openStudent(s.id); }}
              />
            </div>
          </div>
          <label className="mt-2 flex items-center gap-1.5 text-[11px] font-semibold text-[#173b5c]">
            <input type="checkbox" checked={f.all} onChange={(e) => set("all")(e.target.checked)} className="h-3.5 w-3.5 accent-[#174f7b]" />
            Also list students who have no dues
          </label>
        </Section>

        {account && (
          <Section title={`Dues of ${account.student.name} - ${account.session}`} className="mt-2">
            <div className="mb-1.5 flex flex-wrap gap-2 text-[11px] font-bold text-[#173b5c]">
              <span className="rounded bg-[#e6f0f7] px-2 py-1">Class {account.className || "-"} {account.student.section}</span>
              <span className="rounded bg-red-100 px-2 py-1 text-red-700">Due till {dmy(account.asOn)}: {money(account.totals.balanceNow)}</span>
              <span className="rounded bg-[#e6f0f7] px-2 py-1">Session balance: {money(account.totals.balance)}</span>
              <button type="button" onClick={() => setPrint(ledgerHtml(account))} className="rounded border border-[#5685a6] bg-[#e4eef6] px-2 py-1">Print ledger</button>
            </div>
            {!account.hasFormat && (
              <p className="mb-1.5 rounded bg-amber-100 px-2 py-1 text-[10px] font-bold text-amber-800">
                No fee format found for this class and session, so dues cannot be worked out.
              </p>
            )}
            <DataTable
              heads={["Fee / Month", "Fee Amount", "Paid", "Due", "Status"]}
              rows={account.lines.map((l) => [
                l.label, money(l.amount), money(l.paid), <b key="d">{money(l.due)}</b>,
                <span key="s" className={`font-extrabold ${l.status === "Paid" ? "text-emerald-700" : l.status === "Partial" ? "text-amber-700" : l.dueNow ? "text-red-600" : "text-slate-500"}`}>
                  {l.status === "Due" && !l.dueNow ? "Later" : l.status}
                </span>,
              ])}
              maxHeight="260px"
              empty="No fees to show."
            />
          </Section>
        )}

        {rows && (
          <Section title={`Students with ${f.all ? "fee status" : "dues"} - ${subtitle}`} className="mt-2">
            <div className="mb-1.5 flex flex-wrap gap-2 text-[11px] font-bold text-[#173b5c]">
              <span className="rounded bg-[#e6f0f7] px-2 py-1">Students: {rows.length}</span>
              <span className="rounded bg-red-100 px-2 py-1 text-red-700">Due till date: {money(totalNow)}</span>
              <span className="rounded bg-[#e6f0f7] px-2 py-1">Session balance: {money(totalFull)}</span>
            </div>
            <DataTable
              heads={["#", "Student", "Adm. No.", "Class", "Father", "Phone", "Months Due", "Due Till Date", "Session Balance"]}
              rows={rows.map((r, i) => [
                i + 1, r.name, r.admissionNo || "-", `${r.className || "-"} ${r.section || ""}`.trim(), r.fatherName || "-", r.phone || "-",
                r.hasFormat ? (r.monthsDue || []).join(", ") || "-" : "No fee format",
                <b key="n">{money(r.balanceNow)}</b>, money(r.due),
              ])}
              onRowClick={(i) => openStudent(rows[i].studentId)}
              maxHeight="340px"
              empty={f.all ? "No students found." : "No dues. Everyone has paid up to this date."}
            />
            <p className="mt-1 text-[10px] text-[#173b5c]/70">Click a student to see the month-wise dues.</p>
          </Section>
        )}
      </FormShell>
      {print && <PrintPreview title="Fee Dues" html={print} pageWidth={794} pageHeight={900} onClose={() => setPrint("")} />}
    </>
  );
}
