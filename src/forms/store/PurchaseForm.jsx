import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ShoppingCart, Save, Plus, X, Store, Users, Package, Wallet, ClipboardList, Trash2, Printer,
} from "lucide-react";
import { storeApi } from "../../api/storeApi";
import { notify } from "../../components/Toast";
import PrintPreview from "../../components/PrintPreview";
import { buildPurchaseSlipHtml } from "../../utils/purchaseSlip";
import {
  FormShell, Section, Field, SelectField, TextAreaField, ActionButton, DataTable,
  useFlash, todayISO, inputClass, labelClass,
} from "../library/libraryUi";
import { Suggest, StaffSuggest, Chip } from "./storeParts";
import { CATEGORIES, UNITS, PAYMENT_MODES, toOpts, fmtDMY, inr, plain, r2 } from "./storeUtils";

let rowSeed = 0;
const newRow = () => ({ id: ++rowSeed, text: "", item: null, category: "", unit: "", qty: "", rate: "" });

const blank = () => ({
  date: todayISO(), supplierName: "", supplierPhone: "", supplierGstin: "", supplierAddress: "",
  billNo: "", orderedBy: "", receivedBy: "", receivedDate: todayISO(), paidBy: "",
  paymentMode: "Cash", referenceNo: "", discount: "", tax: "", otherCharges: "", paidAmount: "", remarks: "",
});

const STATUS_TONE = {
  Paid: "bg-emerald-100 text-emerald-700",
  "Partly Paid": "bg-amber-100 text-amber-700",
  Unpaid: "bg-rose-100 text-rose-700",
};

/* =========================================================
   PURCHASE

   1. who the school bought from (supplier), who ordered it,
      who received it, who gave the payment
   2. what was bought: type the item name - an item already in
      the store fills its unit, category and last rate
   3. amounts + payment (paid now / balance due)
   4. Save  ->  the stock of every item INCREASES and the
      purchase slip opens (half A4) ready to print
========================================================= */

