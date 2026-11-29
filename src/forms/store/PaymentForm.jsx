import { useCallback, useEffect, useState } from "react";
import { Wallet, Save, X, Search, Printer, ReceiptText } from "lucide-react";
import { storeApi } from "../../api/storeApi";
import { notify } from "../../components/Toast";
import PrintPreview from "../../components/PrintPreview";
import { buildPurchaseSlipHtml } from "../../utils/purchaseSlip";
import {
  FormShell, Section, Field, SelectField, TextAreaField, ActionButton, DataTable, useFlash, todayISO,
} from "../library/libraryUi";
import { StaffSuggest, StatCard, Chip } from "./storeParts";
import { PAYMENT_MODES, toOpts, fmtDMY, inr } from "./storeUtils";

const blank = () => ({ amount: "", date: todayISO(), mode: "Cash", referenceNo: "", paidBy: "", remarks: "" });

/* =========================================================
   SUPPLIER PAYMENT
   Bills that still have a balance: pick one, enter the amount
   paid now, who gave the payment, and Save.
========================================================= */

export default function PaymentForm({ onClose }) {
  const [q, setQ] = useState("");
  const [bills, setBills] = useState([]);
  const [selected, setSelected] = useState(null); // full purchase (with payments)
  const [form, setForm] = useState(blank);
  const [busy, setBusy] = useState(false);
  const [slipHtml, setSlipHtml] = useState(null);
  const [summary, setSummary] = useState(null);
  const [flash, showFlash] = useFlash();

  const set = (key) => (value) => setForm((f) => ({ ...f, [key]: value }));

  const load = useCallback(async () => {
    try {
      const [b, s] = await Promise.all([storeApi.purchases({ due: 1, q: q.trim(), limit: 100 }), storeApi.summary()]);
      setBills(b.data || []);
      setSummary(s.data);
    } catch (err) {
      notify.error(err.message);
    }
  }, [q]);

  useEffect(() => {
    const t = setTimeout(load, q ? 300 : 0);
    return () => clearTimeout(t);
  }, [load, q]);

  async function choose(i) {
    try {
      const res = await storeApi.purchase(bills[i].id);
      setSelected(res.data);
      setForm({ ...blank(), amount: String(res.data.due) });
    } catch (err) {
      notify.error(err.message);
    }
  }

  async function save(e) {
    e?.preventDefault();
    if (!selected) return notify.error("Select the purchase bill first.");
    const amount = Number(form.amount);
    if (!(amount > 0)) return notify.error("Enter the payment amount.");
    if (amount > selected.due) return notify.error(`Amount cannot be more than the balance due (${inr(selected.due)}).`);
    if (form.date > todayISO()) return notify.error("Payment date cannot be in the future.");

    setBusy(true);
    try {
      const res = await storeApi.addPayment(selected.id, form);
      notify.success(`Payment of Rs. ${inr(amount)} saved for ${selected.purchaseNo}.`);
      showFlash("Payment Saved");
      setSelected(res.data.due > 0 ? res.data : null);
      setForm(res.data.due > 0 ? { ...blank(), amount: String(res.data.due) } : blank());
      await load();
    } catch (err) {
      notify.error(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <FormShell
        icon={<Wallet size={15} strokeWidth={2.8} />}
        title="Supplier Payment - Balance Due"
        onClose={onClose}
        onSubmit={save}
        flash={flash}
        width="1180px"
        footer={
          <>
            <ActionButton icon={<Save size={14} strokeWidth={2.5} />} text={busy ? "Saving..." : "Save Payment"} submit green disabled={busy || !selected} />
            <ActionButton icon={<Printer size={14} strokeWidth={2.5} />} text="Print Slip" disabled={!selected} onClick={() => setSlipHtml(buildPurchaseSlipHtml(selected))} />
            <ActionButton icon={<X size={14} strokeWidth={2.5} />} text="Exit" danger onClick={onClose} />
          </>
        }
      >
        {summary && (
          <div className="mb-2 grid grid-cols-2 gap-2 lg:grid-cols-3">
            <StatCard label="Bills With Balance" value={bills.length} tone="amber" />
            <StatCard label="Total Payment Due" value={`Rs. ${inr(summary.total_due)}`} tone="red" />
            <StatCard label="Purchased This Month" value={`Rs. ${inr(summary.month_amount)}`} tone="green" />
          </div>
        )}

        <Section title="Bills With Balance Due" icon={<Search size={13} />}>
          <div className="mb-2 max-w-md">
            <Field label="Search (supplier / purchase no / bill no)" value={q} onChange={setQ} placeholder="Type to search" />
          </div>
          <DataTable
            maxHeight="230px"
            selectedIndex={bills.findIndex((b) => selected && b.id === selected.id)}
            onRowClick={choose}
            heads={["Purchase No", "Date", "Supplier", "Bill No", "Items", "Total", "Paid", "Balance Due"]}
            rows={bills.map((b) => [
              <b key="n">{b.purchase_no}</b>, fmtDMY(b.purchase_date), b.supplier_name, b.bill_no || "-",
              <span key="i" className="block max-w-[220px] truncate" title={b.items}>{b.items}</span>,
              inr(b.total), inr(b.paid), <b key="d" className="text-red-600">{inr(b.due)}</b>,
            ])}
          />
          <p className="mt-1 text-[9px] font-semibold text-[#173b5c]/70">Click a bill to pay it.</p>
        </Section>

        <Section title="Payment" icon={<ReceiptText size={13} />} className="mt-2">
          {selected ? (
            <>
              <div className="mb-2 flex flex-wrap gap-1.5">
                <Chip tone="gold">{selected.purchaseNo}</Chip>
                <Chip>{selected.supplier.name}</Chip>
                <Chip>Total: Rs. {inr(selected.total)}</Chip>
                <Chip tone="green">Paid: Rs. {inr(selected.paid)}</Chip>
                <Chip tone="red">Balance Due: Rs. {inr(selected.due)}</Chip>
              </div>

              <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
                <Field label="Amount Paid Now (Rs.) *" type="number" min="0" step="0.01" value={form.amount} onChange={set("amount")} />
                <Field label="Payment Date" type="date" max={todayISO()} value={form.date} onChange={set("date")} />
                <SelectField label="Payment Mode" value={form.mode} onChange={set("mode")} options={toOpts(PAYMENT_MODES)} placeholder="Select" />
                <Field label="Cheque / UPI / Ref No" value={form.referenceNo} onChange={set("referenceNo")} />
                <div className="col-span-2">
                  <StaffSuggest label="Payment Given By" value={form.paidBy} onChange={set("paidBy")} search={storeApi.searchStaff} />
                </div>
                <div className="col-span-2">
                  <TextAreaField label="Remarks" value={form.remarks} onChange={set("remarks")} rows={1} />
                </div>
              </div>

              {selected.payments.length > 0 && (
                <div className="mt-2">
                  <DataTable
                    maxHeight="150px"
                    heads={["Date", "Amount", "Mode", "Reference", "Paid By"]}
                    rows={selected.payments.map((p) => [fmtDMY(p.payment_date), inr(p.amount), p.mode || "-", p.ref_no || "-", p.paid_by || "-"])}
                  />
                </div>
              )}
            </>
          ) : (
            <p className="py-4 text-center text-[11px] font-semibold text-[#173b5c]/70">Select a bill above to enter a payment.</p>
          )}
        </Section>
      </FormShell>

      {slipHtml && <PrintPreview title="Purchase Slip" html={slipHtml} pageWidth={794} pageHeight={1123} onClose={() => setSlipHtml(null)} />}
    </>
  );
}
