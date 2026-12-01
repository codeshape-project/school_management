import { useEffect, useRef, useState } from "react";
import { BookOpen, Search, Printer, X } from "lucide-react";
import { feeAccountApi } from "../../api/feeAccountApi";
import { notify } from "../../components/Toast";
import StudentSuggest from "../../components/StudentSuggest";
import FeeReceiptPreview from "../../components/FeeReceiptPreview";
import PrintPreview from "../../components/PrintPreview";
import { feeSlipData } from "../../utils/feeSlip";
import { ledgerHtml } from "../../utils/feeReports";
import {
  FormShell, Section, Field, SelectField, ActionButton, DataTable, inputClass, labelClass,
} from "../library/libraryUi";
import { currentSession, sessionList, todayISO, classValue, money } from "./feeCommon";

/* =========================================================
   STUDENT LEDGER
   search a student -> every fee of the class with what is paid,
   discount and due, plus all receipts (each one can be reprinted)
========================================================= */

const blank = () => ({ id: null, computerId: "", admissionNo: "", name: "", fatherName: "", className: "", section: "", siblings: "" });
const dmy = (v) => (v ? String(v).slice(0, 10).split("-").reverse().join("-") : "-");

const STATUS_TONE = { Paid: "text-emerald-700", Partial: "text-amber-700", Due: "text-red-600" };

