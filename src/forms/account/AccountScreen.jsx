import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  TrendingUp, Receipt, BookOpen, FileText, FileDown, FileSpreadsheet, Printer, RefreshCw, X,
  Filter, ListChecks, Search, Save, PlusCircle, Ban,
} from "lucide-react";
import { accountApi } from "../../api/accountApi";
import { notify } from "../../components/Toast";
import PrintPreview from "../../components/PrintPreview";
import { SCHOOL_INFO } from "../../config/schoolInfo";
import {
  FormShell, Section, Field, SelectField, TextAreaField, ActionButton, DataTable, useFlash, todayISO,
} from "../library/libraryUi";
import { StatCard, Suggest, StaffSuggest } from "../store/storeParts";
import {
  PAYMENT_MODES, PERIODS, FLOWS, ACCOUNTS, SORTS, REPORT_TYPES, EMPTY_FILTERS,
  toOpts, escapeHtml, showCell, inr,
} from "./accountUtils";

/* =========================================================
   ACCOUNT SCREEN  (one screen, four faces)

   Income    every rupee that came in  + "Add Other Income"
   Expense   every rupee that went out + "Add Other Expense"
   Ledger    day book with opening balance and running balance
   Reports   all report types (day book, head wise, month wise, dues ...)

   Same look as the Store forms: Filters with a Search box and
   Show / Clear Filters, "Columns To Show", then Print / PDF / Excel.
   Student fee, transport fee, hostel fee, registration fee, store
   payments, salary and vehicle repair come in by themselves from
   their own modules; only extra items are typed here.
========================================================= */

const MODES = {
  income: {
    title: "Income - All Money Received",
    icon: <TrendingUp size={15} strokeWidth={2.8} />,
    type: "income",
    entry: "income",
    printTitle: "Income Report",
  },
  expense: {
    title: "Expense - All Money Paid",
    icon: <Receipt size={15} strokeWidth={2.8} />,
    type: "expense",
    entry: "expense",
    printTitle: "Expense Report",
  },
  ledger: {
    title: "Account Ledger",
    icon: <BookOpen size={15} strokeWidth={2.8} />,
    type: "ledger",
    printTitle: "Account Ledger",
  },
  report: {
    title: "Account Reports",
    icon: <FileText size={15} strokeWidth={2.8} />,
    type: "daybook",
    printTitle: "Account Report",
    picker: true,
  },
};

const DUES = ["receivable", "payable"];
const blankEntry = () => ({
  date: todayISO(), head: "", party: "", amount: "", mode: "Cash", referenceNo: "", handledBy: "", details: "",
});

/* "Received From" / "Paid To" box: names typed before, picked from a list */
function PartySuggest({ label, type, value, onChange }) {
  const [items, setItems] = useState([]);
  const timer = useRef(null);

  const change = (text) => {
    onChange(text);
    clearTimeout(timer.current);
    timer.current = setTimeout(async () => {
      try {
        setItems((await accountApi.parties(type, text.trim())).data || []);
      } catch {
        setItems([]);
      }
    }, 250);
  };

  return (
    <Suggest
      label={label}
      value={value}
      onChange={change}
      items={items}
      getKey={(p) => p.name}
      onPick={(p) => {
        onChange(p.name);
        setItems([]);
      }}
      placeholder="Type a name"
      renderItem={(p) => <b>{p.name}</b>}
    />
  );
}

