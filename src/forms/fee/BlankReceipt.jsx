import { useEffect, useState } from "react";
import { FileText, Save, Plus, Printer, Search, X } from "lucide-react";
import { saveForm } from "../../api/formApi";
import { feeAccountApi } from "../../api/feeAccountApi";
import { notify } from "../../components/Toast";
import StudentSuggest from "../../components/StudentSuggest";
import FeeReceiptPreview from "../../components/FeeReceiptPreview";
import { feeSlipData } from "../../utils/feeSlip";
import {
  FormShell, Section, Field, SelectField, TextAreaField, ActionButton,
  inputClass, labelClass, useFlash,
} from "../library/libraryUi";
import {
  CLASS_OPTIONS, SECTION_OPTIONS, MODES, NEEDS_REF, REF_LABEL, todayISO, currentSession,
  sessionList, classValue, num, round2, money, isoToDMY,
} from "./feeCommon";

/* =========================================================
   BLANK RECEIPT
   a receipt that is not tied to the fee format: type the fee captions
   and amounts (for a student or for anybody), save, and print the slip
========================================================= */

const CAPTIONS = [
  "Admission Fee", "Registration Fee", "Re-admission Fee", "Tuition Fee", "Annual Charges", "Exam Fee",
  "Computer Fee", "Library Fee", "Sports Fee", "Transport Fee", "Uniform", "Books / Stationery",
  "Certificate Fee", "Late Fine", "Other",
];

const blankStudent = () => ({
  computerId: "", admissionNo: "", name: "", fatherName: "", className: "", section: "", relatedComputerId: "",
});
const blankRows = () => Array.from({ length: 9 }, () => ({ caption: "", amount: "" }));
const options = (list) => list.map((v) => ({ value: v, label: v }));

