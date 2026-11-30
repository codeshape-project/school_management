import { useEffect, useState } from "react";
import { Bus, Save, Plus, Search } from "lucide-react";
import { transportApi } from "../../api/transportApi";
import { notify } from "../../components/Toast";
import {
  FormShell, Section, Field, SelectField, ActionButton, SearchButton,
  DataTable, StatusBadge, useFlash, day, todayISO, addDaysISO,
} from "./transportUi";

const TYPES = ["Bus", "Mini Bus", "Van", "Auto", "Car", "Other"].map((t) => ({ value: t, label: t }));

const blank = () => ({
  vehicleNo: "", vehicleType: "Bus", model: "", capacity: "",
  driverName: "", driverPhone: "", driverLicense: "",
  conductorName: "", conductorPhone: "",
  insuranceExpiry: "", fitnessExpiry: "", permitExpiry: "", status: "active",
});

// red = already expired, amber = expires within 30 days
function expiryTag(v) {
  if (!v) return <span className="text-slate-400">-</span>;
  const d = String(v).slice(0, 10);
  const cls = d < todayISO() ? "text-red-600" : d <= addDaysISO(30) ? "text-amber-600" : "";
  return <span className={`font-bold ${cls}`}>{day(d)}</span>;
}

export default function VehicleMaster({ onClose }) {
  const [form, setForm] = useState(blank);
  const [editId, setEditId] = useState(null);
  const [list, setList] = useState([]);
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("all");
  const [busy, setBusy] = useState(false);
  const [flash, showFlash] = useFlash();

  const set = (k) => (v) => setForm((f) => ({ ...f, [k]: v }));

  async function load(search = q, st = status) {
    try {
      setList((await transportApi.vehicles({ q: search, status: st })).data || []);
    } catch (e) {
      notify.error(e.message);
    }
  }
  useEffect(() => { load("", "all"); /* eslint-disable-next-line */ }, []);

  function reset() {
    setForm(blank());
    setEditId(null);
  }

  function pick(i) {
    const v = list[i];
    setEditId(v.id);
    setForm({
      vehicleNo: v.vehicle_no || "", vehicleType: v.vehicle_type || "Bus", model: v.model || "",
      capacity: String(v.capacity ?? ""), driverName: v.driver_name || "", driverPhone: v.driver_phone || "",
      driverLicense: v.driver_license || "", conductorName: v.conductor_name || "",
      conductorPhone: v.conductor_phone || "",
      insuranceExpiry: v.insurance_expiry ? String(v.insurance_expiry).slice(0, 10) : "",
      fitnessExpiry: v.fitness_expiry ? String(v.fitness_expiry).slice(0, 10) : "",
      permitExpiry: v.permit_expiry ? String(v.permit_expiry).slice(0, 10) : "",
      status: v.status || "active",
    });
  }

  async function submit(e) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    try {
      await transportApi.saveVehicle(form, editId);
      showFlash(editId ? "Updated Successfully" : "Saved Successfully");
      reset();
      load();
    } catch (err) {
      notify.error(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <FormShell
      icon={<Bus size={15} strokeWidth={2.8} />}
      title="Vehicle Master"
      onClose={onClose}
      onSubmit={submit}
      flash={flash}
      footer={
        <>
          <ActionButton submit green disabled={busy} icon={<Save size={14} />} text={editId ? "Update" : "Save"} />
          <ActionButton icon={<Plus size={14} />} text="New" onClick={reset} />
        </>
      }
    >
      <Section title={editId ? "Edit Vehicle" : "New Vehicle"}>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="Vehicle No. *" value={form.vehicleNo} onChange={set("vehicleNo")} placeholder="UP65 AB 1234" />
          <SelectField label="Type" value={form.vehicleType} onChange={set("vehicleType")} options={TYPES} placeholder="Type" />
          <Field label="Model / Make" value={form.model} onChange={set("model")} />
          <Field label="Seating Capacity *" type="number" min="1" value={form.capacity} onChange={set("capacity")} />
          <Field label="Driver Name" value={form.driverName} onChange={set("driverName")} />
          <Field label="Driver Phone" value={form.driverPhone} onChange={set("driverPhone")} />
          <Field label="Driver Licence No." value={form.driverLicense} onChange={set("driverLicense")} />
          <SelectField
            label="Status" value={form.status} onChange={set("status")} placeholder="Status"
            options={[{ value: "active", label: "Active" }, { value: "inactive", label: "Inactive" }]}
          />
          <Field label="Conductor Name" value={form.conductorName} onChange={set("conductorName")} />
          <Field label="Conductor Phone" value={form.conductorPhone} onChange={set("conductorPhone")} />
          <Field label="Insurance Expiry" type="date" value={form.insuranceExpiry} onChange={set("insuranceExpiry")} />
          <Field label="Fitness Expiry" type="date" value={form.fitnessExpiry} onChange={set("fitnessExpiry")} />
          <Field label="Permit Expiry" type="date" value={form.permitExpiry} onChange={set("permitExpiry")} />
        </div>
      </Section>

      <Section title="Vehicles" className="mt-2">
        <div className="mb-1.5 flex flex-wrap items-end gap-2">
          <div className="min-w-[180px] flex-1">
            <Field label="Search" value={q} onChange={setQ} placeholder="Vehicle no., driver, model..." />
          </div>
          <div className="w-[130px]">
            <SelectField
              label="Status" value={status} placeholder="All"
              onChange={(v) => { setStatus(v || "all"); load(q, v || "all"); }}
              options={[{ value: "active", label: "Active" }, { value: "inactive", label: "Inactive" }]}
            />
          </div>
          <SearchButton icon={<Search size={13} />} onClick={() => load()} />
        </div>
        <DataTable
          heads={["Vehicle No.", "Type", "Capacity", "Driver", "Phone", "Insurance", "Fitness", "Permit", "Status"]}
          rows={list.map((v) => [
            v.vehicle_no, v.vehicle_type, v.capacity, v.driver_name || "-", v.driver_phone || "-",
            expiryTag(v.insurance_expiry), expiryTag(v.fitness_expiry), expiryTag(v.permit_expiry),
            <StatusBadge key="s" value={v.status} />,
          ])}
          onRowClick={pick}
          selectedIndex={list.findIndex((v) => v.id === editId)}
          maxHeight="230px"
          empty="No vehicles yet. Add the first vehicle above."
        />
        <p className="mt-1 text-[10px] text-[#173b5c]/70">Red date = expired, amber = expires within 30 days.</p>
      </Section>
    </FormShell>
  );
}
