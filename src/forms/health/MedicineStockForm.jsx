import { useCallback, useEffect, useMemo, useState } from "react";
import { Pill, Save, Plus, X, Search, Package, Boxes } from "lucide-react";
import { healthApi } from "../../api/healthApi";
import { notify } from "../../components/Toast";
import {
  FormShell, Section, Field, SelectField, TextAreaField, ActionButton, DataTable,
  useFlash, todayISO,
} from "../library/libraryUi";
import { Suggest, StockBadge, ExpiryBadge, StatCard, Chip, Toggle } from "./healthParts";
import { CATEGORIES, UNITS, REMOVE_REASONS, toOpts, medLabel, fmtDMY } from "./healthUtils";

const blank = () => ({
  medicineId: "", name: "", category: "", unit: "", strength: "", manufacturer: "", supplier: "",
  reorderLevel: "", status: "active", mode: "add", quantity: "", reason: "expired",
  batchNo: "", expiryDate: "", price: "", date: todayISO(), remarks: "",
});

const FILTERS = [
  { value: "low", label: "Low stock" },
  { value: "out", label: "Out of stock" },
  { value: "expiring", label: "Expiring in 30 days" },
];

/* =========================================================
   ADD MEDICINE / ADD STOCK

   - type the medicine name: if it already exists its details
     fill in automatically
   - enter the quantity and Save: a NEW name creates the
     medicine, an EXISTING name adds to its quantity
   - "Remove Stock" is for expired / damaged medicines
========================================================= */

