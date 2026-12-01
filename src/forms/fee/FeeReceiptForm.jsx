import { useEffect, useMemo, useRef, useState } from "react";
import { Receipt, Save, Plus, Printer, Search, X } from "lucide-react";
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
   FEE RECEIPT
   type a name / computer id -> pick the student -> the form and the
   fee dues of the class fill in -> tick the fees being paid (or add
   extra fees with "Add In") -> discount -> mode -> save -> slip
========================================================= */

const blankStudent = () => ({
  id: null, computerId: "", admissionNo: "", name: "", fatherName: "",
  className: "", section: "", rollNo: "", category: "", siblings: "",
});

const options = (list) => list.map((v) => ({ value: v, label: v }));

export default function FeeReceiptForm({ onClose }) {
  const [recDate, setRecDate] = useState(todayISO);
  const [session, setSession] = useState(currentSession);
  const [st, setSt] = useState(blankStudent);

  const [account, setAccount] = useState(null); // fee account of the picked student
  const [loadingAccount, setLoadingAccount] = useState(false);

  const [sel, setSel] = useState({}); // fee line key -> amount being paid (string)
  const [manual, setManual] = useState([]); // extra fees added with "Add In"
  const [payFor, setPayFor] = useState("");
  const [addAmount, setAddAmount] = useState("");

  const [discount, setDiscount] = useState("");
  const [mode, setMode] = useState("");
  const [paymentRef, setPaymentRef] = useState("");
  const [paymentDate, setPaymentDate] = useState("");
  const [bankName, setBankName] = useState("");
  const [depositIn, setDepositIn] = useState("School");
  const [remarks, setRemarks] = useState("");
  const [rememberRemarks, setRememberRemarks] = useState("");
  const [sendSms, setSendSms] = useState(false);

  const [busy, setBusy] = useState(false);
  const [slip, setSlip] = useState(null); // slip window
  const [lastSlip, setLastSlip] = useState(null);
  const [flash, showFlash] = useFlash();

  // search panel
  const [panel, setPanel] = useState({ className: "", section: "", q: "" });
  const [panelRows, setPanelRows] = useState([]);
  const [panelState, setPanelState] = useState("idle");

  const manualId = useRef(0);
  const accountKey = useRef("");
  const accountReq = useRef(0);

  const setStudentField = (k) => (v) => setSt((s) => ({ ...s, [k]: v }));

  /* ---------- load the student's fee account ---------- */
  useEffect(() => {
    if (!st.id) {
      setAccount(null);
      return undefined;
    }
    const key = `${st.id}|${session}|${st.className}`;
    const reset = key !== accountKey.current;
    accountKey.current = key;
    if (reset) setSel({});

    const id = ++accountReq.current;
    setLoadingAccount(true);
    feeAccountApi
      .account({ studentId: st.id, session, className: st.className, asOn: recDate })
      .then((acc) => {
        if (id === accountReq.current) setAccount(acc);
      })
      .catch((err) => {
        if (id === accountReq.current) {
          setAccount(null);
          notify.error(err.message);
        }
      })
      .finally(() => {
        if (id === accountReq.current) setLoadingAccount(false);
      });
    return undefined;
  }, [st.id, st.className, session, recDate]);

  /* ---------- pick a student (from any search box) ---------- */
  function pickStudent(s) {
    setSt({
      id: s.id,
      computerId: s.computerId || "",
      admissionNo: s.admissionNo || "",
      name: s.name || "",
      fatherName: s.fatherName || "",
      className: classValue(s.className),
      section: s.section || "",
      rollNo: s.rollNo || "",
      category: s.category || "",
      siblings: s.siblings || "",
    });
    setSel({});
    setManual([]);
  }

  /* ---------- fee lines ---------- */
  const lines = account?.lines || [];
  const selectedLines = lines.filter((l) => sel[l.key] !== undefined);

  function toggleLine(line, on) {
    setSel((cur) => {
      const next = { ...cur };
      if (on) next[line.key] = String(line.due);
      else delete next[line.key];
      return next;
    });
  }

  // header box: select every fee that is already due, or clear them
  const payable = lines.filter((l) => l.due > 0 && l.dueNow);
  const allDueSelected = payable.length > 0 && payable.every((l) => sel[l.key] !== undefined);
  function toggleAllDue() {
    setSel((cur) => {
      const next = { ...cur };
      payable.forEach((l) => {
        if (allDueSelected) delete next[l.key];
        else if (next[l.key] === undefined) next[l.key] = String(l.due);
      });
      return next;
    });
  }

  function addIn() {
    if (!st.id) return notify.error("Search and select the student first.");
    const label = payFor.trim();
    const amount = num(addAmount);
    if (!label) return notify.error("Enter what the fee is for (Pay For).");
    if (!(amount > 0)) return notify.error("Enter the amount to add.");
    if (manual.some((m) => m.label.toLowerCase() === label.toLowerCase())) {
      return notify.error(`"${label}" is already added.`);
    }
    manualId.current += 1;
    setManual((m) => [...m, { id: manualId.current, label, amount: String(amount) }]);
    setPayFor("");
    setAddAmount("");
  }

  /* ---------- totals ---------- */
  const lineTotal = round2(selectedLines.reduce((s, l) => s + num(sel[l.key]), 0));
  const manualTotal = round2(manual.reduce((s, m) => s + num(m.amount), 0));
  const totalDues = round2(lineTotal + manualTotal);
  const discountValue = round2(num(discount));
  const discountTooBig = discountValue > totalDues;
  const totalPaid = Math.max(round2(totalDues - discountValue), 0);
  const balance = account ? Math.max(round2(account.totals.balance - lineTotal), 0) : 0;

  const paidMonths = useMemo(
    () => [...new Set(selectedLines.map((l) => l.month))].join(", "),
    [selectedLines]
  );

  /* ---------- reset / save / print ---------- */
  function resetPayment() {
    setSel({});
    setManual([]);
    setPayFor("");
    setAddAmount("");
    setDiscount("");
    setMode("");
    setPaymentRef("");
    setPaymentDate("");
    setBankName("");
    setDepositIn("School");
    setRemarks("");
    setSendSms(false);
  }

  function newReceipt() {
    setSt(blankStudent());
    setAccount(null);
    accountKey.current = "";
    resetPayment();
  }

  async function save(e) {
    e.preventDefault();
    if (busy) return;

    if (!st.id) return notify.error("Search and select the student first.");
    if (selectedLines.length + manual.length === 0) return notify.error("Select at least one fee to receive.");

    for (const l of selectedLines) {
      const v = num(sel[l.key]);
      if (!(v > 0)) return notify.error(`${l.label}: enter the amount.`);
      if (v > l.due + 0.001) return notify.error(`${l.label}: amount is more than the due ${money(l.due)}.`);
    }
    if (discountTooBig) return notify.error("Cash discount cannot be more than the total dues amount.");
    if (!mode) return notify.error("Select the payment mode.");
    if (NEEDS_REF.includes(mode) && !paymentRef.trim()) {
      return notify.error(mode === "Cheque" ? "Enter the cheque number." : "Enter the transaction ID.");
    }

    setBusy(true);
    try {
      const result = await feeAccountApi.collect({
        studentId: st.id,
        session,
        recDate: isoToDMY(recDate),
        className: st.className,
        section: st.section,
        rollNo: st.rollNo,
        category: st.category,
        siblings: st.siblings,
        lines: [
          ...selectedLines.map((l) => ({ key: l.key, amount: sel[l.key] })),
          ...manual.map((m) => ({ key: "o:", label: m.label, amount: m.amount })),
        ],
        cashDiscount: discountValue,
        mode,
        paymentRef: paymentRef.trim(),
        paymentDate: paymentDate || "",
        bankName: bankName.trim(),
        depositIn,
        remarks: remarks.trim(),
        rememberRemarks: rememberRemarks.trim(),
        sendSms,
      });

      const slipData = feeSlipData({ recNo: result.receipt.recNo, ...result.receipt.data });
      setLastSlip(slipData);
      setSlip(slipData);
      showFlash("Saved Successfully");
      newReceipt();
    } catch (err) {
      notify.error(err.message);
    } finally {
      setBusy(false);
    }
  }

  function printLast() {
    if (!lastSlip) return notify.error("Save a receipt first, then it can be printed here.");
    setSlip(lastSlip);
  }

  /* ---------- search panel ---------- */
  useEffect(() => {
    const term = panel.q.trim();
    if (!term) return undefined;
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
      const rows = await feeAccountApi.students({
        q: panel.q.trim(), className: panel.className, section: panel.section, limit: 100,
      });
      setPanelRows(rows);
      setPanelState(rows.length ? "done" : "empty");
    } catch (err) {
      setPanelRows([]);
      setPanelState("error");
      notify.error(err.message);
    }
  }

  const needsRef = mode && mode !== "Cash";
  const filters = {};

  /* ---------- render ---------- */
  return (
    <>
      <FormShell
        icon={<Receipt size={15} strokeWidth={2.8} />}
        title="Receipt"
        onClose={onClose}
        onSubmit={save}
        flash={flash}
        width="1180px"
        footer={
          <>
            <ActionButton submit green disabled={busy} icon={<Save size={14} />} text={busy ? "Saving..." : "Save"} />
            <ActionButton icon={<Printer size={14} />} text="Print" onClick={printLast} />
            <ActionButton icon={<Plus size={14} />} text="New" onClick={newReceipt} />
            <ActionButton icon={<X size={14} />} text="Exit" onClick={onClose} />
          </>
        }
      >
        {/* STUDENT */}
        <Section title="Receipt Details">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-5">
            <Field label="Rec. Date" type="date" value={recDate} onChange={setRecDate} />
            <SelectField label="Session" value={session} onChange={(v) => v && setSession(v)} options={options(sessionList())} placeholder="Session" />
            <div className="min-w-0">
              <label className={labelClass}>Computer ID</label>
              <StudentSuggest
                value={st.computerId} onChange={(v) => setSt({ ...blankStudent(), computerId: v })} onPick={pickStudent}
                className={inputClass} placeholder="Type computer id" filters={filters}
              />
            </div>
            <div className="min-w-0">
              <label className={labelClass}>Adm. No.</label>
              <StudentSuggest
                value={st.admissionNo} onChange={(v) => setSt({ ...blankStudent(), admissionNo: v })} onPick={pickStudent}
                className={inputClass} placeholder="Type adm. no." filters={filters}
              />
            </div>
            <div className="min-w-0">
              <label className={labelClass}>Name</label>
              <StudentSuggest
                value={st.name} onChange={(v) => setSt({ ...blankStudent(), name: v })} onPick={pickStudent}
                className={inputClass} placeholder="Type student name" filters={filters}
              />
            </div>

            <Field label="Father's Name" value={st.fatherName} onChange={setStudentField("fatherName")} />
            <SelectField label="Class" value={st.className} onChange={setStudentField("className")} options={options(CLASS_OPTIONS)} placeholder="Class" />
            <SelectField label="Section" value={st.section} onChange={setStudentField("section")} options={options(SECTION_OPTIONS)} placeholder="Section" />
            <Field label="Roll No." value={st.rollNo} onChange={setStudentField("rollNo")} />
            <Field label="Category" value={st.category} onChange={setStudentField("category")} />

            <Field label="Siblings" value={st.siblings} onChange={setStudentField("siblings")} />
            <Field label="Paid Months" value={paidMonths} disabled placeholder="Filled from the fees ticked" />
            <Field label="Pay For" value={payFor} onChange={setPayFor} placeholder="Extra fee, e.g. Late Fine" />
            <Field label="Amount" type="number" min="0" value={addAmount} onChange={setAddAmount} />
            <div className="flex items-end">
              <ActionButton icon={<Plus size={14} />} text="Add In" onClick={addIn} />
            </div>
          </div>
        </Section>

        <div className="mt-2 grid grid-cols-1 gap-2 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)_260px]">
          {/* MONTHS / DUES */}
          <Section title="Months / Dues">
            {!st.id ? (
              <p className="py-10 text-center text-[11px] font-semibold text-[#173b5c]/70">
                Search and select a student to see the fee dues.
              </p>
            ) : loadingAccount && !account ? (
              <p className="py-10 text-center text-[11px] font-semibold text-[#173b5c]/70">Loading fee dues...</p>
            ) : (
              <div className="overflow-x-auto rounded-md border border-[#567b94] bg-[#e3edf5] p-1">
                <div className="min-w-[430px]">
                  {account && !account.hasFormat && (
                    <p className="mb-1 rounded bg-amber-100 px-2 py-1 text-[10px] font-bold text-amber-800">
                      No fee format found for Class {st.className || "-"} ({session}). Make it in Fee Format, or use Add In for the fees.
                    </p>
                  )}

                  <div className="grid grid-cols-[26px_1fr_58px_80px_96px] items-center rounded-md border border-[#7698ad] bg-[#c7dce9] text-[10px] font-black text-[#173b5c]">
                    <label className="flex justify-center py-1" title="Select all fees due till the receipt date">
                      <input type="checkbox" className="h-3.5 w-3.5 accent-[#174f7b]" checked={allDueSelected} disabled={!payable.length} onChange={toggleAllDue} />
                    </label>
                    <span className="px-1.5 py-1">Months</span>
                    <span className="py-1">Status</span>
                    <span className="px-1.5 py-1 text-right">Dues</span>
                    <span className="px-1.5 py-1">Pay</span>
                  </div>

                  <div className="mt-1 max-h-[300px] space-y-1 overflow-y-auto">
                    {lines.map((l) => {
                      const on = sel[l.key] !== undefined;
                      const tooMuch = on && num(sel[l.key]) > l.due + 0.001;
                      return (
                        <div
                          key={l.key}
                          className={`grid grid-cols-[26px_1fr_58px_80px_96px] items-center rounded-md border px-0 py-1 ${
                            on ? "border-[#b8860b] bg-[#f8e8a8]" : "border-[#a2b9c8] bg-[#edf4f8]"
                          } ${l.due <= 0 ? "opacity-60" : ""}`}
                        >
                          <label className="flex justify-center">
                            <input type="checkbox" className="h-3.5 w-3.5 accent-[#174f7b]" checked={on} disabled={l.due <= 0} onChange={(e) => toggleLine(l, e.target.checked)} />
                          </label>
                          <span className="truncate px-1.5 text-[11px] font-bold text-[#173b5c]" title={l.label}>{l.label}</span>
                          <span className={`text-[9px] font-extrabold ${l.status === "Paid" ? "text-emerald-700" : l.status === "Partial" ? "text-amber-700" : l.dueNow ? "text-red-600" : "text-slate-500"}`}>
                            {l.status === "Due" && !l.dueNow ? "Later" : l.status}
                          </span>
                          <span className="px-1.5 text-right text-[11px] font-bold text-slate-800">{money(l.due)}</span>
                          <input
                            type="number" min="0" step="0.01" value={on ? sel[l.key] : ""} disabled={!on}
                            onChange={(e) => setSel((cur) => ({ ...cur, [l.key]: e.target.value }))}
                            className={`${inputClass} mx-1 !h-6 ${tooMuch ? "!border-red-500 !bg-red-50" : ""}`}
                          />
                        </div>
                      );
                    })}

                    {manual.map((m) => (
                      <div key={m.id} className="grid grid-cols-[26px_1fr_58px_80px_96px] items-center rounded-md border border-[#b8860b] bg-[#f8e8a8] py-1">
                        <button type="button" title="Remove" onClick={() => setManual((cur) => cur.filter((x) => x.id !== m.id))} className="flex justify-center text-red-600">
                          <X size={13} />
                        </button>
                        <span className="truncate px-1.5 text-[11px] font-bold text-[#173b5c]" title={m.label}>{m.label}</span>
                        <span className="text-[9px] font-extrabold text-sky-700">Extra</span>
                        <span className="px-1.5 text-right text-[11px] font-bold text-slate-800">-</span>
                        <input
                          type="number" min="0" step="0.01" value={m.amount} className={`${inputClass} mx-1 !h-6`}
                          onChange={(e) => setManual((cur) => cur.map((x) => (x.id === m.id ? { ...x, amount: e.target.value } : x)))}
                        />
                      </div>
                    ))}

                    {lines.length === 0 && manual.length === 0 && (
                      <p className="py-6 text-center text-[11px] font-semibold text-[#173b5c]/70">No fees to show.</p>
                    )}
                  </div>
                </div>
              </div>
            )}
          </Section>

          {/* AMOUNT */}
          <Section title="Amount">
            <div className="grid grid-cols-2 gap-2">
              <Field label="Total Dues Amt" value={money(totalDues)} disabled />
              <div className="min-w-0">
                <label className={labelClass}>Cash Discount</label>
                <input
                  type="number" min="0" step="0.01" value={discount} onChange={(e) => setDiscount(e.target.value)}
                  className={`${inputClass} ${discountTooBig ? "!border-red-500 !bg-red-50" : ""}`}
                />
              </div>
              <Field label="Total Paid Amt" value={money(totalPaid)} disabled />
              <Field label="Balance Amt" value={money(balance)} disabled />
              <SelectField label="Deposit In" value={depositIn} onChange={setDepositIn} options={options(["School", "Bank"])} placeholder="Deposit in" />
              <SelectField label="Mode *" value={mode} onChange={setMode} options={options(MODES)} placeholder="Select mode" />
            </div>
            {discountTooBig && <p className="mt-1 text-[10px] font-bold text-red-600">Discount is more than the total dues amount.</p>}

            {needsRef && (
              <div className="mt-2 grid grid-cols-2 gap-2 rounded-md border border-[#a2b9c8] bg-[#edf4f8] p-2">
                <Field
                  label={`${REF_LABEL[mode] || "Reference"}${NEEDS_REF.includes(mode) ? " *" : ""}`}
                  value={paymentRef} onChange={setPaymentRef}
                />
                <Field label="Date" type="date" value={paymentDate} onChange={setPaymentDate} />
                <div className="col-span-2">
                  <Field label="Bank Name" value={bankName} onChange={setBankName} />
                </div>
              </div>
            )}

            <div className="mt-2">
              <TextAreaField label="Remarks" value={remarks} onChange={setRemarks} rows={2} />
            </div>
            <label className="mt-2 flex items-center gap-1.5 text-[11px] font-semibold text-[#173b5c]">
              <input type="checkbox" checked={sendSms} onChange={(e) => setSendSms(e.target.checked)} className="h-3.5 w-3.5 accent-[#174f7b]" />
              Send SMS
            </label>
          </Section>

          {/* SEARCH STUDENT */}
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
              <button type="button" onClick={runPanelSearch} className="h-7 rounded-md border border-[#0b2a52] bg-[#174f7b] px-2.5 text-[10px] font-extrabold text-white hover:bg-[#0b3a5e]">
                Show
              </button>
            </div>
            <div className="mt-2 h-[250px] overflow-y-auto rounded-md border border-[#a2b9c8] bg-[#edf4f8] p-1">
              {panelRows.length === 0 ? (
                <p className="px-1 py-1 text-[10px] font-semibold text-[#173b5c]/70">
                  {panelState === "loading" ? "Searching..." : panelState === "empty" ? "No student found." : panelState === "error" ? "Unable to search." : "Type a name or computer id, or choose a class and press Show."}
                </p>
              ) : (
                panelRows.map((s) => (
                  <button
                    type="button" key={s.id} onClick={() => pickStudent(s)}
                    className="mb-1 block w-full rounded-md border border-[#79a9c9] bg-white px-2 py-1 text-left hover:border-[#0b5fa5] hover:bg-[#eef6fb]"
                  >
                    <div className="truncate text-[11px] font-bold text-[#173b5c]">{s.name}</div>
                    <div className="truncate text-[9px] text-[#173b5c]/70">
                      {s.computerId || s.admissionNo || "-"} | Class {s.className || "-"} {s.section || ""} | {s.fatherName || "-"}
                    </div>
                  </button>
                ))
              )}
            </div>
            <div className="mt-2">
              <TextAreaField label="Remarks (From Remember)" value={rememberRemarks} onChange={setRememberRemarks} rows={2} />
            </div>
          </Section>
        </div>
      </FormShell>

      {slip && <FeeReceiptPreview data={slip} onClose={() => setSlip(null)} />}
    </>
  );
}