export default function FeeStudentLedger({ onClose }) {
  const [session, setSession] = useState(currentSession);
  const [asOn, setAsOn] = useState(todayISO);
  const [st, setSt] = useState(blank);
  const [account, setAccount] = useState(null);
  const [loading, setLoading] = useState(false);
  const [slip, setSlip] = useState(null);
  const [print, setPrint] = useState("");
  const req = useRef(0);

  async function load(student = st, ses = session, date = asOn) {
    if (!student.id) return;
    const id = ++req.current;
    setLoading(true);
    try {
      const acc = await feeAccountApi.account({ studentId: student.id, session: ses, asOn: date });
      if (id === req.current) setAccount(acc);
    } catch (err) {
      if (id === req.current) {
        setAccount(null);
        notify.error(err.message);
      }
    } finally {
      if (id === req.current) setLoading(false);
    }
  }

  // session / date changed while a student is open
  useEffect(() => {
    if (st.id) load(st, session, asOn);
    // eslint-disable-next-line
  }, [session, asOn]);

  function pick(s) {
    const next = {
      id: s.id, computerId: s.computerId || "", admissionNo: s.admissionNo || "", name: s.name || "",
      fatherName: s.fatherName || "", className: classValue(s.className), section: s.section || "", siblings: s.siblings || "",
    };
    setSt(next);
    setAccount(null);
    load(next);
  }

  function reprint(r) {
    const stu = r.student || {};
    const months = [...new Set((r.items || []).map((i) => i.month).filter(Boolean))].join(", ");
    setSlip(
      feeSlipData({
        recNo: r.recNo, recDate: r.date, session: stu.session || session,
        name: stu.name || st.name, admissionNo: stu.admissionNo || st.admissionNo, computerId: stu.computerId || st.computerId,
        fatherName: stu.fatherName || st.fatherName, className: stu.className || st.className, section: stu.section || st.section,
        rollNo: stu.rollNo, category: stu.category, items: r.items, paidMonths: r.paidMonths || months,
        mode: r.mode, paymentRef: r.reference, paymentDate: r.paymentDate, bankName: r.bankName,
        remarks: r.remarks, balanceAmt: r.balanceAmt,
      })
    );
  }

  const t = account?.totals;
  const receipts = account ? [...account.receipts, ...account.legacyReceipts].sort((a, b) => String(a.date).localeCompare(String(b.date))) : [];
  const suggest = (field, label, placeholder) => (
    <div className="min-w-0">
      <label className={labelClass}>{label}</label>
      <StudentSuggest
        value={st[field]} onChange={(v) => { setSt({ ...blank(), [field]: v }); setAccount(null); }}
        onPick={pick} className={inputClass} placeholder={placeholder}
      />
    </div>
  );

  return (
    <>
      <FormShell
        icon={<BookOpen size={15} strokeWidth={2.8} />}
        title="Student Ledger"
        onClose={onClose}
        onSubmit={(e) => { e.preventDefault(); load(); }}
        width="1180px"
        footer={
          <>
            <ActionButton submit green disabled={!st.id || loading} icon={<Search size={14} />} text={loading ? "Loading..." : "Show Ledger"} />
            {/* <ActionButton icon={<Printer size={14} />} text="Print Ledger" disabled={!account} onClick={() => setPrint(ledgerHtml(account))} /> */}
            <ActionButton icon={<X size={14} />} text="Exit" onClick={onClose} />
          </>
        }
      >
        <Section title="Student">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-5">
            <SelectField label="Session" value={session} onChange={(v) => v && setSession(v)} options={sessionList().map((s) => ({ value: s, label: s }))} placeholder="Session" />
            <Field label="As On Date" type="date" value={asOn} onChange={(v) => v && setAsOn(v)} />
            {suggest("computerId", "Computer ID", "Type computer id")}
            {suggest("admissionNo", "Adm. No.", "Type adm. no.")}
            {suggest("name", "Name", "Type student name")}
            <Field label="Father's Name" value={st.fatherName} disabled />
            <Field label="Class" value={st.className ? `${st.className}` : ""} disabled />
            <Field label="Section" value={st.section} disabled />
            <Field label="Siblings" value={st.siblings} disabled />
          </div>
        </Section>

        {!st.id && (
          <p className="mt-6 text-center text-sm font-semibold text-[#173b5c]/70">
            Type a name or computer ID above and pick the student to see the ledger.
          </p>
        )}

        {st.id && !account && loading && <p className="mt-6 text-center text-sm font-semibold text-[#173b5c]/70">Loading ledger...</p>}

        {account && (
          <>
            <Section title="Summary" className="mt-2">
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
                <Field label="Expected Due" value={money(t.expected)} disabled />
                <Field label="Total Paid" value={money(t.paid)} disabled />
                <Field label="Total Discount" value={money(t.discount)} disabled />
                <Field label={`Due Till ${dmy(account.asOn)}`} value={money(t.balanceNow)} disabled />
                <Field label="Session Balance" value={money(t.balance)} disabled />
                <Field label="Earlier Receipts (old)" value={money(t.legacyPaid)} disabled />
              </div>
              {!account.hasFormat && (
                <p className="mt-2 rounded bg-amber-100 px-2 py-1 text-[10px] font-bold text-amber-800">
                  No fee format found for Class {account.className || "-"} ({account.session}). Make it in Fee Format to see the fee-wise dues.
                </p>
              )}
            </Section>

            <Section title="Ledger Details" className="mt-2">
              <DataTable
                heads={["Fee / Month", "Fee Amount", "Paid", "Discount", "Due", "Status"]}
                rows={[
                  ...account.lines.map((l) => [
                    l.label, money(l.amount), money(l.paid), money(l.discount), <b key="d">{money(l.due)}</b>,
                    <span key="s" className={`font-extrabold ${STATUS_TONE[l.status] || ""}`}>{l.status === "Due" && !l.dueNow ? "Later" : l.status}</span>,
                  ]),
                  ...account.others.map((o) => [`${o.label} (extra)`, "-", money(o.paid), money(o.discount), "-", <span key="s" className="font-extrabold text-sky-700">Paid</span>]),
                  [<b key="a">Total</b>, <b key="b">{money(t.expected)}</b>, <b key="c">{money(t.cleared)}</b>, <b key="d">{money(t.discount)}</b>, <b key="e">{money(t.due)}</b>, ""],
                ]}
                maxHeight="280px"
                empty="No fees to show."
              />
            </Section>

            <Section title="Receipts" className="mt-2">
              <DataTable
                heads={["Date", "Receipt No.", "Paid For", "Mode", "Reference", "Discount", "Paid", ""]}
                rows={receipts.map((r) => [
                  dmy(r.date), r.legacy ? `${r.recNo} (old)` : r.recNo, r.payFor || "-", r.mode || "-", r.reference || "-",
                  money(r.discount), <b key="p">{money(r.paid)}</b>,
                  r.legacy ? "" : (
                    <button key="b" type="button" title="Print slip" onClick={() => reprint(r)} className="rounded border border-[#5685a6] bg-[#e4eef6] px-1.5 py-0.5">
                      <Printer size={12} />
                    </button>
                  ),
                ])}
                maxHeight="220px"
                empty="No receipts for this session."
              />
            </Section>
          </>
        )}
      </FormShell>

      {slip && <FeeReceiptPreview data={slip} onClose={() => setSlip(null)} />}
      {print && <PrintPreview title="Student Ledger" html={print} pageWidth={794} pageHeight={900} onClose={() => setPrint("")} />}
    </>
  );
}
