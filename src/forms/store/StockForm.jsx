import { useCallback, useEffect, useMemo, useState } from "react";
import { Package, Save, Plus, X, Search, Boxes } from "lucide-react";
import { storeApi } from "../../api/storeApi";
import { notify } from "../../components/Toast";
import {
  FormShell, Section, Field, SelectField, TextAreaField, ActionButton, DataTable, useFlash, todayISO,
} from "../library/libraryUi";
import { Suggest, StockBadge, StatCard, Chip, Toggle } from "./storeParts";
import { CATEGORIES, UNITS, REMOVE_REASONS, toOpts, fmtDMY, inr, plain } from "./storeUtils";

const blank = () => ({
  itemId: "", name: "", category: "", unit: "", reorderLevel: "", status: "active",
  mode: "add", quantity: "", reason: "damaged", date: todayISO(), remarks: "",
});

const FILTERS = [
  { value: "low", label: "Low stock" },
  { value: "out", label: "Out of stock" },
];

/* =========================================================
   STOCK
   - items bought in "Purchase" are added here automatically
   - use this screen for opening stock / gifts (Add Stock) or
     damaged / lost items (Remove Stock)
   - type the item name: an existing item fills automatically,
     the same name again only changes its quantity
========================================================= */

export default function StockForm({ onClose }) {
  const [form, setForm] = useState(blank);
  const [items, setItems] = useState([]);
  const [summary, setSummary] = useState(null);
  const [busy, setBusy] = useState(false);
  const [view, setView] = useState({ q: "", stock: "", status: "active" });
  const [flash, showFlash] = useFlash();

  const set = (key) => (value) => setForm((f) => ({ ...f, [key]: value }));

  const load = useCallback(async () => {
    try {
      const [i, s] = await Promise.all([storeApi.items({ status: "all" }), storeApi.summary()]);
      setItems(i.data || []);
      setSummary(s.data);
    } catch (err) {
      notify.error(err.message);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const existing = useMemo(() => {
    if (form.itemId) return items.find((i) => String(i.id) === String(form.itemId)) || null;
    const typed = form.name.trim().toLowerCase();
    return typed ? items.find((i) => i.name.toLowerCase() === typed) || null : null;
  }, [form.itemId, form.name, items]);

  const suggestions = useMemo(() => {
    const t = form.name.trim().toLowerCase();
    const list = t ? items.filter((i) => `${i.name} ${i.item_no} ${i.category || ""}`.toLowerCase().includes(t)) : items;
    return list.slice(0, 8);
  }, [form.name, items]);

  function pick(i) {
    setForm((f) => ({
      ...f, itemId: i.id, name: i.name, category: i.category || "", unit: i.unit || "",
      reorderLevel: String(i.reorder_level ?? ""), status: i.status,
    }));
  }

  const reset = () => setForm(blank());

  const qty = Number(form.quantity) || 0;
  const after = existing
    ? existing.quantity + (form.mode === "remove" ? -qty : qty)
    : form.mode === "remove" ? null : qty;

  async function save(e) {
    e?.preventDefault();
    if (!form.name.trim()) return notify.error("Enter the item name.");
    if (form.quantity !== "" && qty < 0) return notify.error("Enter a valid quantity.");
    if (form.mode === "remove" && qty <= 0) return notify.error("Enter the quantity to remove.");
    if (form.mode === "remove" && existing && qty > existing.quantity) {
      return notify.error(`Only ${plain(existing.quantity)} ${existing.unit || "units"} are in stock.`);
    }
    if (!existing && qty <= 0) return notify.error("Enter the opening quantity for the new item.");

    setBusy(true);
    try {
      const res = await storeApi.saveItemStock(form);
      notify.success(res.message);
      showFlash(res.data.created ? "Item Added" : "Stock Updated");
      reset();
      await load();
    } catch (err) {
      notify.error(err.message);
    } finally {
      setBusy(false);
    }
  }

  const shown = useMemo(() => {
    const t = view.q.trim().toLowerCase();
    return items.filter((i) => {
      if (view.status !== "all" && i.status !== view.status) return false;
      if (t && !`${i.name} ${i.item_no} ${i.category || ""}`.toLowerCase().includes(t)) return false;
      if (view.stock === "low" && !(i.quantity > 0 && i.quantity <= i.reorder_level)) return false;
      if (view.stock === "out" && i.quantity > 0) return false;
      return true;
    });
  }, [items, view]);

  return (
    <FormShell
      icon={<Package size={15} strokeWidth={2.8} />}
      title="Store Stock"
      onClose={onClose}
      onSubmit={save}
      flash={flash}
      width="1180px"
      footer={
        <>
          <ActionButton icon={<Plus size={14} strokeWidth={2.5} />} text="New" onClick={reset} />
          <ActionButton
            icon={<Save size={14} strokeWidth={2.5} />}
            text={busy ? "Saving..." : form.mode === "remove" ? "Remove Stock" : existing ? "Add To Stock" : "Save Item"}
            submit green disabled={busy}
          />
          <ActionButton icon={<X size={14} strokeWidth={2.5} />} text="Exit" danger onClick={onClose} />
        </>
      }
    >
      {summary && (
        <div className="mb-2 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
          <StatCard label="Items" value={summary.total} />
          <StatCard label="Low Stock" value={summary.low_count} tone="amber" />
          <StatCard label="Out Of Stock" value={summary.out_count} tone="red" />
          <StatCard label="Purchased This Month" value={`Rs. ${inr(summary.month_amount)}`} tone="green" />
          <StatCard label="Payment Due" value={`Rs. ${inr(summary.total_due)}`} tone="red" />
        </div>
      )}

      <div className="grid grid-cols-1 gap-2 lg:grid-cols-2">
        <Section title="Item Details" icon={<Package size={13} />}>
          <div className="space-y-2">
            <Suggest
              label="Item Name *"
              value={form.name}
              onChange={(v) => setForm((f) => ({ ...f, name: v, itemId: "" }))}
              items={suggestions}
              getKey={(i) => i.id}
              onPick={pick}
              placeholder="Type the name - existing items fill automatically"
              renderItem={(i) => (
                <span><b>{i.name}</b> · {i.item_no} · {plain(i.quantity)} {i.unit || ""}</span>
              )}
            />
            <div className="flex flex-wrap items-center gap-1.5">
              {existing ? (
                <>
                  <Chip tone="green">Existing: {existing.item_no}</Chip>
                  <Chip tone="gold">In store now: {plain(existing.quantity)} {existing.unit || ""}</Chip>
                  <StockBadge status={existing.stock_status} />
                </>
              ) : form.name.trim() ? <Chip>New item</Chip> : null}
            </div>
            <div className="grid grid-cols-2 gap-2">
              <SelectField label="Category" value={form.category} onChange={set("category")} options={toOpts(CATEGORIES)} />
              <SelectField label="Unit" value={form.unit} onChange={set("unit")} options={toOpts(UNITS)} />
              <Field label="Reorder Level (alert)" type="number" min="0" value={form.reorderLevel} onChange={set("reorderLevel")} placeholder="5" />
              {existing && (
                <SelectField
                  label="Status" value={form.status} onChange={set("status")}
                  options={[{ value: "active", label: "Active" }, { value: "inactive", label: "Inactive" }]}
                />
              )}
            </div>
          </div>
        </Section>

        <Section title="Stock Entry" icon={<Boxes size={13} />}>
          <div className="space-y-2">
            <Toggle
              value={form.mode} onChange={set("mode")}
              options={[{ value: "add", label: "Add Stock (opening / gift)" }, { value: "remove", label: "Remove Stock (damaged / lost)" }]}
            />
            <div className="grid grid-cols-2 gap-2">
              <Field
                label={form.mode === "remove" ? "Quantity To Remove *" : "Quantity To Add *"}
                type="number" min="0" step="0.01" value={form.quantity} onChange={set("quantity")} placeholder="0"
              />
              {form.mode === "remove" ? (
                <SelectField label="Reason" value={form.reason} onChange={set("reason")} options={REMOVE_REASONS} placeholder="Reason" />
              ) : (
                <Field label="Date" type="date" max={todayISO()} value={form.date} onChange={set("date")} />
              )}
            </div>
            {after !== null && qty > 0 && (
              <p className="rounded-md border border-[#79a9c9] bg-[#eef6fb] px-2 py-1.5 text-[11px] font-bold text-[#0b2a52]">
                In store after saving: {plain(after)} {(existing?.unit || form.unit) || ""}
              </p>
            )}
            <TextAreaField label="Remarks" value={form.remarks} onChange={set("remarks")} placeholder="Optional" />
            <p className="text-[10px] font-semibold text-[#173b5c]/80">
              Items bought from a supplier are added by the Purchase screen, so the supplier, rate and payment are recorded.
            </p>
          </div>
        </Section>
      </div>

      <Section title={`Items In Store (${shown.length})`} icon={<Search size={13} />} className="mt-2">
        <div className="mb-2 grid grid-cols-1 gap-2 sm:grid-cols-3">
          <Field label="Search" value={view.q} onChange={(v) => setView((s) => ({ ...s, q: v }))} placeholder="Name / number / category" />
          <SelectField label="Show" value={view.stock} onChange={(v) => setView((s) => ({ ...s, stock: v }))} options={FILTERS} placeholder="All items" />
          <SelectField
            label="Status" value={view.status} onChange={(v) => setView((s) => ({ ...s, status: v || "active" }))}
            options={[{ value: "inactive", label: "Inactive" }, { value: "all", label: "All" }]} placeholder="Active"
          />
        </div>
        <DataTable
          maxHeight="260px"
          selectedIndex={shown.findIndex((i) => existing && i.id === existing.id)}
          onRowClick={(i) => pick(shown[i])}
          heads={["Item No", "Name", "Category", "Available", "Reorder", "Stock", "Last Rate", "Last Purchase", "Last Supplier"]}
          rows={shown.map((i) => [
            <b key="n">{i.item_no}</b>, i.name, i.category || "-",
            <b key="q" className={i.quantity <= 0 ? "text-red-600" : i.stock_status === "low" ? "text-amber-600" : ""}>
              {plain(i.quantity)} {i.unit || ""}
            </b>,
            plain(i.reorder_level), <StockBadge key="s" status={i.stock_status} />,
            i.last_rate != null ? inr(i.last_rate) : "-", fmtDMY(i.last_purchase_date), i.last_supplier || "-",
          ])}
        />
        <p className="mt-1 text-[9px] font-semibold text-[#173b5c]/70">Click an item to load it and add or remove stock.</p>
      </Section>
    </FormShell>
  );
}