export default function BlankReceipt({ onClose }) {
  const [date, setDate] = useState(todayISO);
  const [session, setSession] = useState(currentSession);
  const [st, setSt] = useState(blankStudent);
  const [rows, setRows] = useState(blankRows);
  const [payFor, setPayFor] = useState("");
  const [mode, setMode] = useState("");
  const [paymentRef, setPaymentRef] = useState("");
  const [paymentDate, setPaymentDate] = useState("");
  const [bankName, setBankName] = useState("");
  const [depositIn, setDepositIn] = useState("School");
  const [remarks, setRemarks] = useState("");
  const [sendSms, setSendSms] = useState(false);

  const [busy, setBusy] = useState(false);
  const [slip, setSlip] = useState(null);
  const [lastSlip, setLastSlip] = useState(null);
  const [flash, showFlash] = useFlash();

  const [panel, setPanel] = useState({ className: "", section: "", q: "" });
  const [panelRows, setPanelRows] = useState([]);
  const [panelState, setPanelState] = useState("idle");

  const setStudent = (k) => (v) => setSt((s) => ({ ...s, [k]: v }));
  const setRow = (i, k, v) => setRows((cur) => cur.map((r, n) => (n === i ? { ...r, [k]: v } : r)));

  const total = round2(rows.reduce((s, r) => s + num(r.amount), 0));
  const needsRef = mode && mode !== "Cash";

  function pick(s) {
    setSt({
      computerId: s.computerId || "", admissionNo: s.admissionNo || "", name: s.name || "",
      fatherName: s.fatherName || "", className: classValue(s.className), section: s.section || "",
      relatedComputerId: "",
    });
  }

  function reset() {
    setSt(blankStudent());
    setRows(blankRows());
    setPayFor("");
    setMode("");
    setPaymentRef("");
    setPaymentDate("");
    setBankName("");
    setDepositIn("School");
    setRemarks("");
    setSendSms(false);
  }

  async function save(e) {
    e.preventDefault();
    if (busy) return;

    if (!st.name.trim()) return notify.error("Enter the name of the person paying.");

    const filled = rows.filter((r) => r.caption.trim() || num(r.amount) !== 0);
    if (!filled.length) return notify.error("Enter at least one fee caption with its amount.");
    for (const r of filled) {
      if (!r.caption.trim()) return notify.error("A row has an amount but no fee caption.");
      if (!(num(r.amount) > 0)) return notify.error(`${r.caption}: enter a valid amount.`);
    }
    if (!mode) return notify.error("Select the payment mode.");
    if (NEEDS_REF.includes(mode) && !paymentRef.trim()) {
      return notify.error(mode === "Cheque" ? "Enter the cheque number." : "Enter the transaction ID.");
    }

    const items = filled.map((r) => ({ label: r.caption.trim(), amount: round2(num(r.amount)) }));

    setBusy(true);
    try {
      const result = await saveForm("blankReceipt", {
        computerId: st.computerId,
        admissionNo: st.admissionNo,
        date: isoToDMY(date),
        session,
        name: st.name.trim(),
        fatherName: st.fatherName,
        className: st.className,
        section: st.section,
        relatedComputerId: st.relatedComputerId,
        payFor: payFor.trim(),
        depositIn,
        mode,
        paymentMode: mode,
        paymentRef: paymentRef.trim(),
        paymentDate: paymentDate ? isoToDMY(paymentDate) : "",
        bankName: bankName.trim(),
        remarks: remarks.trim(),
        sendSms,
        feeRows: JSON.stringify(items.map((i) => ({ caption: i.label, amount: String(i.amount) }))),
        totalPaidAmt: String(total),
      });

      const data = feeSlipData({
        recNo: result?.data?.record_no || "-",
        recDate: date,
        session,
        name: st.name.trim(),
        admissionNo: st.admissionNo,
        computerId: st.computerId,
        fatherName: st.fatherName,
        className: st.className,
        section: st.section,
        items,
        mode,
        paymentRef: paymentRef.trim(),
        paymentDate,
        bankName: bankName.trim(),
        remarks: remarks.trim(),
      });
      setLastSlip(data);
      setSlip(data);
      showFlash("Saved Successfully");
      reset();
    } catch (err) {
      notify.error(err.message || "Unable to save the blank receipt.");
    } finally {
      setBusy(false);
    }
  }

  /* search panel */
  useEffect(() => {
    if (!panel.q.trim()) return undefined;
    setPanelState("loading");
    const t = setTimeout(() => runPanelSearch(), 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line
  }, [panel.q]);

  async function runPanelSearch() {
    if (!panel.q.trim() && !panel.className && !panel.section) {
      setPanelRows([]);
      setPanelState("hint");
      return;
    }
    setPanelState("loading");
    try {
      const found = await feeAccountApi.students({ q: panel.q.trim(), className: panel.className, section: panel.section, limit: 100 });
      setPanelRows(found);
      setPanelState(found.length ? "done" : "empty");
    } catch (err) {
      setPanelRows([]);
      setPanelState("error");
      notify.error(err.message);
    }
  }

  const suggest = (field, label, placeholder) => (
    <div className="min-w-0">
      <label className={labelClass}>{label}</label>
      <StudentSuggest
        value={st[field]} onChange={(v) => setSt((s) => ({ ...s, [field]: v }))} onPick={pick}
        className={inputClass} placeholder={placeholder}
      />
    </div>
  );

  return (
    <>
      <FormShell
        icon={<FileText size={15} strokeWidth={2.8} />}
        title="Blank Receipt"
        onClose={onClose}
        onSubmit={save}
        flash={flash}
        width="1180px"
        footer={
          <>
            <ActionButton submit green disabled={busy} icon={<Save size={14} />} text={busy ? "Saving..." : "Save"} />
            <ActionButton
              icon={<Printer size={14} />} text="Print"
              onClick={() => (lastSlip ? setSlip(lastSlip) : notify.error("Save a receipt first, then it can be printed here."))}
            />
            <ActionButton icon={<Plus size={14} />} text="New" onClick={reset} />
            <ActionButton icon={<X size={14} />} text="Exit" onClick={onClose} />
          </>
        }
      >
        <Section title="Receipt Details">
          <datalist id="blank-receipt-captions">{CAPTIONS.map((c) => <option key={c} value={c} />)}</datalist>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-5">
            <Field label="Date" type="date" value={date} onChange={setDate} />
            <SelectField label="Session" value={session} onChange={(v) => v && setSession(v)} options={options(sessionList())} placeholder="Session" />
            {suggest("computerId", "Computer ID", "Type computer id")}
            {suggest("admissionNo", "Adm. No.", "Type adm. no.")}
            {suggest("name", "Name *", "Type name")}

            <Field label="Father's Name" value={st.fatherName} onChange={setStudent("fatherName")} />
            <SelectField label="Class" value={st.className} onChange={setStudent("className")} options={options(CLASS_OPTIONS)} placeholder="Class" />
            <SelectField label="Section" value={st.section} onChange={setStudent("section")} options={options(SECTION_OPTIONS)} placeholder="Section" />
            <Field label="Related Computer ID" value={st.relatedComputerId} onChange={setStudent("relatedComputerId")} placeholder="Brother / sister" />
            <Field label="Pay For" value={payFor} onChange={setPayFor} />
          </div>
        </Section>

        <div className="mt-2 grid grid-cols-1 gap-2 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_260px]">
          <Section title="Fees">
            <div className="overflow-x-auto rounded-md border border-[#567b94] bg-[#e3edf5] p-1">
              <div className="min-w-[360px]">
                <div className="grid grid-cols-[30px_1fr_110px] rounded-md border border-[#7698ad] bg-[#c7dce9] text-[10px] font-black text-[#173b5c]">
                  <span className="px-1.5 py-1">#</span>
                  <span className="px-1.5 py-1">Fee Caption</span>
                  <span className="px-1.5 py-1">Amount</span>
                </div>
                <div className="mt-1 max-h-[300px] space-y-1 overflow-y-auto">
                  {rows.map((r, i) => (
                    <div key={i} className="grid grid-cols-[30px_1fr_110px] items-center gap-1 rounded-md border border-[#a2b9c8] bg-[#edf4f8] py-1 pr-1">
                      <span className="text-center text-[10px] font-bold text-[#173b5c]">{i + 1}</span>
                      <input list="blank-receipt-captions" className={inputClass} value={r.caption} onChange={(e) => setRow(i, "caption", e.target.value)} placeholder="Select or type a fee" />
                      <input type="number" min="0" step="0.01" className={inputClass} value={r.amount} onChange={(e) => setRow(i, "amount", e.target.value)} />
                    </div>
                  ))}
                </div>
                <div className="mt-1 flex items-center justify-between gap-2">
                  <ActionButton icon={<Plus size={14} />} text="Add Row" onClick={() => setRows((cur) => [...cur, { caption: "", amount: "" }])} />
                  <div className="rounded-md border border-[#0b2a52] bg-white px-3 py-1 text-[12px] font-black text-[#173b5c]">Total Paid Amt : {money(total)}</div>
                </div>
              </div>
            </div>
          </Section>

          <Section title="Payment">
            <div className="grid grid-cols-2 gap-2">
              <SelectField label="Mode *" value={mode} onChange={setMode} options={options(MODES)} placeholder="Select mode" />
              <SelectField label="Deposit In" value={depositIn} onChange={setDepositIn} options={options(["School", "Bank"])} placeholder="Deposit in" />
            </div>

            {needsRef && (
              <div className="mt-2 grid grid-cols-2 gap-2 rounded-md border border-[#a2b9c8] bg-[#edf4f8] p-2">
                <Field label={`${REF_LABEL[mode] || "Reference"}${NEEDS_REF.includes(mode) ? " *" : ""}`} value={paymentRef} onChange={setPaymentRef} />
                <Field label="Date" type="date" value={paymentDate} onChange={setPaymentDate} />
                <div className="col-span-2"><Field label="Bank Name" value={bankName} onChange={setBankName} /></div>
              </div>
            )}

            <div className="mt-2"><TextAreaField label="Remarks" value={remarks} onChange={setRemarks} rows={3} /></div>
            <label className="mt-2 flex items-center gap-1.5 text-[11px] font-semibold text-[#173b5c]">
              <input type="checkbox" checked={sendSms} onChange={(e) => setSendSms(e.target.checked)} className="h-3.5 w-3.5 accent-[#174f7b]" />
              Send SMS
            </label>
          </Section>

          <Section title="Search Student" tone="b">
            <div className="grid grid-cols-2 gap-2">
              <SelectField label="Class" value={panel.className} onChange={(v) => setPanel((p) => ({ ...p, className: v }))} options={options(CLASS_OPTIONS)} placeholder="All" />
              <SelectField label="Section" value={panel.section} onChange={(v) => setPanel((p) => ({ ...p, section: v }))} options={options(SECTION_OPTIONS)} placeholder="All" />
            </div>
            <div className="mt-2 flex gap-1.5">
              <div className="relative min-w-0 flex-1">
                <Search size={12} className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  value={panel.q} placeholder="Name, computer id, adm. no..." autoComplete="off" className={`${inputClass} pl-7`}
                  onChange={(e) => setPanel((p) => ({ ...p, q: e.target.value }))}
                  onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); runPanelSearch(); } }}
                />
              </div>
              <button type="button" onClick={runPanelSearch} className="h-7 rounded-md border border-[#0b2a52] bg-[#174f7b] px-2.5 text-[10px] font-extrabold text-white hover:bg-[#0b3a5e]">Show</button>
            </div>
            <div className="mt-2 h-[250px] overflow-y-auto rounded-md border border-[#a2b9c8] bg-[#edf4f8] p-1">
              {panelRows.length === 0 ? (
                <p className="px-1 py-1 text-[10px] font-semibold text-[#173b5c]/70">
                  {panelState === "loading" ? "Searching..." : panelState === "empty" ? "No student found." : panelState === "error" ? "Unable to search." : "Type a name or computer id, or choose a class and press Show."}
                </p>
              ) : (
                panelRows.map((s) => (
                  <button type="button" key={s.id} onClick={() => pick(s)} className="mb-1 block w-full rounded-md border border-[#79a9c9] bg-white px-2 py-1 text-left hover:border-[#0b5fa5] hover:bg-[#eef6fb]">
                    <div className="truncate text-[11px] font-bold text-[#173b5c]">{s.name}</div>
                    <div className="truncate text-[9px] text-[#173b5c]/70">{s.computerId || s.admissionNo || "-"} | Class {s.className || "-"} {s.section || ""} | {s.fatherName || "-"}</div>
                  </button>
                ))
              )}
            </div>
          </Section>
        </div>
      </FormShell>

      {slip && <FeeReceiptPreview data={slip} onClose={() => setSlip(null)} />}
    </>
  );
}