export default function AccountScreen({ mode = "report", onClose }) {
  const cfg = MODES[mode];
  const [type, setType] = useState(cfg.type);
  const [meta, setMeta] = useState({ columns: [], sessions: [], heads: [], modes: [], sources: [] });
  const [filters, setFilters] = useState({ ...EMPTY_FILTERS });
  const [picked, setPicked] = useState(() => new Set());
  const [report, setReport] = useState(null);
  const [totals, setTotals] = useState(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState("");
  const [printHtml, setPrintHtml] = useState(null);

  const [entry, setEntry] = useState(blankEntry);
  const [headList, setHeadList] = useState([]);
  const [saving, setSaving] = useState(false);
  const [flash, showFlash] = useFlash();

  const requestId = useRef(0);
  const isDues = DUES.includes(type);
  const is = (...kinds) => kinds.includes(type);

  const paramsFor = useCallback(
    (f, extra = {}) => ({
      type,
      ...Object.fromEntries(Object.entries(f).filter(([, v]) => v !== "")),
      ...(f.period === "custom" ? {} : { from: "", to: "" }),
      ...extra,
    }),
    [type]
  );

  const loadTotals = useCallback(async () => {
    try {
      setTotals((await accountApi.summary()).data);
    } catch {
      /* the numbers on top are a bonus - the report still works */
    }
  }, []);

  const generate = useCallback(
    async (override) => {
      const id = ++requestId.current;
      setLoading(true);
      try {
        const res = await accountApi.reportData(override || paramsFor(filters));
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
    [paramsFor, filters]
  );

  /* report type changed: load its columns, clear the filters, show the report */
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await accountApi.reportMeta(type);
        if (cancelled) return;
        setMeta(res.data);
        setPicked(new Set(res.data.columns.filter((c) => c.default).map((c) => c.key)));
        setFilters({ ...EMPTY_FILTERS });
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

  useEffect(() => {
    loadTotals();
  }, [loadTotals]);

  useEffect(() => {
    if (!cfg.entry) return;
    accountApi.heads(cfg.entry).then((r) => setHeadList(r.data || [])).catch(() => {});
  }, [cfg.entry]);

  const setFilter = (key) => (value) => setFilters((f) => ({ ...f, [key]: value }));
  // drop-downs show the result straight away
  const setNow = (key) => (value) => {
    const next = { ...filters, [key]: value };
    setFilters(next);
    if (key === "period" && value === "custom") return; // wait for the dates + Show
    generate(paramsFor(next));
  };

  const clearFilters = () => {
    setFilters({ ...EMPTY_FILTERS });
    generate({ type });
  };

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
      await accountApi.downloadReport(format, paramsFor(filters, { columns: shownColumns.map((c) => c.key).join(",") }));
      notify.success(`${format === "excel" ? "Excel" : "PDF"} report downloaded.`);
    } catch (err) {
      notify.error(err.message);
    } finally {
      setBusy("");
    }
  }

  /* print: school logo + name + address on top (no generated date / time) */
  function print() {
    if (!report) return notify.error("Show the report first.");
    if (!shownColumns.length) return notify.error("Tick at least one column to show.");

    const landscape = shownColumns.length > 6;
    const head = shownColumns.map((c) => `<th class="${c.num ? "n" : ""}">${escapeHtml(c.label)}</th>`).join("");
    let serial = 0;
    const body = report.rows.length
      ? report.rows
          .map(
            (r) =>
              `<tr class="${r._bold ? "b" : ""}"><td>${r._bold ? "" : ++serial}</td>${shownColumns
                .map((c) => `<td class="${c.num ? "n" : ""}">${escapeHtml(showCell(c, r[c.key]))}</td>`)
                .join("")}</tr>`
          )
          .join("")
      : `<tr><td colspan="${shownColumns.length + 1}" style="text-align:center;padding:14px">No records found for the selected filters.</td></tr>`;

    const logo = SCHOOL_INFO.logo ? `${window.location.origin}${SCHOOL_INFO.logo}` : "";
    const summary = (report.summary || []).map((s) => `${s.label}: ${s.money ? inr(s.value) : s.value}`).join("      ");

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
      th{background:#c8dce9;color:#0b2a52;text-align:left;border:1px solid #7ca7c2;padding:3px 4px} th.n{text-align:right}
      td{border:1px solid #c5d6e0;padding:3px 4px;vertical-align:top} td.n{text-align:right}
      tr:nth-child(even) td{background:#f1f6fa} tr.b td{background:#e3edf4;font-weight:bold;color:#0b2a52}
      thead{display:table-header-group} tr{page-break-inside:avoid}
    </style></head><body>
      <div class="head">${logo ? `<img src="${logo}" alt="">` : ""}
        <div class="t"><h1>${escapeHtml(SCHOOL_INFO.name)}</h1><p>${escapeHtml(SCHOOL_INFO.address)}</p></div></div>
      <h2>${escapeHtml(report.title)}</h2>
      <div class="meta">Records: ${report.total}</div>
      <div class="meta">${escapeHtml((report.filterSummary || []).join("  |  "))}</div>
      <div class="sum">${escapeHtml(summary)}</div>
      <table><thead><tr><th>S.No</th>${head}</tr></thead><tbody>${body}</tbody></table>
    </body></html>`);
  }

  /* ---------- Add Other Income / Expense ---------- */
  const setEntryField = (key) => (value) => setEntry((e) => ({ ...e, [key]: value }));

  async function saveEntry() {
    if (!cfg.entry) return;
    const word = cfg.entry === "income" ? "income" : "expense";
    if (!entry.head.trim()) return notify.error(`Enter the ${word} head (what is it for).`);
    if (!(Number(entry.amount) > 0)) return notify.error("Enter the amount.");
    if (entry.date > todayISO()) return notify.error("Date cannot be in the future.");

    setSaving(true);
    try {
      const res = await accountApi.createEntry({ ...entry, type: cfg.entry });
      notify.success(res.message || "Saved.");
      showFlash("Saved Successfully");
      setEntry({ ...blankEntry(), date: entry.date, mode: entry.mode });
      accountApi.heads(cfg.entry).then((r) => setHeadList(r.data || [])).catch(() => {});
      await Promise.all([generate(), loadTotals()]);
    } catch (err) {
      notify.error(err.message);
    } finally {
      setSaving(false);
    }
  }

  async function cancelEntry(row) {
    if (!window.confirm(`Cancel ${row.voucher_no} (Rs. ${inr(row.amount)})? It will be removed from the account books.`)) return;
    try {
      await accountApi.cancelEntry(row.entry_id, {});
      notify.success(`${row.voucher_no} cancelled.`);
      await Promise.all([generate(), loadTotals()]);
    } catch (err) {
      notify.error(err.message);
    }
  }

  /* ---------- cards on top ---------- */
  const cards = useMemo(() => {
    if (!totals) return [];
    const rs = (v) => `Rs. ${inr(v)}`;
    if (mode === "income")
      return [
        ["Income Today", rs(totals.income_today), "green"],
        ["Income This Month", rs(totals.income_month), "green"],
        ["Income This Session", rs(totals.income_year), "blue"],
        ["Dues To Receive", rs(totals.receivable_total), "amber"],
      ];
    if (mode === "expense")
      return [
        ["Expense Today", rs(totals.expense_today), "red"],
        ["Expense This Month", rs(totals.expense_month), "red"],
        ["Expense This Session", rs(totals.expense_year), "blue"],
        ["Dues To Pay", rs(totals.payable_total), "amber"],
      ];
    if (mode === "ledger")
      return [
        ["Cash Balance", rs(totals.cash_balance), "green"],
        ["Bank / Online Balance", rs(totals.bank_balance), "blue"],
        ["Net Balance (All Time)", rs(totals.balance), totals.balance < 0 ? "red" : "green"],
      ];
    return [
      ["Income This Session", rs(totals.income_year), "green"],
      ["Expense This Session", rs(totals.expense_year), "red"],
      ["Net Balance (All Time)", rs(totals.balance), totals.balance < 0 ? "red" : "blue"],
      ["Dues To Receive", rs(totals.receivable_total), "amber"],
      ["Dues To Pay", rs(totals.payable_total), "amber"],
    ];
  }, [totals, mode]);

  const headHints = useMemo(() => {
    const t = entry.head.trim().toLowerCase();
    return headList.filter((h) => !t || h.toLowerCase().includes(t)).slice(0, 10);
  }, [headList, entry.head]);

  const canCancel = Boolean(cfg.entry);
  const tableHeads = ["S.No", ...shownColumns.map((c) => c.label), ...(canCancel ? ["Action"] : [])];
  let serial = 0;
  const tableRows = (report?.rows || []).map((r) => {
    const bold = Boolean(r._bold);
    const wrap = (node) => (bold ? <b className="text-[#0b2a52]">{node}</b> : node);
    const cells = [
      bold ? "" : ++serial,
      ...shownColumns.map((c) => {
        const text = showCell(c, r[c.key]);
        return c.num ? <span className="block text-right">{wrap(text)}</span> : wrap(text);
      }),
    ];
    if (canCancel) {
      cells.push(
        bold ? (
          ""
        ) : r.entry_id ? (
          <button
            type="button"
            onClick={() => cancelEntry(r)}
            className="flex items-center gap-1 rounded border border-red-300 bg-red-50 px-1.5 py-0.5 text-[10px] font-bold text-red-700 hover:bg-red-100"
            title="Cancel this entry"
          >
            <Ban size={11} /> Cancel
          </button>
        ) : (
          <span className="text-[10px] text-slate-400">auto</span>
        )
      );
    }
    return cells;
  });

  return (
    <>
      <FormShell
        icon={cfg.icon}
        title={cfg.title}
        onClose={onClose}
        onSubmit={(e) => {
          e.preventDefault();
          generate();
        }}
        flash={flash}
        width="1180px"
        footer={
          <>
            {cfg.entry && (
              <ActionButton
                icon={<Save size={14} strokeWidth={2.5} />}
                text={saving ? "Saving..." : cfg.entry === "income" ? "Save Income" : "Save Expense"}
                green
                onClick={saveEntry}
                disabled={saving}
              />
            )}
            <ActionButton icon={<RefreshCw size={14} strokeWidth={2.5} />} text={loading ? "Loading..." : "Show"} submit disabled={loading} />
            <ActionButton icon={<Printer size={14} strokeWidth={2.5} />} text="Print" onClick={print} disabled={!report} />
            <ActionButton icon={<FileDown size={14} strokeWidth={2.5} />} text={busy === "pdf" ? "Preparing..." : "Export PDF"} green onClick={() => download("pdf")} disabled={Boolean(busy)} />
            <ActionButton icon={<FileSpreadsheet size={14} strokeWidth={2.5} />} text={busy === "excel" ? "Preparing..." : "Export Excel"} green onClick={() => download("excel")} disabled={Boolean(busy)} />
            <ActionButton icon={<X size={14} strokeWidth={2.5} />} text="Exit" danger onClick={onClose} />
          </>
        }
      >
        {cards.length > 0 && (
          <div className={`mb-2 grid grid-cols-2 gap-2 ${cards.length >= 5 ? "lg:grid-cols-5" : cards.length === 3 ? "lg:grid-cols-3" : "lg:grid-cols-4"}`}>
            {cards.map(([label, value, tone]) => (
              <StatCard key={label} label={label} value={value} tone={tone} />
            ))}
          </div>
        )}

        {/* ---------- Add Other Income / Expense ---------- */}
        {cfg.entry && (
          <Section
            title={cfg.entry === "income" ? "Add Other Income (donation, rent, grant ...)" : "Add Other Expense (electricity, repair, fuel ...)"}
            icon={<PlusCircle size={13} />}
            className="mb-2"
          >
            <p className="mb-1.5 text-[10px] font-semibold text-[#173b5c]/80">
              {cfg.entry === "income"
                ? "Student fee, transport fee, hostel fee and registration fee come in here by themselves. Use this only for money that is not entered anywhere else."
                : "Store payments, salary and vehicle repair come in here by themselves. Use this only for other bills that the school paid."}
            </p>
            <div className="grid grid-cols-2 gap-x-2 gap-y-2 md:grid-cols-4">
              <Field label="Date" type="date" max={todayISO()} value={entry.date} onChange={setEntryField("date")} />
              <Suggest
                label={cfg.entry === "income" ? "Income Head *" : "Expense Head *"}
                value={entry.head}
                onChange={setEntryField("head")}
                items={headHints}
                getKey={(h) => h}
                onPick={(h) => setEntry((e) => ({ ...e, head: h }))}
                renderItem={(h) => <b>{h}</b>}
                placeholder="Pick or type a head"
              />
              <PartySuggest
                label={cfg.entry === "income" ? "Received From" : "Paid To"}
                type={cfg.entry}
                value={entry.party}
                onChange={setEntryField("party")}
              />
              <Field label="Amount (Rs.) *" type="number" min="0" step="0.01" value={entry.amount} onChange={setEntryField("amount")} />
              <SelectField label="Payment Mode" value={entry.mode} onChange={setEntryField("mode")} options={toOpts(PAYMENT_MODES)} placeholder="Select" />
              <Field label="Cheque / UPI / Ref No" value={entry.referenceNo} onChange={setEntryField("referenceNo")} />
              <StaffSuggest
                label={cfg.entry === "income" ? "Received By" : "Paid By"}
                value={entry.handledBy}
                onChange={setEntryField("handledBy")}
                search={accountApi.searchStaff}
              />
              <TextAreaField label="Details / Remarks" value={entry.details} onChange={setEntryField("details")} rows={1} />
            </div>
          </Section>
        )}

        {/* ---------- report type (Reports screen only) ---------- */}
        {cfg.picker && (
          <Section title="Report Type" icon={<FileText size={13} />} className="mb-2">
            <div className="flex flex-wrap gap-1.5">
              {REPORT_TYPES.map((t) => (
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
        )}

        {/* ---------- filters + search ---------- */}
        <Section title="Filters" icon={<Filter size={13} />} tone="b">
          <div className="grid grid-cols-2 gap-x-2 gap-y-2 md:grid-cols-4 xl:grid-cols-6">
            {!isDues && <SelectField label="Period" value={filters.period} onChange={setNow("period")} options={PERIODS} placeholder="All Dates" />}
            {!isDues && filters.period === "custom" && (
              <>
                <Field label="From Date" type="date" value={filters.from} onChange={setFilter("from")} />
                <Field label="To Date" type="date" value={filters.to} onChange={setFilter("to")} />
              </>
            )}
            <SelectField label="Session" value={filters.session} onChange={setNow("session")} options={toOpts(meta.sessions)} placeholder="All Sessions" />
            {is("daybook", "ledger", "headwise", "monthly") && (
              <SelectField label="Type" value={filters.flow} onChange={setNow("flow")} options={FLOWS} placeholder="Income + Expense" />
            )}
            <SelectField label="Module" value={filters.source} onChange={setNow("source")} options={meta.sources} placeholder="All Modules" />
            {!isDues && (
              <>
                <SelectField label="Head" value={filters.head} onChange={setNow("head")} options={toOpts(meta.heads)} placeholder="All Heads" />
                <SelectField label="Payment Mode" value={filters.paymentMode} onChange={setNow("paymentMode")} options={toOpts(meta.modes)} placeholder="All Modes" />
                <SelectField label="Cash / Bank" value={filters.modeType} onChange={setNow("modeType")} options={ACCOUNTS} placeholder="Both" />
              </>
            )}
            {SORTS[type]?.length > 0 && (
              <SelectField label="Sort" value={filters.sort} onChange={setNow("sort")} options={SORTS[type]} placeholder={isDues ? "Highest due" : "Newest first"} />
            )}
            <div className="col-span-2 min-w-0">
              <Field
                label="Search"
                value={filters.search}
                onChange={setFilter("search")}
                placeholder={isDues ? "Name / admission no / class / bill no" : "Name / voucher no / head / details / reference"}
              />
            </div>
          </div>

          <div className="mt-2 flex gap-2">
            <ActionButton icon={<Search size={14} strokeWidth={2.5} />} text="Show" submit />
            <ActionButton text="Clear Filters" onClick={clearFilters} />
          </div>
        </Section>

        {/* ---------- columns ---------- */}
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

        {/* ---------- result ---------- */}
        {report && (
          <>
            {report.summary?.length > 0 && (
              <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
                {report.summary.map((s, i) => (
                  <StatCard
                    key={s.label}
                    label={s.label}
                    value={s.money ? `Rs. ${inr(s.value)}` : s.value}
                    tone={["blue", "green", "red", "amber", "blue"][i % 5]}
                  />
                ))}
              </div>
            )}

            <Section title={`${report.title} - ${report.total} record${report.total === 1 ? "" : "s"}`} icon={<FileText size={13} />} className="mt-2">
              <p className="mb-1.5 text-[10px] font-semibold text-[#173b5c]">{report.filterSummary.join("   |   ")}</p>
              <DataTable maxHeight="360px" heads={tableHeads} rows={tableRows} empty="No records found for the selected filters." />
              {report.truncated && (
                <p className="mt-1 text-[10px] font-bold text-amber-700">Only the first rows are shown. Use filters to narrow the report.</p>
              )}
            </Section>
          </>
        )}
      </FormShell>

      {printHtml && (
        <PrintPreview
          title={cfg.printTitle}
          html={printHtml}
          pageWidth={shownColumns.length > 6 ? 1123 : 794}
          pageHeight={shownColumns.length > 6 ? 794 : 1123}
          onClose={() => setPrintHtml(null)}
        />
      )}
    </>
  );
}
