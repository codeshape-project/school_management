import { inr, plain } from "../store/storeUtils";
export { PAYMENT_MODES, toOpts, inr, plain, escapeHtml, fmtDMY } from "../store/storeUtils";

export const PERIODS = [
  { value: "today", label: "Today" },
  { value: "week", label: "This Week" },
  { value: "month", label: "This Month" },
  { value: "year", label: "This Session (Apr - Mar)" },
  { value: "custom", label: "Date Range" },
];

export const FLOWS = [
  { value: "income", label: "Income only" },
  { value: "expense", label: "Expense only" },
];

export const ACCOUNTS = [
  { value: "cash", label: "Cash" },
  { value: "bank", label: "Bank / Online" },
];

const TXN_SORT = [
  { value: "date_asc", label: "Oldest first" },
  { value: "amount_desc", label: "Highest amount" },
  { value: "head", label: "Head (A-Z)" },
  { value: "party", label: "Party (A-Z)" },
];

export const SORTS = {
  daybook: TXN_SORT,
  income: TXN_SORT,
  expense: TXN_SORT,
  ledger: [],
  headwise: [],
  monthly: [],
  receivable: [
    { value: "name", label: "Name (A-Z)" },
    { value: "due_asc", label: "Lowest due" },
  ],
  payable: [
    { value: "name", label: "Name (A-Z)" },
    { value: "due_asc", label: "Lowest due" },
  ],
};

export const REPORT_TYPES = [
  { value: "daybook", label: "Day Book (All)" },
  { value: "income", label: "Income" },
  { value: "expense", label: "Expense" },
  { value: "ledger", label: "Ledger" },
  { value: "headwise", label: "Head Wise Summary" },
  { value: "monthly", label: "Month Wise Summary" },
  { value: "receivable", label: "Dues To Receive" },
  { value: "payable", label: "Dues To Pay" },
];

export const EMPTY_FILTERS = {
  period: "", from: "", to: "", session: "", flow: "", source: "", head: "",
  paymentMode: "", modeType: "", search: "", sort: "",
};

/* how a report cell is shown: money with 2 decimals, counts without trailing zeros */
export function showCell(column, value) {
  if (value === "" || value === null || value === undefined) return "";
  if (column.money) return inr(value);
  if (column.num) return plain(value);
  return value;
}