export default function MedicineStockForm({ onClose }) {
  const [form, setForm] = useState(blank);
  const [meds, setMeds] = useState([]);
  const [summary, setSummary] = useState(null);
  const [busy, setBusy] = useState(false);
  const [view, setView] = useState({ q: "", stock: "", status: "active" });
  const [flash, showFlash] = useFlash();

  const set = (key) => (value) => setForm((f) => ({ ...f, [key]: value }));

  const load = useCallback(async () => {
    try {
      const [m, s] = await Promise.all([healthApi.medicines({ status: "all" }), healthApi.summary()]);
      setMeds(m.data || []);
      setSummary(s.data);
    } catch (err) {
      notify.error(err.message);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  /* the medicine this form refers to: picked from the list, or the typed name matches one */
  const existing = useMemo(() => {
    if (form.medicineId) return meds.find((m) => String(m.id) === String(form.medicineId)) || null;
    const typed = form.name.trim().toLowerCase();
    return typed ? meds.find((m) => m.name.toLowerCase() === typed) || null : null;
  }, [form.medicineId, form.name, meds]);

  const suggestions = useMemo(() => {
    const t = form.name.trim().toLowerCase();
    const list = t
      ? meds.filter((m) => `${m.name} ${m.strength || ""} ${m.med_no}`.toLowerCase().includes(t))
      : meds;
    return list.slice(0, 8);
  }, [form.name, meds]);

  // fill the form from an existing medicine (batch / expiry / price are new for every purchase)
  function pick(m) {
    setForm((f) => ({
      ...f,
      medicineId: m.id,
      name: m.name,
      category: m.category || "",
      unit: m.unit || "",
      strength: m.strength || "",
      manufacturer: m.manufacturer || "",
      supplier: m.supplier || "",
      reorderLevel: String(m.reorder_level ?? ""),
      status: m.status,
      batchNo: "",
      expiryDate: "",
      price: "",
    }));
  }

  function handleName(value) {
    // typing again means "a different medicine": forget the picked one
    setForm((f) => ({ ...f, name: value, medicineId: "" }));
  }

  function reset() {
    setForm(blank());
  }

  const qty = Number(form.quantity) || 0;
  const after = existing
    ? existing.quantity + (form.mode === "remove" ? -qty : qty)
    : form.mode === "remove"
    ? null
    : qty;

  async function save(e) {
    e?.preventDefault();
    if (!form.name.trim()) return notify.error("Enter the medicine name.");
    if (form.quantity !== "" && (!Number.isInteger(qty) || qty < 0)) return notify.error("Enter a valid quantity.");
    if (form.mode === "remove" && qty < 1) return notify.error("Enter the quantity to remove.");
    if (form.mode === "remove" && existing && qty > existing.quantity) {
      return notify.error(`Only ${existing.quantity} ${existing.unit || "units"} are in stock.`);
    }
    if (!existing && qty < 1) return notify.error("Enter the quantity to add for the new medicine.");
    if (form.mode === "add" && qty > 0 && form.expiryDate && form.expiryDate < todayISO()) {
      return notify.error("This batch is already expired. Check the expiry date.");
    }

    setBusy(true);
    try {
      const res = await healthApi.saveStock(form);
      notify.success(res.message);
      showFlash(res.data.created ? "Medicine Added" : "Stock Updated");
      reset();
      await load();
    } catch (err) {
      notify.error(err.message);
    } finally {
      setBusy(false);
    }
  }

  /* ---------- stock table (search + filters) ---------- */
  const shown = useMemo(() => {
    const t = view.q.trim().toLowerCase();
    return meds.filter((m) => {
      if (view.status !== "all" && m.status !== view.status) return false;
      if (t && !`${m.name} ${m.med_no} ${m.category || ""} ${m.strength || ""} ${m.manufacturer || ""}`.toLowerCase().includes(t)) return false;
      if (view.stock === "low" && !(m.quantity > 0 && m.quantity <= m.reorder_level)) return false;
      if (view.stock === "out" && m.quantity > 0) return false;
      if (view.stock === "expiring" && !(m.expiry_status === "soon" || m.expiry_status === "expired")) return false;
      return true;
    });
  }, [meds, view]);

  return (
    <FormShell
      icon={<Pill size={15} strokeWidth={2.8} />}
      title="Add Medicine / Stock"
      onClose={onClose}
      onSubmit={save}
      flash={flash}
      width="1180px"
      footer={
        <>
          <ActionButton icon={<Plus size={14} strokeWidth={2.5} />} text="New" onClick={reset} />
          <ActionButton
            icon={<Save size={14} strokeWidth={2.5} />}
            text={busy ? "Saving..." : form.mode === "remove" ? "Remove Stock" : existing ? "Add To Stock" : "Save Medicine"}
            submit
            green
            disabled={busy}
          />
          <ActionButton icon={<X size={14} strokeWidth={2.5} />} text="Exit" danger onClick={onClose} />
        </>
      }
    >
      {/* ---------------- numbers ---------------- */}
      {summary && (
        <div className="mb-2 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
          <StatCard label="Medicines" value={summary.total} />
          <StatCard label="Units In Stock" value={summary.units} tone="green" />
          <StatCard label="Low Stock" value={summary.low_count} tone="amber" />
          <StatCard label="Out Of Stock" value={summary.out_count} tone="red" />
          <StatCard label="Expiring (30 days)" value={summary.expiring} tone="amber" />
        </div>
      )}

      <div className="grid grid-cols-1 gap-2 lg:grid-cols-2">
        {/* ---------------- medicine ---------------- */}
        <Section title="Medicine Details" icon={<Pill size={13} />}>
          <div className="space-y-2">
            <Suggest
              label="Medicine Name *"
              value={form.name}
              onChange={handleName}
              items={suggestions}
              getKey={(m) => m.id}
              onPick={pick}
              placeholder="Type the name - existing medicines fill automatically"
              renderItem={(m) => (
                <span>
                  <b>{medLabel(m)}</b> · {m.med_no} · {m.quantity} {m.unit || ""}
                </span>
              )}
            />

            <div className="flex flex-wrap items-center gap-1.5">
              {existing ? (
                <>
                  <Chip tone="green">Existing: {existing.med_no}</Chip>
                  <Chip tone="gold">
                    Available now: {existing.quantity} {existing.unit || ""}
                  </Chip>
                  <StockBadge status={existing.stock_status} />
                </>
              ) : form.name.trim() ? (
                <Chip>New medicine</Chip>
              ) : null}
            </div>

            <div className="grid grid-cols-2 gap-2">
              <SelectField label="Category" value={form.category} onChange={set("category")} options={toOpts(CATEGORIES)} />
              <SelectField label="Unit" value={form.unit} onChange={set("unit")} options={toOpts(UNITS)} />
              <Field label="Strength" value={form.strength} onChange={set("strength")} placeholder="e.g. 500 mg" />
              <Field label="Reorder Level (alert)" type="number" min="0" value={form.reorderLevel} onChange={set("reorderLevel")} placeholder="10" />
              <Field label="Manufacturer" value={form.manufacturer} onChange={set("manufacturer")} />
              <Field label="Supplier" value={form.supplier} onChange={set("supplier")} />
            </div>

            {existing && (
              <SelectField
                label="Status"
                value={form.status}
                onChange={set("status")}
                options={[{ value: "active", label: "Active" }, { value: "inactive", label: "Inactive (hide from issue)" }]}
              />
            )}
          </div>
        </Section>

        {/* ---------------- stock entry ---------------- */}
        <Section title="Stock Entry" icon={<Boxes size={13} />}>
          <div className="space-y-2">
            <Toggle
              value={form.mode}
              onChange={set("mode")}
              options={[
                { value: "add", label: "Add Stock" },
                { value: "remove", label: "Remove Stock (expired / damaged)" },
              ]}
            />

            <div className="grid grid-cols-2 gap-2">
              <Field
                label={form.mode === "remove" ? "Quantity To Remove *" : "Quantity To Add *"}
                type="number"
                min="0"
                value={form.quantity}
                onChange={set("quantity")}
                placeholder="0"
              />
              {form.mode === "remove" ? (
                <SelectField label="Reason" value={form.reason} onChange={set("reason")} options={REMOVE_REASONS} placeholder="Reason" />
              ) : (
                <Field label="Date" type="date" max={todayISO()} value={form.date} onChange={set("date")} />
              )}
              <Field label="Batch No" value={form.batchNo} onChange={set("batchNo")} placeholder={existing?.batch_no ? `Last: ${existing.batch_no}` : ""} />
              <Field label="Expiry Date" type="date" value={form.expiryDate} onChange={set("expiryDate")} />
              <Field label="Price Per Unit" type="number" min="0" step="0.01" value={form.price} onChange={set("price")} placeholder={existing?.price != null ? `Last: ${existing.price}` : ""} />
            </div>

            {after !== null && qty > 0 && (
              <p className="rounded-md border border-[#79a9c9] bg-[#eef6fb] px-2 py-1.5 text-[11px] font-bold text-[#0b2a52]">
                Available after saving: {after} {(existing?.unit || form.unit) || ""}
              </p>
            )}

            <TextAreaField label="Remarks" value={form.remarks} onChange={set("remarks")} placeholder="Optional - bill number, donor ..." />
          </div>
        </Section>
      </div>

      {/* ---------------- stock list ---------------- */}
      <Section title={`Available Medicines (${shown.length})`} icon={<Package size={13} />} className="mt-2">
        <div className="mb-2 grid grid-cols-1 gap-2 sm:grid-cols-3">
          <Field label="Search" value={view.q} onChange={(v) => setView((s) => ({ ...s, q: v }))} placeholder="Name / number / category" />
          <SelectField label="Show" value={view.stock} onChange={(v) => setView((s) => ({ ...s, stock: v }))} options={FILTERS} placeholder="All medicines" />
          <SelectField
            label="Status"
            value={view.status}
            onChange={(v) => setView((s) => ({ ...s, status: v || "active" }))}
            options={[{ value: "inactive", label: "Inactive" }, { value: "all", label: "All" }]}
            placeholder="Active"
          />
        </div>

        <DataTable
          maxHeight="260px"
          selectedIndex={shown.findIndex((m) => existing && m.id === existing.id)}
          onRowClick={(i) => pick(shown[i])}
          heads={["Medicine No", "Name", "Category", "Strength", "Available", "Reorder", "Stock", "Expiry", "Status"]}
          rows={shown.map((m) => [
            <b key="n">{m.med_no}</b>,
            m.name,
            m.category || "-",
            m.strength || "-",
            <b key="q" className={m.quantity <= 0 ? "text-red-600" : m.stock_status === "low" ? "text-amber-600" : ""}>
              {m.quantity} {m.unit || ""}
            </b>,
            m.reorder_level,
            <StockBadge key="s" status={m.stock_status} />,
            <span key="e" className="flex items-center gap-1">
              {fmtDMY(m.expiry_date)} <ExpiryBadge status={m.expiry_status} />
            </span>,
            m.status === "active" ? "Active" : "Inactive",
          ])}
        />
        <p className="mt-1 text-[9px] font-semibold text-[#173b5c]/70">
          <Search size={10} className="mr-0.5 inline" />
          Click a medicine to load it and add more stock.
        </p>
      </Section>
    </FormShell>
  );
}
