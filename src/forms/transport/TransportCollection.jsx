import { useEffect, useState } from "react";
import { Wallet, Search, Printer, Download, Ban } from "lucide-react";
import { transportApi } from "../../api/transportApi";
import { notify } from "../../components/Toast";
import PrintPreview from "../../components/PrintPreview";
import { reportHtml, receiptHtml } from "../../utils/transportPrint";
import {
  FormShell, Section, Field, SelectField, ActionButton, DataTable, StatusBadge,
  todayISO, day, money, downloadCsv, PAY_MODES, sessionOptions,
} from "./transportUi";

const monthStart = () => `${todayISO().slice(0, 8)}01`;

export default function TransportCollection({ onClose }) {
  const [f, setF] = useState({ from: monthStart(), to: todayISO(), session: "", mode: "", q: "" });
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(false);
  const [preview, setPreview] = useState(null);
  const set = (k) => (v) => setF((x) => ({ ...x, [k]: v }));

  async function load(e) {
    e?.preventDefault();
    setLoading(true);
    try {
      setRows((await transportApi.receipts({ ...f, status: "all" })).data || []);
    } catch (err) {
      notify.error(err.message);
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => { load(); /* eslint-disable-next-line */ }, []);

  const received = rows.filter((r) => r.status === "received");
  const total = received.reduce((t, r) => t + Number(r.total), 0);
  const byMode = PAY_MODES.map((m) => [m, received.filter((r) => r.payment_mode === m).reduce((t, r) => t + Number(r.total), 0)]).filter(([, v]) => v > 0);

  const heads = ["Receipt", "Date", "Student", "Class", "Vehicle", "Months", "Mode", "Amount"];
  const body = received.map((r) => [r.receipt_no, day(r.paid_on), r.student_name, `${r.class_name || "-"} ${r.section || ""}`.trim(), r.vehicle_no, r.months, r.payment_mode, money(r.total)]);

  function print() {
    setPreview({
      title: "Conveyance Collection",
      html: reportHtml({
        title: "Conveyance Collection Report", subtitle: `${day(f.from)} to ${day(f.to)}`,
        groups: [{ heads, rows: body, right: [7], summary: ["", "", "", "", "", "", "Total", money(total)] }],
        footer: `Receipts: ${received.length}${byMode.length ? " | " + byMode.map(([m, v]) => `${m}: ${money(v)}`).join(" | ") : ""}`,
      }),
    });
  }

  async function cancel(r) {
    const reason = window.prompt(`Cancel receipt ${r.receipt_no} of ${r.student_name}?\nThe months will become due again.\nReason (optional):`);
    if (reason === null) return;
    try {
      await transportApi.cancelReceipt(r.id, { reason });
      notify.success(`Receipt ${r.receipt_no} cancelled.`);
      load();
    } catch (err) {
      notify.error(err.message);
    }
  }

  return (
    <>
      <FormShell
        icon={<Wallet size={15} strokeWidth={2.8} />}
        title="Conveyance Collection Report"
        onClose={onClose}
        onSubmit={load}
        width="1180px"
        footer={
          <>
            <ActionButton submit green disabled={loading} icon={<Search size={14} />} text={loading ? "Loading..." : "Show"} />
            {received.length > 0 && <ActionButton icon={<Printer size={14} />} text="Print" onClick={print} />}
            {received.length > 0 && <ActionButton icon={<Download size={14} />} text="Export CSV" onClick={() => downloadCsv("conveyance-collection.csv", heads, body)} />}
          </>
        }
      >
        <Section title="Filters">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-5">
            <Field label="From" type="date" value={f.from} onChange={set("from")} />
            <Field label="To" type="date" value={f.to} onChange={set("to")} />
            <SelectField label="Session" value={f.session} onChange={set("session")} options={sessionOptions()} placeholder="All sessions" />
            <SelectField label="Mode" value={f.mode} onChange={set("mode")} options={PAY_MODES.map((m) => ({ value: m, label: m }))} placeholder="All modes" />
            <Field label="Search" value={f.q} onChange={set("q")} placeholder="Receipt, student, class" />
          </div>
        </Section>

        <Section title="Receipts" className="mt-2">
          <div className="mb-1.5 flex flex-wrap gap-2 text-[11px] font-bold text-[#173b5c]">
            <span className="rounded bg-[#e6f0f7] px-2 py-1">Receipts: {received.length}</span>
            <span className="rounded bg-emerald-100 px-2 py-1 text-emerald-700">Total: {money(total)}</span>
            {byMode.map(([m, v]) => <span key={m} className="rounded bg-[#e6f0f7] px-2 py-1">{m}: {money(v)}</span>)}
          </div>
          <DataTable
            heads={[...heads, "Status", "Actions"]}
            rows={rows.map((r) => [
              r.receipt_no, day(r.paid_on), r.student_name, `${r.class_name || "-"} ${r.section || ""}`.trim(), r.vehicle_no, r.months, r.payment_mode, money(r.total),
              <StatusBadge key="s" value={r.status === "received" ? "active" : "cancelled"} />,
              <span key="a" className="flex gap-1">
                <button type="button" title="Print" onClick={() => setPreview({ title: `Receipt ${r.receipt_no}`, html: receiptHtml(r) })} className="rounded border border-[#5685a6] bg-[#e4eef6] px-1.5 py-0.5"><Printer size={12} /></button>
                {r.status === "received" && <button type="button" title="Cancel receipt" onClick={() => cancel(r)} className="rounded border border-red-300 bg-red-50 px-1.5 py-0.5 text-red-600"><Ban size={12} /></button>}
              </span>,
            ])}
            maxHeight="380px"
            empty="No receipts found for these filters."
          />
        </Section>
      </FormShell>
      {preview && <PrintPreview title={preview.title} html={preview.html} pageWidth={794} pageHeight={700} onClose={() => setPreview(null)} />}
    </>
  );
}
