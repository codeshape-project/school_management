import { useCallback, useEffect, useMemo, useState } from "react";
import { PackageCheck, Save, Plus, X, Users, Package, ClipboardList, Trash2 } from "lucide-react";
import { storeApi } from "../../api/storeApi";
import { notify } from "../../components/Toast";
import {
  FormShell, Section, Field, TextAreaField, ActionButton, DataTable, useFlash, todayISO, inputClass, labelClass,
} from "../library/libraryUi";
import { Suggest, StaffSuggest, Toggle } from "./storeParts";
import { ISSUE_TYPES, fmtDMY, plain } from "./storeUtils";

let rowSeed = 0;
const newRow = () => ({ id: ++rowSeed, text: "", item: null, qty: "1" });

const blank = () => ({
  date: todayISO(), issueToType: "staff", issueToName: "", issuedBy: "", receivedBy: "", purpose: "", remarks: "",
});

/* =========================================================
   ISSUE  (items given out of the store)
   type the item name -> the stock available is shown ->
   Save reduces the stock automatically
========================================================= */

export default function IssueForm({ onClose }) {
  const [form, setForm] = useState(blank);
  const [rows, setRows] = useState(() => [newRow()]);
  const [items, setItems] = useState([]);
  const [recent, setRecent] = useState([]);
  const [busy, setBusy] = useState(false);
  const [flash, showFlash] = useFlash();

  const set = (key) => (value) => setForm((f) => ({ ...f, [key]: value }));

  const load = useCallback(async () => {
    try {
      const [i, r] = await Promise.all([storeApi.items({ status: "active" }), storeApi.issues({ limit: 15 })]);
      setItems(i.data || []);
      setRecent(r.data || []);
    } catch (err) {
      notify.error(err.message);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const updateRow = (id, patch) => setRows((l) => l.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  const removeRow = (id) => setRows((l) => (l.length > 1 ? l.filter((r) => r.id !== id) : [newRow()]));

  const reset = () => {
    setForm(blank());
    setRows([newRow()]);
  };

  async function save(e) {
    e?.preventDefault();
    if (!form.issueToName.trim()) return notify.error("Enter who the items are issued to.");
    if (form.date > todayISO()) return notify.error("Date cannot be in the future.");

    const filled = rows.filter((r) => r.text.trim() || r.item);
    if (!filled.length) return notify.error("Add at least one item.");
    for (const [i, r] of filled.entries()) {
      if (!r.item) return notify.error(`Item row ${i + 1}: pick the item from the list.`);
      const q = Number(r.qty);
      if (!(q > 0)) return notify.error(`Item row ${i + 1}: enter a valid quantity.`);
      if (q > r.item.quantity) return notify.error(`Only ${plain(r.item.quantity)} ${r.item.unit || "units"} of ${r.item.name} are available.`);
    }

    setBusy(true);
    try {
      const res = await storeApi.createIssue({
        ...form,
        items: filled.map((r) => ({ itemId: r.item.id, quantity: Number(r.qty) })),
      });
      notify.success(`Issue ${res.data.issueNo} saved. Stock reduced.`);
      showFlash("Saved Successfully");
      reset();
      await load();
    } catch (err) {
      notify.error(err.message);
      await load();
    } finally {
      setBusy(false);
    }
  }

  async function cancel(s) {
    if (!window.confirm(`Cancel issue ${s.issue_no}? The items will go back into the store.`)) return;
    try {
      notify.success((await storeApi.cancelIssue(s.id)).message);
      await load();
    } catch (err) {
      notify.error(err.message);
    }
  }

  const typeLabel = useMemo(() => ISSUE_TYPES.find((t) => t.value === form.issueToType)?.label, [form.issueToType]);

  return (
    <FormShell
      icon={<PackageCheck size={15} strokeWidth={2.8} />}
      title="Issue Items From Store"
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
      <Section title="Issued To" icon={<Users size={13} />}>
        <div className="grid grid-cols-1 gap-2 lg:grid-cols-[auto_minmax(0,1fr)_150px] lg:items-end">
          <div>
            <label className={labelClass}>Issue to</label>
            <Toggle value={form.issueToType} onChange={(v) => setForm((f) => ({ ...f, issueToType: v, issueToName: "" }))} options={ISSUE_TYPES} />
          </div>
          {form.issueToType === "staff" ? (
            <StaffSuggest label="Teacher / Staff Name *" value={form.issueToName} onChange={set("issueToName")} search={storeApi.searchStaff} />
          ) : (
            <Field
              label={`${typeLabel} Name *`}
              value={form.issueToName}
              onChange={set("issueToName")}
              placeholder={form.issueToType === "class" ? "e.g. Class 5 - A" : form.issueToType === "department" ? "e.g. Science Lab" : "Name"}
            />
          )}
          <Field label="Date *" type="date" max={todayISO()} value={form.date} onChange={set("date")} />
        </div>
        <div className="mt-2 grid grid-cols-1 gap-2 md:grid-cols-3">
          <StaffSuggest label="Issued By" value={form.issuedBy} onChange={set("issuedBy")} search={storeApi.searchStaff} />
          <StaffSuggest label="Received By" value={form.receivedBy} onChange={set("receivedBy")} search={storeApi.searchStaff} />
          <Field label="Purpose" value={form.purpose} onChange={set("purpose")} placeholder="e.g. Annual day, classroom use" />
        </div>
      </Section>

      <Section title="Items Issued (stock reduces on Save)" icon={<Package size={13} />} className="mt-2">
        <div className="space-y-2">
          {rows.map((r, i) => (
            <IssueRow key={r.id} index={i + 1} row={r} items={items} onChange={(p) => updateRow(r.id, p)} onRemove={() => removeRow(r.id)} />
          ))}
        </div>
        <div className="mt-2">
          <ActionButton icon={<Plus size={14} strokeWidth={2.5} />} text="Add Another Item" onClick={() => setRows((l) => [...l, newRow()])} />
        </div>
        <div className="mt-2">
          <TextAreaField label="Remarks" value={form.remarks} onChange={set("remarks")} placeholder="Optional" rows={1} />
        </div>
      </Section>

      <Section title="Recent Issues" icon={<ClipboardList size={13} />} className="mt-2">
        <DataTable
          maxHeight="220px"
          heads={["Issue No", "Date", "Issued To", "Items", "Issued By", "Received By", "Purpose", "Status", "Action"]}
          rows={recent.map((s) => [
            <b key="n">{s.issue_no}</b>, fmtDMY(s.issue_date), s.issue_to_name,
            <span key="i" className="block max-w-[220px] truncate" title={s.items}>{s.items}</span>,
            s.issued_by || "-", s.received_by || "-", s.purpose || "-",
            <span key="s" className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${s.status === "active" ? "bg-emerald-100 text-emerald-700" : "bg-rose-100 text-rose-700"}`}>
              {s.status === "active" ? "Active" : "Cancelled"}
            </span>,
            s.status === "active" ? (
              <button key="c" type="button" title="Cancel (items return to store)" onClick={() => cancel(s)} className="flex h-6 w-6 items-center justify-center rounded border border-red-300 bg-red-50 text-red-600 hover:bg-red-600 hover:text-white">
                <Trash2 size={12} />
              </button>
            ) : "-",
          ])}
        />
      </Section>
    </FormShell>
  );
}

function IssueRow({ index, row, items, onChange, onRemove }) {
  const matches = useMemo(() => {
    const t = row.text.trim().toLowerCase();
    const list = t ? items.filter((i) => `${i.name} ${i.item_no} ${i.category || ""}`.toLowerCase().includes(t)) : items;
    return list.slice(0, 8);
  }, [row.text, items]);

  const qty = Number(row.qty) || 0;
  const left = row.item ? row.item.quantity - qty : null;

  function pick(i) {
    if (i.quantity <= 0) return notify.error(`${i.name} is out of stock.`);
    onChange({ item: i, text: i.name, qty: row.qty || "1" });
    return undefined;
  }

  return (
    <div className="grid grid-cols-2 items-end gap-2 rounded-md border border-[#7ca7c2] bg-[#e9f2f8] p-1.5 md:grid-cols-[28px_minmax(0,2fr)_150px_100px_minmax(0,1.2fr)_32px]">
      <span className="hidden pb-1.5 text-center text-[11px] font-black text-[#163d5c] md:block">{index}</span>
      <div className="col-span-2 md:col-span-1">
        <Suggest
          label="Item Name"
          value={row.text}
          onChange={(v) => onChange({ text: v, item: null })}
          items={matches}
          getKey={(i) => i.id}
          onPick={pick}
          placeholder="Type the item name"
          renderItem={(i) => (
            <span className={i.quantity <= 0 ? "text-slate-400" : ""}>
              <b>{i.name}</b> · {i.category || "-"} ·{" "}
              <span className={i.quantity <= 0 ? "font-bold text-red-600" : "font-bold text-emerald-700"}>
                {i.quantity <= 0 ? "Out of stock" : `${plain(i.quantity)} ${i.unit || ""} available`}
              </span>
            </span>
          )}
        />
      </div>
      <div>
        <label className={labelClass}>Available</label>
        <input disabled value={row.item ? `${plain(row.item.quantity)} ${row.item.unit || ""}` : ""} className={inputClass} placeholder="-" />
      </div>
      <div>
        <label className={labelClass}>Quantity *</label>
        <input type="number" min="0" step="0.01" max={row.item?.quantity || undefined} value={row.qty} onChange={(e) => onChange({ qty: e.target.value })} className={inputClass} />
      </div>
      <div className="col-span-2 md:col-span-1 pb-1.5">
        {left !== null && qty > 0 && (
          <span className={`text-[11px] font-extrabold ${left < 0 ? "text-red-600" : "text-emerald-700"}`}>
            {left < 0 ? `Only ${plain(row.item.quantity)} available` : `${plain(left)} ${row.item.unit || ""} left after`}
          </span>
        )}
      </div>
      <button type="button" onClick={onRemove} title="Remove" className="flex h-7 w-8 items-center justify-center rounded-md border border-red-300 bg-red-50 text-red-600 hover:bg-red-600 hover:text-white">
        <Trash2 size={13} />
      </button>
    </div>
  );
}
