import { useEffect, useState } from "react";
import { Wrench, Save, Plus, Search, Trash2 } from "lucide-react";
import { transportApi } from "../../api/transportApi";
import { notify } from "../../components/Toast";
import {
  FormShell, Section, Field, SelectField, TextAreaField, ActionButton, SearchButton,
  DataTable, useFlash, todayISO, day, money, optionsOf,
} from "./transportUi";

const KINDS = ["Repair", "Service", "Tyre / Battery", "Insurance", "Fitness / Permit", "Fuel", "Other"].map((k) => ({ value: k, label: k }));
const blank = () => ({ vehicleId: "", serviceDate: todayISO(), kind: "Repair", description: "", vendor: "", cost: "", nextDueDate: "" });

export default function VehicleMaintenance({ onClose }) {
  const [form, setForm] = useState(blank);
  const [editId, setEditId] = useState(null);
  const [vehicles, setVehicles] = useState([]);
  const [list, setList] = useState([]);
  const [filter, setFilter] = useState({ vehicleId: "", q: "" });
  const [busy, setBusy] = useState(false);
  const [flash, showFlash] = useFlash();
  const set = (k) => (v) => setForm((f) => ({ ...f, [k]: v }));

  async function load(fl = filter) {
    try {
      setList((await transportApi.maintenance(fl)).data || []);
    } catch (e) {
      notify.error(e.message);
    }
  }

  useEffect(() => {
    (async () => {
      try {
        setVehicles((await transportApi.vehicles({ status: "all" })).data || []);
      } catch (e) {
        notify.error(e.message);
      }
    })();
    load({ vehicleId: "", q: "" });
    // eslint-disable-next-line
  }, []);

  function reset() {
    setForm(blank());
    setEditId(null);
  }

  function pick(i) {
    const m = list[i];
    setEditId(m.id);
    setForm({
      vehicleId: String(m.vehicle_id), serviceDate: String(m.service_date).slice(0, 10), kind: m.kind,
      description: m.description || "", vendor: m.vendor || "", cost: String(m.cost ?? ""),
      nextDueDate: m.next_due_date ? String(m.next_due_date).slice(0, 10) : "",
    });
  }

  async function submit(e) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    try {
      await transportApi.saveMaintenance(form, editId);
      showFlash(editId ? "Updated Successfully" : "Saved Successfully");
      reset();
      load();
    } catch (err) {
      notify.error(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!editId || !window.confirm("Delete this maintenance record?")) return;
    try {
      await transportApi.deleteMaintenance(editId);
      showFlash("Deleted");
      reset();
      load();
    } catch (err) {
      notify.error(err.message);
    }
  }

  const totalCost = list.reduce((t, m) => t + Number(m.cost || 0), 0);

  return (
    <FormShell
      icon={<Wrench size={15} strokeWidth={2.8} />}
      title="Repair & Maintenance"
      onClose={onClose}
      onSubmit={submit}
      flash={flash}
      width="1180px"
      footer={
        <>
          <ActionButton submit green disabled={busy} icon={<Save size={14} />} text={editId ? "Update" : "Save"} />
          <ActionButton icon={<Plus size={14} />} text="New" onClick={reset} />
          <ActionButton danger icon={<Trash2 size={14} />} text="Delete" onClick={remove} disabled={!editId} />
        </>
      }
    >
      <Section title={editId ? "Edit Record" : "New Record"}>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
          <SelectField label="Vehicle *" value={form.vehicleId} onChange={set("vehicleId")} placeholder="Select vehicle" options={optionsOf(vehicles, (v) => v.vehicle_no)} />
          <Field label="Date of Work *" type="date" value={form.serviceDate} onChange={set("serviceDate")} />
          <SelectField label="Type" value={form.kind} onChange={set("kind")} options={KINDS} placeholder="Type" />
          <Field label="Cost" type="number" min="0" value={form.cost} onChange={set("cost")} />
          <Field label="Workshop / Vendor" value={form.vendor} onChange={set("vendor")} />
          <Field label="Next Due Date" type="date" value={form.nextDueDate} onChange={set("nextDueDate")} />
          <div className="sm:col-span-2">
            <TextAreaField label="Work Done" value={form.description} onChange={set("description")} rows={2} />
          </div>
        </div>
      </Section>

      <Section title="Records" className="mt-2">
        <div className="mb-1.5 flex flex-wrap items-end gap-2">
          <div className="w-[200px]">
            <SelectField
              label="Vehicle" value={filter.vehicleId} placeholder="All vehicles" options={optionsOf(vehicles, (v) => v.vehicle_no)}
              onChange={(v) => { const n = { ...filter, vehicleId: v }; setFilter(n); load(n); }}
            />
          </div>
          <div className="min-w-[180px] flex-1">
            <Field label="Search" value={filter.q} onChange={(v) => setFilter((x) => ({ ...x, q: v }))} placeholder="Work, vendor, vehicle..." />
          </div>
          <SearchButton icon={<Search size={13} />} onClick={() => load()} />
        </div>
        <p className="mb-1 text-[11px] font-black text-[#173b5c]">Records: {list.length} | Total cost: {money(totalCost)}</p>
        <DataTable
          heads={["No.", "Date", "Vehicle", "Type", "Work Done", "Vendor", "Cost", "Next Due"]}
          rows={list.map((m) => [m.record_no, day(m.service_date), m.vehicle_no, m.kind, m.description || "-", m.vendor || "-", money(m.cost), day(m.next_due_date)])}
          onRowClick={pick}
          selectedIndex={list.findIndex((m) => m.id === editId)}
          maxHeight="260px"
          empty="No maintenance records yet."
        />
      </Section>
    </FormShell>
  );
}
