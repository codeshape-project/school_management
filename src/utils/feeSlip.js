import { amountInWords, feeTypeFromSession, slashDate, buildReceiptHtml } from "./feeReceipt";

/*
  Fee slip (same design as before) built from a saved receipt.

  receipt = {
    recNo, recDate, session, name, admissionNo, computerId, fatherName, className, section,
    rollNo, category, items: [{ label, amount, discount }], paidMonths, mode, paymentRef,
    paymentDate, bankName, remarks, balanceAmt, docTitle
  }
*/

const n = (v) => {
  const x = Number(String(v ?? "").replace(/,/g, ""));
  return Number.isFinite(x) ? x : 0;
};
const clean = (v) => String(v ?? "").trim();

const REF_TEXT = { Cheque: "Cheque No", "Net Banking": "Transaction ID", UPI: "Transaction ID", Card: "Ref No", DD: "DD No" };

export function feeSlipData(receipt) {
  const items = [];
  let cleared = 0;
  let discount = 0;

  (receipt.items || []).forEach((it) => {
    if (n(it.amount) <= 0) return;
    items.push({ label: clean(it.label) || "Fee Payment", amount: n(it.amount) });
    cleared += n(it.amount);
    discount += n(it.discount);
  });
  if (discount > 0) items.push({ label: "Less: Cash Discount", amount: -discount });

  const paid = Math.round((cleared - discount) * 100) / 100;

  const details = [];
  if (clean(receipt.paidMonths)) details.push(`Paid Months : ${clean(receipt.paidMonths)}`);

  // the payment line shows only what was really chosen on the form
  const mode = clean(receipt.mode);
  if (mode) {
    const parts = [`${mode} Amount : ${paid.toFixed(2)}`];
    if (clean(receipt.paymentRef)) parts.push(`${REF_TEXT[mode] || "Reference"} : ${clean(receipt.paymentRef)}`);
    if (clean(receipt.paymentDate)) parts.push(`Date : ${slashDate(receipt.paymentDate)}`);
    if (clean(receipt.bankName)) parts.push(`Bank Name : ${clean(receipt.bankName)}`);
    details.push(parts.join(", "));
  }

  const notes = [];
  if (clean(receipt.remarks)) notes.push(`Remarks : ${clean(receipt.remarks)}`);
  if (n(receipt.balanceAmt) > 0) notes.push(`Outstanding Fees : ${n(receipt.balanceAmt)}`);
  if (notes.length) details.push(notes.join(", "));

  return {
    recNo: receipt.recNo || "-",
    admNo: receipt.admissionNo || "-",
    date: slashDate(receipt.recDate),
    className: receipt.className || "-",
    section: receipt.section || "-",
    studentId: receipt.computerId || "-",
    category: receipt.category || "-",
    rollNo: receipt.rollNo || "-",
    feeType: feeTypeFromSession(receipt.session),
    fatherName: receipt.fatherName || "-",
    name: receipt.name || "-",
    items,
    total: paid,
    inWords: amountInWords(paid),
    details,
    docTitle: receipt.docTitle,
    sheet: "a4-half", // A4 landscape paper, the vertical slip on its left half
  };
}

export const feeSlipHtml = (receipt) => buildReceiptHtml(feeSlipData(receipt));
