import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FileText, FileDown, FileSpreadsheet, Printer, RefreshCw, X, Filter, ListChecks, Search } from "lucide-react";
import { storeApi } from "../../api/storeApi";
import { notify } from "../../components/Toast";
import PrintPreview from "../../components/PrintPreview";
import { SCHOOL_INFO } from "../../config/schoolInfo";
import { FormShell, Section, Field, SelectField, ActionButton, DataTable } from "../library/libraryUi";
import { StatCard } from "./storeParts";
import { PAYMENT_MODES, ISSUE_TYPES, toOpts, escapeHtml, showCell, inr } from "./storeUtils";

const TYPES = [
  { value: "purchases", label: "Purchase (Bill Wise)" },
  { value: "lines", label: "Purchase (Item Wise)" },
  { value: "stock", label: "Stock (Available)" },
  { value: "issues", label: "Issue Report" },
  { value: "payments", label: "Payments" },
  { value: "suppliers", label: "Supplier Summary" },
];

const PERIODS = [
  { value: "today", label: "Today" },
  { value: "week", label: "This Week" },
  { value: "month", label: "This Month" },
  { value: "year", label: "This Session (Apr - Mar)" },
  { value: "custom", label: "Date Range" },
];

const PAY_STATUS = [
  { value: "paid", label: "Fully Paid" },
  { value: "partly", label: "Partly Paid" },
  { value: "unpaid", label: "Unpaid" },
  { value: "due", label: "Any Balance Due" },
];

const SORTS = {
  purchases: [
    { value: "date_asc", label: "Oldest first" },
    { value: "amount_desc", label: "Highest amount" },
    { value: "due_desc", label: "Highest balance due" },
    { value: "supplier", label: "Supplier (A-Z)" },
  ],
  lines: [
    { value: "date_asc", label: "Oldest first" },
    { value: "item", label: "Item (A-Z)" },
    { value: "amount_desc", label: "Highest amount" },
  ],
  stock: [
    { value: "qty_asc", label: "Lowest stock first" },
    { value: "qty_desc", label: "Highest stock first" },
    { value: "value_desc", label: "Highest stock value" },
  ],
  issues: [
    { value: "date_asc", label: "Oldest first" },
    { value: "item", label: "Item (A-Z)" },
    { value: "to", label: "Issued to (A-Z)" },
  ],
  payments: [
    { value: "date_asc", label: "Oldest first" },
    { value: "amount_desc", label: "Highest amount" },
  ],
  suppliers: [
    { value: "due_desc", label: "Highest balance due" },
    { value: "total_desc", label: "Highest purchase" },
  ],
};

const EMPTY = {
  period: "", from: "", to: "", session: "", supplier: "", item: "", category: "", orderedBy: "",
  receivedBy: "", paidBy: "", paymentMode: "", payStatus: "", status: "", stock: "", issueToType: "",
  search: "", sort: "",
};

/* =========================================================
   STORE REPORT
   Same screen as the Student report: report type, period,
   filters, "Columns To Show", then Generate / Print / PDF /
   Excel. PDF and Excel carry the school logo, name, address.
========================================================= */