export default function PurchaseForm({ onClose }) {
  const [form, setForm] = useState(blank);
  const [rows, setRows] = useState(() => [newRow()]);
  const [suppliers, setSuppliers] = useState([]);
  const [items, setItems] = useState([]);
  const [recent, setRecent] = useState([]);
  const [busy, setBusy] = useState(false);
  const [slipHtml, setSlipHtml] = useState(null);
  const [flash, showFlash] = useFlash();

  const set = (key) => (value) => setForm((f) => ({ ...f, [key]: value }));

  const load = useCallback(async () => {
    try {
      const [s, i, r] = await Promise.all([
        storeApi.suppliers(),
        storeApi.items({ status: "all" }),
        storeApi.purchases({ limit: 15 }),
      ]);
      setSuppliers(s.data || []);
      setItems(i.data || []);
      setRecent(r.data || []);
    } catch (err) {
      notify.error(err.message);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  /* ---------- supplier ---------- */
  const supplierMatches = useMemo(() => {
    const t = form.supplierName.trim().toLowerCase();
    const list = t ? suppliers.filter((s) => s.name.toLowerCase().includes(t)) : suppliers;
    return list.slice(0, 8);
  }, [form.supplierName, suppliers]);

  const knownSupplier = useMemo(
    () => suppliers.find((s) => s.name.toLowerCase() === form.supplierName.trim().toLowerCase()) || null,
    [suppliers, form.supplierName]
  );

  function pickSupplier(s) {
    setForm((f) => ({
      ...f,
      supplierName: s.name,
      supplierPhone: s.phone || "",
      supplierAddress: s.address || "",
      supplierGstin: s.gstin || "",
    }));
  }

  /* ---------- item rows ---------- */
  const updateRow = (id, patch) => setRows((list) => list.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  const removeRow = (id) => setRows((list) => (list.length > 1 ? list.filter((r) => r.id !== id) : [newRow()]));

  /* ---------- amounts (the server calculates them again) ---------- */
  const amounts = useMemo(() => {
    const lines = rows.map((r) => r2((Number(r.qty) || 0) * r2(Number(r.rate) || 0)));
    const subtotal = r2(lines.reduce((t, v) => t + v, 0));
    const total = r2(subtotal - (Number(form.discount) || 0) + (Number(form.tax) || 0) + (Number(form.otherCharges) || 0));
    const paid = r2(Number(form.paidAmount) || 0);
    return { lines, subtotal, total, paid, due: r2(total - paid) };
  }, [rows, form.discount, form.tax, form.otherCharges, form.paidAmount]);

  function reset() {
    setForm(blank());
    setRows([newRow()]);
  }

  /* ---------- save ---------- */
  async function save(e) {
    e?.preventDefault();
    if (!form.supplierName.trim()) return notify.error("Enter the supplier name (from whom the items were bought).");
    if (form.date > todayISO()) return notify.error("Purchase date cannot be in the future.");

    const filled = rows.filter((r) => r.text.trim() || r.qty || r.rate);
    if (!filled.length) return notify.error("Add at least one item.");
    for (const [i, r] of filled.entries()) {
      const n = i + 1;
      if (!r.text.trim()) return notify.error(`Item row ${n}: enter the item name.`);
      if (!(Number(r.qty) > 0)) return notify.error(`Item row ${n}: enter the quantity.`);
      if (!(Number(r.rate) >= 0) || r.rate === "") return notify.error(`Item row ${n}: enter the rate.`);
    }
    if (amounts.total < 0) return notify.error("Discount cannot be more than the bill amount.");
    if (amounts.paid > amounts.total) return notify.error("Paid amount cannot be more than the total amount.");
    if (amounts.paid > 0 && !form.paymentMode) return notify.error("Select the payment mode.");

    setBusy(true);
    try {
      const res = await storeApi.createPurchase({
        ...form,
        items: filled.map((r) => ({
          name: r.text.trim(), category: r.category, unit: r.unit, quantity: r.qty, rate: r.rate,
        })),
      });
      notify.success(`Purchase ${res.data.purchaseNo} saved. Stock increased.`);
      showFlash("Saved Successfully");
      setSlipHtml(buildPurchaseSlipHtml(res.data)); // open the slip straight away
      reset();
      await load();
    } catch (err) {
      notify.error(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function printSlip(p) {
    try {
      const res = await storeApi.purchase(p.id);
      setSlipHtml(buildPurchaseSlipHtml(res.data));
    } catch (err) {
      notify.error(err.message);
    }
  }

  async function cancel(p) {
    if (!window.confirm(`Cancel purchase ${p.purchase_no}? The stock it added will be reduced again.`)) return;
    try {
      const res = await storeApi.cancelPurchase(p.id);
      notify.success(res.message);
      if (res.data.paid > 0) {
        notify.info(`Payments of Rs. ${inr(res.data.paid)} were recorded for this bill - settle the refund with the supplier.`);
      }
      await load();
    } catch (err) {
      notify.error(err.message);
    }
  }

  return (
    <>
      <FormShell
        icon={<ShoppingCart size={15} strokeWidth={2.8} />}
        title="Purchase - Items Bought By The School"
        onClose={onClose}
        onSubmit={save}
        flash={flash}
        width="1180px"
        footer={
          <>
            <ActionButton icon={<Plus size={14} strokeWidth={2.5} />} text="New" onClick={reset} />
            <ActionButton icon={<Save size={14} strokeWidth={2.5} />} text={busy ? "Saving..." : "Save & Print Slip"} submit green disabled={busy} />
            <ActionButton icon={<X size={14} strokeWidth={2.5} />} text="Exit" danger onClick={onClose} />
          </>
        }
      >
        {/* ---------------- supplier ---------------- */}
        <Section title="Supplier - Bought From" icon={<Store size={13} />}>
          <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
            <div className="col-span-2">
              <Suggest
                label="Supplier / Shop Name *"
                value={form.supplierName}
                onChange={set("supplierName")}
                items={supplierMatches}
                getKey={(s) => s.id}
                onPick={pickSupplier}
                placeholder="Type the name - earlier suppliers fill automatically"
                renderItem={(s) => (
                  <span>
                    <b>{s.name}</b> · {s.phone || "-"}
                    {s.due > 0 && <span className="ml-1 font-bold text-red-600">Due Rs. {inr(s.due)}</span>}
                  </span>
                )}
              />
            </div>
            <Field label="Date *" type="date" max={todayISO()} value={form.date} onChange={set("date")} />
            <Field label="Bill / Invoice No" value={form.billNo} onChange={set("billNo")} placeholder="Supplier bill number" />
            <Field label="Supplier Phone" value={form.supplierPhone} onChange={set("supplierPhone")} />
            <Field label="GSTIN (optional)" value={form.supplierGstin} onChange={set("supplierGstin")} />
            <div className="col-span-2">
              <Field label="Supplier Address" value={form.supplierAddress} onChange={set("supplierAddress")} />
            </div>
          </div>
          {knownSupplier && (
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              <Chip tone="green">Existing supplier</Chip>
              {knownSupplier.due > 0 && <Chip tone="red">Earlier balance due: Rs. {inr(knownSupplier.due)}</Chip>}
            </div>
          )}
        </Section>

        {/* ---------------- people ---------------- */}
        <Section title="Order, Receive And Payment (Who)" icon={<Users size={13} />} className="mt-2">
          <div className="grid grid-cols-1 gap-2 md:grid-cols-4">
            <StaffSuggest label="Ordered By" value={form.orderedBy} onChange={set("orderedBy")} search={storeApi.searchStaff} />
            <StaffSuggest label="Received By" value={form.receivedBy} onChange={set("receivedBy")} search={storeApi.searchStaff} />
            <Field label="Received Date" type="date" max={todayISO()} value={form.receivedDate} onChange={set("receivedDate")} />
            <StaffSuggest label="Payment Given By" value={form.paidBy} onChange={set("paidBy")} search={storeApi.searchStaff} />
          </div>
        </Section>

        {/* ---------------- items ---------------- */}
        <Section title="Items Purchased (stock increases on Save)" icon={<Package size={13} />} className="mt-2">
          <div className="space-y-2">
            {rows.map((r, i) => (
              <ItemRow
                key={r.id}
                index={i + 1}
                row={r}
                items={items}
                amount={amounts.lines[i]}
                onChange={(patch) => updateRow(r.id, patch)}
                onRemove={() => removeRow(r.id)}
              />
            ))}
          </div>
          <div className="mt-2">
            <ActionButton icon={<Plus size={14} strokeWidth={2.5} />} text="Add Another Item" onClick={() => setRows((l) => [...l, newRow()])} />
          </div>
        </Section>

        {/* ---------------- amounts + payment ---------------- */}
        <Section title="Bill Amount And Payment" icon={<Wallet size={13} />} className="mt-2">
          <div className="grid grid-cols-2 gap-2 md:grid-cols-4 xl:grid-cols-6">
            <Field label="Discount (Rs.)" type="number" min="0" step="0.01" value={form.discount} onChange={set("discount")} />
            <Field label="GST / Tax (Rs.)" type="number" min="0" step="0.01" value={form.tax} onChange={set("tax")} />
            <Field label="Other Charges (Rs.)" type="number" min="0" step="0.01" value={form.otherCharges} onChange={set("otherCharges")} placeholder="Freight etc." />
            <Field label="Sub Total" value={inr(amounts.subtotal)} disabled />
            <Field label="Total Amount" value={inr(amounts.total)} disabled />
            <div>
              <label className={labelClass}>Paid Now (Rs.)</label>
              <div className="flex gap-1">
                <input type="number" min="0" step="0.01" value={form.paidAmount} onChange={(e) => set("paidAmount")(e.target.value)} className={inputClass} />
                <button
                  type="button"
                  title="Pay the full amount"
                  onClick={() => set("paidAmount")(String(amounts.total))}
                  className="h-7 shrink-0 rounded-md border border-emerald-500 bg-emerald-50 px-2 text-[10px] font-extrabold text-emerald-700 hover:bg-emerald-600 hover:text-white"
                >
                  Full
                </button>
              </div>
            </div>
            <SelectField label="Payment Mode" value={form.paymentMode} onChange={set("paymentMode")} options={toOpts(PAYMENT_MODES)} placeholder="Select" />
            <Field label="Cheque / UPI / Ref No" value={form.referenceNo} onChange={set("referenceNo")} />
            <Field label="Balance Due" value={inr(Math.max(amounts.due, 0))} disabled />
            <div className="col-span-2 md:col-span-4 xl:col-span-3">
              <TextAreaField label="Remarks" value={form.remarks} onChange={set("remarks")} placeholder="Optional" rows={1} />
            </div>
          </div>
        </Section>

        {/* ---------------- recent ---------------- */}
        <Section title="Recent Purchases" icon={<ClipboardList size={13} />} className="mt-2">
          <DataTable
            maxHeight="230px"
            heads={["Purchase No", "Date", "Supplier", "Bill No", "Items", "Total", "Paid", "Due", "Status", "Action"]}
            rows={recent.map((p) => [
              <b key="n">{p.purchase_no}</b>,
              fmtDMY(p.purchase_date),
              p.supplier_name,
              p.bill_no || "-",
              <span key="i" className="block max-w-[200px] truncate" title={p.items}>{p.items}</span>,
              inr(p.total),
              inr(p.paid),
              <b key="d" className={p.due > 0 ? "text-red-600" : ""}>{inr(p.due)}</b>,
              p.status === "cancelled" ? (
                <span key="s" className="rounded bg-slate-200 px-1.5 py-0.5 text-[10px] font-bold text-slate-600">Cancelled</span>
              ) : (
                <span key="s" className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${STATUS_TONE[p.payStatus]}`}>{p.payStatus}</span>
              ),
              <span key="a" className="flex gap-1">
                <button type="button" title="Print slip" onClick={() => printSlip(p)} className="flex h-6 w-6 items-center justify-center rounded border border-[#5685a6] bg-[#e4eef6] text-[#153b5a] hover:bg-[#0b5fa5] hover:text-white">
                  <Printer size={12} />
                </button>
                {p.status === "active" && (
                  <button type="button" title="Cancel purchase" onClick={() => cancel(p)} className="flex h-6 w-6 items-center justify-center rounded border border-red-300 bg-red-50 text-red-600 hover:bg-red-600 hover:text-white">
                    <Trash2 size={12} />
                  </button>
                )}
              </span>,
            ])}
          />
        </Section>
      </FormShell>

      {slipHtml && (
        <PrintPreview title="Purchase Slip" html={slipHtml} pageWidth={794} pageHeight={1123} onClose={() => setSlipHtml(null)} />
      )}
    </>
  );
}

/* ---------------------------------------------------------
   one item row: name | category | qty | unit | rate | amount
--------------------------------------------------------- */
function ItemRow({ index, row, items, amount, onChange, onRemove }) {
  const matches = useMemo(() => {
    const t = row.text.trim().toLowerCase();
    const list = t ? items.filter((i) => `${i.name} ${i.item_no} ${i.category || ""}`.toLowerCase().includes(t)) : items;
    return list.slice(0, 8);
  }, [row.text, items]);

  function pick(i) {
    onChange({
      text: i.name, item: i, category: i.category || row.category, unit: i.unit || row.unit,
      rate: row.rate || (i.last_rate != null ? String(i.last_rate) : ""),
    });
  }

  return (
    <div className="grid grid-cols-2 items-end gap-2 rounded-md border border-[#7ca7c2] bg-[#e9f2f8] p-1.5 md:grid-cols-[28px_minmax(0,2.2fr)_minmax(0,1.3fr)_80px_100px_100px_100px_32px]">
      <span className="hidden pb-1.5 text-center text-[11px] font-black text-[#163d5c] md:block">{index}</span>

      <div className="col-span-2 md:col-span-1">
        <Suggest
          label="Item Name *"
          value={row.text}
          onChange={(v) => onChange({ text: v, item: null })}
          items={matches}
          getKey={(i) => i.id}
          onPick={pick}
          placeholder="Type the item name"
          hint={row.item ? `In store now: ${plain(row.item.quantity)} ${row.item.unit || ""}` : undefined}
          renderItem={(i) => (
            <span>
              <b>{i.name}</b> · {i.category || "-"} · <span className="font-bold text-emerald-700">{plain(i.quantity)} {i.unit || ""} in store</span>
            </span>
          )}
        />
      </div>

      <SelectField label="Category" value={row.category} onChange={(v) => onChange({ category: v })} options={toOpts(CATEGORIES)} placeholder="Select" />

      <div>
        <label className={labelClass}>Quantity *</label>
        <input type="number" min="0" step="0.01" value={row.qty} onChange={(e) => onChange({ qty: e.target.value })} className={inputClass} />
      </div>

      <SelectField label="Unit" value={row.unit} onChange={(v) => onChange({ unit: v })} options={toOpts(UNITS)} placeholder="Unit" />

      <div>
        <label className={labelClass}>Rate (Rs.) *</label>
        <input type="number" min="0" step="0.01" value={row.rate} onChange={(e) => onChange({ rate: e.target.value })} className={inputClass} />
      </div>

      <div>
        <label className={labelClass}>Amount</label>
        <input disabled value={inr(amount)} className={inputClass} />
      </div>

      <button type="button" onClick={onRemove} title="Remove this item" className="flex h-7 w-8 items-center justify-center rounded-md border border-red-300 bg-red-50 text-red-600 hover:bg-red-600 hover:text-white">
        <Trash2 size={13} />
      </button>
    </div>
  );
}