export default function StoreReport({ onClose }) {
  const [type, setType] = useState("purchases");
  const [meta, setMeta] = useState({
    columns: [], sessions: [], suppliers: [], items: [], categories: [], orderedBy: [], receivedBy: [], paidBy: [],
  });
  const [filters, setFilters] = useState({ ...EMPTY });
  const [picked, setPicked] = useState(() => new Set());
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState("");
  const [printHtml, setPrintHtml] = useState(null);

  const set = (key) => (value) => setFilters((f) => ({ ...f, [key]: value }));
  const requestId = useRef(0);

  const params = useCallback(
    (extra = {}) => ({
      type,
      ...Object.fromEntries(Object.entries(filters).filter(([, v]) => v !== "")),
      ...(filters.period === "custom" ? {} : { from: "", to: "" }),
      ...extra,
    }),
    [type, filters]
  );

  const generate = useCallback(
    async (override) => {
      const id = ++requestId.current;
      setLoading(true);
      try {
        const res = await storeApi.reportData(override || params());
        if (id === requestId.current) setReport(res.data);
      } catch (err) {
        if (id === requestId.current) {
          setReport(null);
          notify.error(err.message);
        }
      } finally {
        if (id === requestId.current) setLoading(false);
      }
    },
    [params]
  );

  /* report type changed: load its columns, clear the filters, generate */
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await storeApi.reportMeta(type);
        if (cancelled) return;
        setMeta(res.data);
        setPicked(new Set(res.data.columns.filter((c) => c.default).map((c) => c.key)));
        setFilters({ ...EMPTY });
        generate({ type });
      } catch (err) {
        if (!cancelled) notify.error(err.message);
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [type]);

  const toggleColumn = (key) =>
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  const shownColumns = useMemo(() => (report?.columns || []).filter((c) => picked.has(c.key)), [report, picked]);

  async function download(format) {
    if (!shownColumns.length) return notify.error("Tick at least one column to show.");
    setBusy(format);
    try {
      await storeApi.downloadReport(format, params({ columns: shownColumns.map((c) => c.key).join(",") }));
      notify.success(`${format === "excel" ? "Excel" : "PDF"} report downloaded.`);
    } catch (err) {
      notify.error(err.message);
    } finally {
      setBusy("");
    }
  }

  /* print: school logo + name + address on top */
  function print() {
    if (!report) return notify.error("Generate the report first.");
    if (!shownColumns.length) return notify.error("Tick at least one column to show.");

    const landscape = shownColumns.length > 6;
    const head = shownColumns.map((c) => `<th>${escapeHtml(c.label)}</th>`).join("");
    const body = report.rows.length
      ? report.rows
          .map(
            (r, i) =>
              `<tr><td>${i + 1}</td>${shownColumns
                .map((c) => `<td class="${c.num ? "n" : ""}">${escapeHtml(showCell(c, r[c.key]))}</td>`)
                .join("")}</tr>`
          )
          .join("")
      : `<tr><td colspan="${shownColumns.length + 1}" style="text-align:center;padding:14px">No records found for the selected filters.</td></tr>`;

    const logo = SCHOOL_INFO.logo ? `${window.location.origin}${SCHOOL_INFO.logo}` : "";
    const summary = (report.summary || []).map((s) => `${s.label}: ${typeof s.value === "number" && /Amount|Paid|Due|Value|Purchase/.test(s.label) ? inr(s.value) : s.value}`).join("      ");

    setPrintHtml(`<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtml(report.title)}</title><style>
      @page{size:A4 ${landscape ? "landscape" : "portrait"};margin:10mm}
      *{box-sizing:border-box} body{font-family:Arial,Helvetica,sans-serif;color:#111;margin:0;padding:10px;font-size:10px}
      .head{display:flex;align-items:center;gap:12px;border-bottom:2px solid #0b2a52;padding-bottom:6px}
      .head img{height:54px;width:54px;object-fit:contain}
      .head .t{flex:1;text-align:center}
      .head h1{margin:0;font-size:19px;color:#0b2a52} .head p{margin:2px 0 0;font-size:11px;color:#333}
      h2{text-align:center;font-size:13px;color:#0b2a52;margin:8px 0 2px;text-transform:uppercase}
      .meta{text-align:center;color:#444;font-size:9px;margin:1px 0}
      .sum{text-align:center;font-weight:bold;color:#0b2a52;font-size:10px;margin:4px 0 8px}
      table{width:100%;border-collapse:collapse;font-size:9px}
      th{background:#c8dce9;color:#0b2a52;text-align:left;border:1px solid #7ca7c2;padding:3px 4px}
      td{border:1px solid #c5d6e0;padding:3px 4px;vertical-align:top} td.n{text-align:right}
      tr:nth-child(even) td{background:#f1f6fa} thead{display:table-header-group} tr{page-break-inside:avoid}
    </style></head><body>
      <div class="head">${logo ? `<img src="${logo}" alt="">` : ""}
        <div class="t"><h1>${escapeHtml(SCHOOL_INFO.name)}</h1><p>${escapeHtml(SCHOOL_INFO.address)}</p></div></div>
      <h2>${escapeHtml(report.title)}</h2>
      <div class="meta">Generated: ${escapeHtml(new Date().toLocaleString("en-IN"))} &nbsp;|&nbsp; Records: ${report.total}</div>
      <div class="meta">${escapeHtml((report.filterSummary || []).join("  |  "))}</div>
      <div class="sum">${escapeHtml(summary)}</div>
      <table><thead><tr><th>S.No</th>${head}</tr></thead><tbody>${body}</tbody></table>
    </body></html>`);
  }

  const is = (...kinds) => kinds.includes(type);
  const clear = () => {
    setFilters({ ...EMPTY });
    generate({ type });
  };

  const money = (label) => /Amount|Paid|Due|Value|Purchase/.test(label);

  return (
    <>
      <FormShell
        icon={<FileText size={15} strokeWidth={2.8} />}
        title="Store Reports"
        onClose={onClose}
        onSubmit={(e) => {
          e.preventDefault();
          generate();
        }}
        width="1180px"
        footer={
          <>
            <ActionButton icon={<RefreshCw size={14} strokeWidth={2.5} />} text={loading ? "Loading..." : "Generate"} submit disabled={loading} />
            <ActionButton icon={<Printer size={14} strokeWidth={2.5} />} text="Print" onClick={print} disabled={!report} />
            <ActionButton icon={<FileDown size={14} strokeWidth={2.5} />} text={busy === "pdf" ? "Preparing..." : "Export PDF"} green onClick={() => download("pdf")} disabled={Boolean(busy)} />
            <ActionButton icon={<FileSpreadsheet size={14} strokeWidth={2.5} />} text={busy === "excel" ? "Preparing..." : "Export Excel"} green onClick={() => download("excel")} disabled={Boolean(busy)} />
            <ActionButton icon={<X size={14} strokeWidth={2.5} />} text="Exit" danger onClick={onClose} />
          </>
        }
      >
        <Section title="Report Type" icon={<FileText size={13} />}>
          <div className="flex flex-wrap gap-1.5">
            {TYPES.map((t) => (
              <button
                key={t.value}
                type="button"
                onClick={() => setType(t.value)}
                className={`h-8 rounded-md border px-3 text-[11px] font-extrabold transition-all ${
                  type === t.value
                    ? "border-[#f5d76e] bg-gradient-to-r from-[#f8e8a8] to-[#f3d978] text-[#061a3a]"
                    : "border-[#5685a6] bg-[#e4eef6] text-[#153b5a] hover:bg-[#d3e6f3]"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </Section>

        <Section title="Filters" icon={<Filter size={13} />} className="mt-2" tone="b">
          <div className="grid grid-cols-2 gap-x-2 gap-y-2 md:grid-cols-4 xl:grid-cols-6">
            <SelectField label={is("stock") ? "Bought / Issued Period" : "Period"} value={filters.period} onChange={set("period")} options={PERIODS} placeholder="All Dates" />
            {filters.period === "custom" && (
              <>
                <Field label="From Date" type="date" value={filters.from} onChange={set("from")} />
                <Field label="To Date" type="date" value={filters.to} onChange={set("to")} />
              </>
            )}

            {is("purchases", "lines", "issues", "payments", "suppliers") && (
              <SelectField label="Session" value={filters.session} onChange={set("session")} options={toOpts(meta.sessions)} placeholder="All Sessions" />
            )}
            {is("purchases", "lines", "payments", "suppliers", "stock") && (
              <SelectField label={is("stock") ? "Last Supplier" : "Supplier (Bought From)"} value={filters.supplier} onChange={set("supplier")} options={toOpts(meta.suppliers)} placeholder="All Suppliers" />
            )}
            {is("purchases", "lines", "issues") && (
              <SelectField label="Item" value={filters.item} onChange={set("item")} options={toOpts(meta.items)} placeholder="All Items" />
            )}
            {is("lines", "stock") && (
              <SelectField label="Category" value={filters.category} onChange={set("category")} options={toOpts(meta.categories)} placeholder="All Categories" />
            )}
            {is("purchases", "lines") && (
              <SelectField label="Ordered By" value={filters.orderedBy} onChange={set("orderedBy")} options={toOpts(meta.orderedBy)} placeholder="Anyone" />
            )}
            {is("purchases", "lines", "issues") && (
              <SelectField label="Received By" value={filters.receivedBy} onChange={set("receivedBy")} options={toOpts(meta.receivedBy)} placeholder="Anyone" />
            )}
            {is("purchases", "lines", "payments") && (
              <SelectField label="Payment Given By" value={filters.paidBy} onChange={set("paidBy")} options={toOpts(meta.paidBy)} placeholder="Anyone" />
            )}
            {is("purchases", "lines", "payments") && (
              <SelectField label="Payment Mode" value={filters.paymentMode} onChange={set("paymentMode")} options={toOpts(PAYMENT_MODES)} placeholder="All Modes" />
            )}
            {is("purchases", "lines") && (
              <SelectField label="Payment Status" value={filters.payStatus} onChange={set("payStatus")} options={PAY_STATUS} placeholder="All" />
            )}
            {is("suppliers") && (
              <SelectField label="Show" value={filters.payStatus} onChange={set("payStatus")} options={[{ value: "due", label: "Only with balance due" }]} placeholder="All suppliers" />
            )}
            {is("issues") && (
              <SelectField label="Issued To (Type)" value={filters.issueToType} onChange={set("issueToType")} options={ISSUE_TYPES} placeholder="All" />
            )}
            {is("stock") && (
              <SelectField
                label="Stock"
                value={filters.stock}
                onChange={set("stock")}
                options={[{ value: "ok", label: "In stock" }, { value: "low", label: "Low stock" }, { value: "out", label: "Out of stock" }]}
                placeholder="All"
              />
            )}
            {is("purchases", "lines", "payments", "issues") && (
              <SelectField
                label="Status"
                value={filters.status}
                onChange={set("status")}
                options={[{ value: "cancelled", label: "Cancelled" }, { value: "all", label: "All" }]}
                placeholder="Active"
              />
            )}
            {is("stock") && (
              <SelectField
                label="Status"
                value={filters.status}
                onChange={set("status")}
                options={[{ value: "inactive", label: "Inactive" }, { value: "all", label: "All" }]}
                placeholder="Active"
              />
            )}

            <SelectField label="Sort" value={filters.sort} onChange={set("sort")} options={SORTS[type]} placeholder="Newest / A-Z" />

            <div className="col-span-2 min-w-0">
              <Field label="Search" value={filters.search} onChange={set("search")} placeholder="Name / number / remarks" />
            </div>
          </div>

          <div className="mt-2 flex gap-2">
            <ActionButton icon={<Search size={14} strokeWidth={2.5} />} text="Show" submit />
            <ActionButton text="Clear Filters" onClick={clear} />
          </div>
        </Section>

        <Section title="Columns To Show (print / PDF / Excel)" icon={<ListChecks size={13} />} className="mt-2">
          <div className="mb-1.5 flex gap-2">
            <button type="button" className="text-[10px] font-bold text-[#0b5fa5] hover:underline" onClick={() => setPicked(new Set(meta.columns.map((c) => c.key)))}>
              Select all
            </button>
            <button type="button" className="text-[10px] font-bold text-[#0b5fa5] hover:underline" onClick={() => setPicked(new Set(meta.columns.filter((c) => c.default).map((c) => c.key)))}>
              Default
            </button>
          </div>
          <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3 lg:grid-cols-5">
            {meta.columns.map((c) => (
              <label key={c.key} className="flex cursor-pointer items-center gap-1.5 rounded-md border border-[#79a9c9] bg-white px-2 py-1 text-[11px] font-bold text-[#173b5c]">
                <input type="checkbox" checked={picked.has(c.key)} onChange={() => toggleColumn(c.key)} className="accent-[#174f7b]" />
                <span className="truncate">{c.label}</span>
              </label>
            ))}
          </div>
        </Section>

        {report && (
          <>
            <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
              {report.summary.map((s, i) => (
                <StatCard
                  key={s.label}
                  label={s.label}
                  value={typeof s.value === "number" && money(s.label) ? `Rs. ${inr(s.value)}` : s.value}
                  tone={["blue", "green", "amber", "red", "blue"][i % 5]}
                />
              ))}
            </div>

            <Section title={`${report.title} - ${report.total} record${report.total === 1 ? "" : "s"}`} icon={<FileText size={13} />} className="mt-2">
              <p className="mb-1.5 text-[10px] font-semibold text-[#173b5c]">{report.filterSummary.join("   |   ")}</p>
              <DataTable
                maxHeight="340px"
                heads={["S.No", ...shownColumns.map((c) => c.label)]}
                rows={report.rows.map((r, i) => [i + 1, ...shownColumns.map((c) => showCell(c, r[c.key]))])}
              />
              {report.truncated && (
                <p className="mt-1 text-[10px] font-bold text-amber-700">Only the first rows are shown. Use filters to narrow the report.</p>
              )}
            </Section>
          </>
        )}
      </FormShell>

      {printHtml && (
        <PrintPreview
          title="Store Report"
          html={printHtml}
          pageWidth={shownColumns.length > 6 ? 1123 : 794}
          pageHeight={shownColumns.length > 6 ? 794 : 1123}
          onClose={() => setPrintHtml(null)}
        />
      )}
    </>
  );
}
