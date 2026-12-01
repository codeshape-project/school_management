// // export const SOURCE_CONFIG = {
// //   enquiries: { table:'enquiries', label:'Enquiries' }, registrations:{table:'registrations',label:'Registrations'},
// //   students:{table:'students',label:'Students'}, complaints:{table:'complaints',label:'Complaints'},
// //   transfer_certificates:{table:'transfer_certificates',label:'Transfer Certificates'}, fee_formats:{table:'fee_formats',label:'Fee Formats'},
// //   fee_dues:{table:'fee_dues',label:'Fee Dues'}, fee_receipts:{table:'fee_receipts',label:'Fee Receipts'},
// //   fee_payments:{table:'fee_payments',label:'Fee Payments'}, fee_blank_receipts:{table:'fee_blank_receipts',label:'Blank Receipts'},
// //   transport_allotments:{table:'transport_allotments',label:'Transport Allotments'}, conveyance_students:{table:'conveyance_students',label:'Conveyance Students'},
// //   conveyance_amounts:{table:'conveyance_amounts',label:'Conveyance Amounts'}
// // };
// // export const DEFAULT_SOURCES=Object.keys(SOURCE_CONFIG);

// export const SOURCE_CONFIG = {
//   enquiries: {
//     label: "Enquiries",
//     table: "enquiries",
//   },

//   registrations: {
//     label: "Registrations",
//     table: "registrations",
//   },

//   students: {
//     label: "Students",
//     table: "students",
//   },

//   complaints: {
//     label: "Complaints",
//     table: "complaints",
//   },

//   transfer_certificates: {
//     label: "Transfer Certificates",
//     table: "transfer_certificates",
//   },

//   fee_formats: {
//     label: "Fee Formats",
//     table: "fee_formats",
//   },

//   fee_dues: {
//     label: "Fee Dues",
//     table: "fee_dues",
//   },

//   fee_receipts: {
//     label: "Fee Receipts",
//     table: "fee_receipts",
//   },

//   fee_payments: {
//     label: "Fee Payments",
//     table: "fee_payments",
//   },

//   fee_blank_receipts: {
//     label: "Blank Receipts",
//     table: "fee_blank_receipts",
//   },

//   transport_allotments: {
//     label: "Transport Allotments",
//     table: "transport_allotments",
//   },

//   conveyance_students: {
//     label: "Conveyance Students",
//     table: "conveyance_students",
//   },

//   conveyance_amounts: {
//     label: "Conveyance Amounts",
//     table: "conveyance_amounts",
//   },
// };

// export const DEFAULT_SOURCES = [
//   "students",
// ];

// Report sections (group) -> report types (source) -> DB table

/* =========================================================
   STAFF & SALARY report settings
   These tables use the same columns as every other module, so the
   common report (filters, selected columns, print, PDF, Excel) works.
   class_name = Department, section = Designation
========================================================= */

const DEPARTMENTS = [
  "Teaching", "Administration", "Accounts", "Library", "Transport", "Hostel",
  "Laboratory", "Sports", "Computer / IT", "Housekeeping", "Security",
];

const DESIGNATIONS = [
  "Principal", "Vice Principal", "Coordinator", "PGT Teacher", "TGT Teacher",
  "PRT Teacher", "Nursery Teacher", "Clerk", "Accountant", "Librarian",
  "Lab Assistant", "Computer Operator", "Driver", "Conductor", "Warden",
  "Nurse", "Peon", "Guard", "Cook", "Sweeper",
];

const STAFF_FIELD_LABELS = {
  staffId: "Staff ID", staffType: "Staff Type", fatherName: "Father / Husband Name",
  dateOfBirth: "Date Of Birth", joiningDate: "Joining Date", alternateMobile: "Alternate Mobile",
  aadhaarNo: "Aadhaar No", panNo: "PAN No", pfNo: "PF / UAN No", ifscCode: "IFSC Code",
  accountNo: "Account No", bankName: "Bank Name",
  basicSalary: "Basic Salary", hra: "HRA", da: "DA", ta: "TA",
  otherAllowance: "Other Allowance", grossSalary: "Gross Salary",
  pf: "PF", esi: "ESI", tds: "TDS", professionalTax: "Professional Tax",
  otherDeduction: "Other Deduction", advance: "Advance Recovery",
  lopDays: "LOP Days", lopDeduction: "LOP Deduction",
  totalDeductions: "Total Deductions", netSalary: "Net Salary",
  month: "Month No", monthName: "Month", paymentDate: "Payment Date", paymentRef: "Payment Reference",
  workingDays: "Working Days", presentDays: "Present Days", halfDays: "Half Days",
  paidLeaveDays: "Paid Leave Days", paidDays: "Paid Days", absentDays: "Absent Days",
};

const STAFF_FIELDS = [
  "staffType", "fatherName", "gender", "dateOfBirth", "maritalStatus", "bloodGroup", "category",
  "qualification", "experience", "email", "alternateMobile", "address", "city", "state", "pincode",
  "aadhaarNo", "panNo", "pfNo", "bankName", "accountNo", "ifscCode", "joiningDate",
  "basicSalary", "hra", "da", "ta", "otherAllowance", "grossSalary",
  "pf", "esi", "professionalTax", "tds", "otherDeduction", "totalDeductions", "netSalary", "remarks",
];

const ATTENDANCE_FIELDS = [
  "staffId", "month", "monthName", "year", "workingDays", "presentDays", "halfDays",
  "paidLeaveDays", "paidDays", "absentDays", "remarks",
];

const SALARY_FIELDS = [
  "staffId", "month", "monthName", "year", "fatherName", "joiningDate", "bankName", "accountNo",
  "panNo", "pfNo", "workingDays", "paidDays", "lopDays",
  "basicSalary", "hra", "da", "ta", "otherAllowance", "grossSalary",
  "pf", "esi", "professionalTax", "tds", "advance", "otherDeduction", "lopDeduction",
  "totalDeductions", "netSalary", "paymentDate", "paymentRef", "remarks",
];

const STAFF_COMMON = {
  fieldLabels: STAFF_FIELD_LABELS,
  masterLists: false, // do not mix in the student class / section lists
  defaultClasses: DEPARTMENTS,
  defaultSections: DESIGNATIONS,
};

const STAFF_MASTER_UI = {
  ...STAFF_COMMON,
  labels: {
    record_no: "Staff ID", class_name: "Department", section: "Designation",
    phone: "Mobile", event_date: "Joining Date",
  },
  hidden: ["admission_no", "payment_mode", "vehicle_no", "route_name"],
  knownFields: STAFF_FIELDS,
  defaultColumns: ["record_no", "name", "class_name", "section", "phone", "event_date", "status", "f:staffType"],
  dateLabel: "Joining date",
  filters: { labels: { className: "Department", section: "Designation" }, hide: ["paymentMode"] },
};

const STAFF_ATTENDANCE_UI = {
  ...STAFF_COMMON,
  labels: {
    record_no: "Record No", admission_no: "Staff ID", class_name: "Department",
    section: "Designation", phone: "Mobile", event_date: "Month Start",
  },
  hidden: ["payment_mode", "vehicle_no", "route_name", "status"],
  knownFields: ATTENDANCE_FIELDS,
  defaultColumns: [
    "admission_no", "name", "class_name", "section", "f:monthName", "f:year",
    "f:workingDays", "f:paidDays", "f:absentDays",
  ],
  dateLabel: "Month start date",
  filters: { labels: { className: "Department", section: "Designation" }, hide: ["paymentMode", "status"] },
};

const STAFF_SALARY_UI = {
  ...STAFF_COMMON,
  labels: {
    record_no: "Slip No", admission_no: "Staff ID", class_name: "Department",
    section: "Designation", phone: "Mobile", event_date: "Payment Date",
  },
  hidden: ["vehicle_no", "route_name"],
  knownFields: SALARY_FIELDS,
  defaultColumns: [
    "record_no", "admission_no", "name", "class_name", "section", "f:monthName", "f:year",
    "f:grossSalary", "f:totalDeductions", "f:netSalary", "payment_mode", "status",
  ],
  dateLabel: "Payment date",
  filters: { labels: { className: "Department", section: "Designation" }, hide: [] },
};

/* =========================================================
   OTHER MODULES  (Store, Account, Library, Hostel, Health, Transport)
   Each report reads a database view (see migrations/reports/030_report_views.sql)
   that has the same columns as every other report table, so the filters,
   column picker, print, PDF and Excel all work the same way.
   Columns with the "f:" prefix are the extra details of that module.
========================================================= */
const NO_BASE = ["section", "phone", "admission_no", "payment_mode", "vehicle_no", "route_name"];
const without = (...keep) => NO_BASE.filter((k) => !keep.includes(k));

const mod = ({ labels = {}, hidden = NO_BASE, known = [], fl = {}, cols, date, cls, sec, hideFilters = [] }) => ({
  masterLists: false, // class / section drop-downs show only what is really in this report
  defaultClasses: [],
  defaultSections: [],
  labels,
  hidden,
  fieldLabels: fl,
  knownFields: known,
  defaultColumns: cols,
  dateLabel: date,
  filters: { labels: { className: cls || "Class", section: sec || "Section" }, hide: hideFilters },
});

/* ---------- Store ---------- */
const STORE_STOCK = mod({
  labels: { record_no: "Item No", name: "Item Name", class_name: "Category", event_date: "Added On" },
  hidden: NO_BASE,
  known: ["quantity", "reorder_level", "last_rate", "stock_value", "low_stock", "remarks"],
  fl: { quantity: "Quantity In Stock", reorder_level: "Reorder Level", last_rate: "Last Rate", stock_value: "Stock Amount", low_stock: "Low Stock" },
  cols: ["record_no", "name", "class_name", "f:quantity", "f:reorder_level", "f:last_rate", "f:stock_value", "f:low_stock", "status"],
  date: "Added date", cls: "Category", hideFilters: ["section", "paymentMode"],
});
const STORE_PURCHASES = mod({
  labels: { record_no: "Purchase No", name: "Supplier", phone: "Supplier Phone", admission_no: "Bill No", event_date: "Purchase Date" },
  hidden: ["class_name", "section", "vehicle_no", "route_name"],
  known: ["items", "subtotal", "discount", "tax", "other_charges", "total", "paid_amount", "due_amount", "ordered_by", "received_by", "received_date", "paid_by", "remarks"],
  fl: { subtotal: "Sub Total", other_charges: "Other Charges", total: "Total Amount", paid_amount: "Paid Amount", due_amount: "Due Amount", ordered_by: "Ordered By", received_by: "Received By", received_date: "Received Date", paid_by: "Paid By" },
  cols: ["record_no", "event_date", "name", "admission_no", "f:items", "f:total", "f:paid_amount", "f:due_amount", "payment_mode", "status"],
  date: "Purchase date", hideFilters: ["className", "section"],
});
const STORE_PAYMENTS = mod({
  labels: { record_no: "Purchase No", name: "Supplier", phone: "Supplier Phone", admission_no: "Bill No", event_date: "Payment Date", status: "Purchase Status" },
  hidden: ["class_name", "section", "vehicle_no", "route_name"],
  known: ["amount_paid", "reference_no", "paid_by", "bill_total", "bill_due", "remarks"],
  fl: { amount_paid: "Amount Paid", reference_no: "Reference No", paid_by: "Paid By", bill_total: "Bill Total Amount", bill_due: "Bill Due Amount" },
  cols: ["event_date", "record_no", "name", "admission_no", "f:amount_paid", "payment_mode", "f:reference_no", "f:paid_by", "f:bill_due"],
  date: "Payment date", hideFilters: ["className", "section"],
});
const STORE_ISSUES = mod({
  labels: { record_no: "Issue No", name: "Issued To", class_name: "Issued To Type", event_date: "Issue Date" },
  hidden: NO_BASE,
  known: ["issued_by", "purpose", "items", "total_quantity"],
  fl: { issued_by: "Issued By", total_quantity: "Total Quantity" },
  cols: ["record_no", "event_date", "name", "class_name", "f:items", "f:total_quantity", "f:issued_by", "f:purpose", "status"],
  date: "Issue date", cls: "Issued To Type", hideFilters: ["section", "paymentMode"],
});

/* ---------- Account ---------- */
const ACCOUNT_COMMON = {
  hidden: ["section", "phone", "vehicle_no", "route_name", "status"],
  known: ["type", "module", "head", "amount", "income_amount", "expense_amount", "details", "reference_no", "received_or_paid_by", "remarks"],
  cls: "Class / Vehicle", hideFilters: ["section", "status"],
};
const ACCOUNT_INCOME = mod({
  ...ACCOUNT_COMMON,
  labels: { record_no: "Receipt / Voucher No", name: "Received From", class_name: "Class / Vehicle", admission_no: "Adm No", event_date: "Date" },
  fl: { module: "Module", head: "Income Head", amount: "Amount", reference_no: "Reference No", received_or_paid_by: "Received By" },
  cols: ["event_date", "record_no", "name", "class_name", "f:module", "f:head", "f:details", "payment_mode", "f:amount"],
  date: "Receipt date",
});
const ACCOUNT_EXPENSE = mod({
  ...ACCOUNT_COMMON,
  labels: { record_no: "Voucher / Bill No", name: "Paid To", class_name: "Class / Vehicle", admission_no: "Staff ID", event_date: "Date" },
  fl: { module: "Module", head: "Expense Head", amount: "Amount", reference_no: "Reference No", received_or_paid_by: "Paid By" },
  cols: ["event_date", "record_no", "name", "f:module", "f:head", "f:details", "payment_mode", "f:amount"],
  date: "Voucher date",
});
const ACCOUNT_DAYBOOK = mod({
  hidden: ["section", "phone", "vehicle_no", "route_name"],
  labels: { record_no: "Voucher / Receipt No", name: "Party", class_name: "Class / Vehicle", admission_no: "Adm No / Staff ID", event_date: "Date", status: "Type" },
  known: ["type", "module", "head", "amount", "income_amount", "expense_amount", "details", "reference_no", "received_or_paid_by", "remarks"],
  fl: { module: "Module", head: "Head", amount: "Amount", income_amount: "Income Amount (In)", expense_amount: "Expense Amount (Out)", reference_no: "Reference No", received_or_paid_by: "Received / Paid By" },
  cols: ["event_date", "record_no", "status", "f:module", "f:head", "name", "f:details", "payment_mode", "f:income_amount", "f:expense_amount"],
  date: "Date", cls: "Class / Vehicle", hideFilters: ["section"],
});

/* ---------- Library ---------- */
const LIBRARY_BOOKS = mod({
  labels: { record_no: "Book No", name: "Book Title", class_name: "Category", section: "Shelf No", admission_no: "ISBN", event_date: "Added On" },
  hidden: ["phone", "payment_mode", "vehicle_no", "route_name"],
  known: ["author", "publisher", "total_quantity", "available_quantity", "issued_quantity"],
  fl: { total_quantity: "Total Copies", available_quantity: "Available Copies", issued_quantity: "Issued Copies" },
  cols: ["record_no", "name", "f:author", "class_name", "section", "f:total_quantity", "f:available_quantity", "f:issued_quantity", "status"],
  date: "Added date", cls: "Category", sec: "Shelf No", hideFilters: ["paymentMode"],
});
const LIBRARY_ISSUES = mod({
  labels: { record_no: "Issue No", name: "Student", admission_no: "Student Record No", event_date: "Issue Date" },
  hidden: ["phone", "payment_mode", "vehicle_no", "route_name"],
  known: ["book_no", "book_title", "issued_by", "issued_quantity", "returned_quantity", "outstanding_quantity", "due_date", "overdue_days", "remarks"],
  fl: { book_no: "Book No", book_title: "Book Title", issued_by: "Issued By (Librarian)", due_date: "Due Date", overdue_days: "Overdue Days" },
  cols: ["record_no", "event_date", "name", "class_name", "section", "f:book_no", "f:book_title", "f:issued_quantity", "f:due_date", "f:outstanding_quantity", "f:overdue_days", "status"],
  date: "Issue date", hideFilters: ["paymentMode"],
});
const LIBRARY_RETURNS = mod({
  labels: { record_no: "Issue No", name: "Student", admission_no: "Student Record No", event_date: "Return Date" },
  hidden: ["phone", "payment_mode", "vehicle_no", "route_name"],
  known: ["book_no", "book_title", "received_by", "returned_quantity", "issue_date", "due_date", "remarks"],
  fl: { book_no: "Book No", book_title: "Book Title", received_by: "Received By (Librarian)", issue_date: "Issue Date", due_date: "Due Date" },
  cols: ["record_no", "event_date", "name", "class_name", "section", "f:book_no", "f:book_title", "f:returned_quantity", "f:issue_date", "f:due_date"],
  date: "Return date", hideFilters: ["paymentMode", "status"],
});
const LIBRARY_MEMBERS = mod({
  labels: { record_no: "Member No", name: "Member Name", class_name: "Designation", event_date: "Added On" },
  hidden: ["section", "admission_no", "payment_mode", "vehicle_no", "route_name"],
  known: ["email"],
  fl: { email: "Email" },
  cols: ["record_no", "name", "class_name", "phone", "f:email", "status"],
  date: "Added date", cls: "Designation", hideFilters: ["section", "paymentMode"],
});

/* ---------- Hostel ---------- */
const HOSTEL_ALLOTMENTS = mod({
  labels: { record_no: "Allotment No", name: "Student", event_date: "Join Date" },
  hidden: ["phone", "payment_mode", "vehicle_no", "route_name"],
  known: ["father_name", "hostel", "room_no", "bed_no", "roll_no", "category", "monthly_fee", "security_deposit", "vacate_date", "remarks"],
  fl: { father_name: "Father Name", room_no: "Room No", bed_no: "Bed No", monthly_fee: "Monthly Fee", security_deposit: "Security Deposit Amount", vacate_date: "Vacate Date" },
  cols: ["record_no", "name", "class_name", "section", "f:hostel", "f:room_no", "f:bed_no", "event_date", "f:monthly_fee", "status"],
  date: "Join date", hideFilters: ["paymentMode"],
});
const HOSTEL_RECEIPTS = mod({
  labels: { record_no: "Receipt No", name: "Student", event_date: "Receipt Date" },
  hidden: ["phone", "vehicle_no", "route_name", "status"],
  known: ["hostel", "room_no", "pay_for", "paid_months", "amount_paid", "cash_discount", "balance_after", "payment_ref", "remarks"],
  fl: { room_no: "Room No", pay_for: "Pay For", paid_months: "Paid Months", amount_paid: "Amount Paid", cash_discount: "Cash Discount", balance_after: "Balance After Payment", payment_ref: "Payment Reference" },
  cols: ["record_no", "event_date", "name", "class_name", "section", "f:hostel", "f:pay_for", "f:paid_months", "f:amount_paid", "payment_mode", "f:balance_after"],
  date: "Receipt date", hideFilters: ["status"],
});
const HOSTEL_ROOMS = mod({
  labels: { record_no: "Hostel / Room", name: "Hostel", class_name: "Room Type", section: "Floor", phone: "Warden Phone", event_date: "Added On" },
  hidden: ["admission_no", "payment_mode", "vehicle_no", "route_name"],
  known: ["hostel_type", "warden", "beds", "occupied", "vacant", "monthly_fee"],
  fl: { hostel_type: "Hostel Type", warden: "Warden", beds: "Beds", occupied: "Occupied Beds", vacant: "Vacant Beds", monthly_fee: "Monthly Fee" },
  cols: ["record_no", "name", "class_name", "section", "f:beds", "f:occupied", "f:vacant", "f:monthly_fee", "status"],
  date: "Added date", cls: "Room Type", sec: "Floor", hideFilters: ["paymentMode"],
});

/* ---------- Health ---------- */
const HEALTH_VISITS = mod({
  labels: { record_no: "Visit No", name: "Patient", event_date: "Visit Date" },
  hidden: ["phone", "payment_mode", "vehicle_no", "route_name"],
  known: ["person_type", "visit_time", "father_name", "roll_no", "problem", "temperature", "outcome", "medicines"],
  fl: { person_type: "Student / Staff", visit_time: "Visit Time", father_name: "Father Name", roll_no: "Roll No", temperature: "Temperature" },
  cols: ["record_no", "event_date", "f:person_type", "name", "class_name", "section", "f:problem", "f:temperature", "f:outcome", "f:medicines", "status"],
  date: "Visit date", hideFilters: ["paymentMode"],
});
const HEALTH_MEDICINES = mod({
  labels: { record_no: "Medicine No", name: "Medicine", class_name: "Category", admission_no: "Batch No", event_date: "Added On" },
  hidden: ["section", "phone", "payment_mode", "vehicle_no", "route_name"],
  known: ["manufacturer", "quantity", "reorder_level", "low_stock", "remarks"],
  fl: { quantity: "Quantity In Stock", reorder_level: "Reorder Level", low_stock: "Low Stock" },
  cols: ["record_no", "name", "class_name", "f:manufacturer", "admission_no", "f:quantity", "f:reorder_level", "f:low_stock", "status"],
  date: "Added date", cls: "Category", hideFilters: ["section", "paymentMode"],
});

/* ---------- Transport (new module) ---------- */
const TR_VEHICLES = mod({
  labels: { record_no: "Vehicle No", name: "Driver", class_name: "Vehicle Type", phone: "Driver Phone", event_date: "Added On" },
  hidden: ["section", "admission_no", "payment_mode", "route_name", "vehicle_no"],
  known: ["model", "capacity", "driver_license", "conductor_name", "conductor_phone", "insurance_expiry", "fitness_expiry", "permit_expiry"],
  fl: { driver_license: "Driver License", conductor_name: "Conductor", conductor_phone: "Conductor Phone", insurance_expiry: "Insurance Expiry", fitness_expiry: "Fitness Expiry", permit_expiry: "Permit Expiry" },
  cols: ["record_no", "class_name", "f:model", "f:capacity", "name", "phone", "f:conductor_name", "f:insurance_expiry", "f:fitness_expiry", "f:permit_expiry", "status"],
  date: "Added date", cls: "Vehicle Type", hideFilters: ["section", "paymentMode"],
});
const TR_ALLOTMENTS = mod({
  labels: { record_no: "Allotment No", name: "Student", event_date: "Allotment Date" },
  hidden: ["payment_mode"],
  known: ["father_name", "stop", "seat_no", "monthly_fee", "total_payable", "total_paid", "total_due", "address", "valid_from", "valid_to", "remarks"],
  fl: { father_name: "Father Name", stop: "Pickup Stop", seat_no: "Seat No", monthly_fee: "Monthly Fee", total_payable: "Total Payable Amount", total_paid: "Total Paid Amount", total_due: "Total Due Amount", valid_from: "Valid From", valid_to: "Valid To" },
  cols: ["record_no", "name", "class_name", "section", "vehicle_no", "route_name", "f:stop", "f:monthly_fee", "f:total_paid", "f:total_due", "status"],
  date: "Allotment date", hideFilters: ["paymentMode"],
});
const TR_PAYMENTS = mod({
  labels: { record_no: "Receipt No", name: "Student", event_date: "Receipt Date" },
  hidden: [],
  known: ["amount_paid", "reference_no", "months", "remarks"],
  fl: { amount_paid: "Amount Paid", reference_no: "Reference No", months: "Months Paid" },
  cols: ["record_no", "event_date", "name", "class_name", "section", "vehicle_no", "route_name", "f:months", "f:amount_paid", "payment_mode", "status"],
  date: "Receipt date",
});
const TR_MAINTENANCE = mod({
  labels: { record_no: "Record No", name: "Vendor / Workshop", class_name: "Service Type", event_date: "Service Date" },
  hidden: ["section", "phone", "admission_no", "payment_mode", "route_name"],
  known: ["description", "cost", "next_due_date"],
  fl: { description: "Work Done", cost: "Cost Amount", next_due_date: "Next Due Date" },
  cols: ["record_no", "event_date", "vehicle_no", "class_name", "name", "f:description", "f:cost", "f:next_due_date"],
  date: "Service date", cls: "Service Type", hideFilters: ["section", "paymentMode", "status"],
});

export const REPORT_GROUPS = [
  {
    key: "student",
    label: "Student",
    sources: [
      { key: "enquiries", label: "Student Enquiry", table: "enquiries" },
      { key: "registrations", label: "Registration", table: "registrations" },
      { key: "students", label: "Admission / Students", table: "students" },
      { key: "complaints", label: "Complaints", table: "complaints" },
      { key: "transfer_certificates", label: "Transfer Certificate", table: "transfer_certificates" },
    ],
  },
  {
    key: "fee",
    label: "Fee",
    sources: [
      { key: "fee_formats", label: "Fee Format", table: "fee_formats" },
      { key: "fee_dues", label: "Fee Dues", table: "fee_dues" },
      { key: "fee_receipts", label: "Fee Receipts / Collection", table: "fee_receipts" },
      { key: "fee_payments", label: "Fee Payments / Ledger", table: "fee_payments" },
      { key: "fee_blank_receipts", label: "Blank Receipts", table: "fee_blank_receipts" },
    ],
  },
  {
    key: "transport",
    label: "Transport",
    sources: [
      { key: "transport_allotments", label: "Transport Allotment", table: "transport_allotments" },
      { key: "conveyance_students", label: "Conveyance Students", table: "conveyance_students" },
      { key: "conveyance_amounts", label: "Conveyance Amounts", table: "conveyance_amounts" },
      { key: "tr_allotments", label: "Student Transport Allotments", table: "rpt_tr_allotments", ...TR_ALLOTMENTS },
      { key: "tr_payments", label: "Transport Fee Receipts", table: "rpt_tr_payments", ...TR_PAYMENTS },
      { key: "tr_vehicles", label: "Vehicles & Drivers", table: "rpt_tr_vehicles", ...TR_VEHICLES },
      { key: "tr_maintenance", label: "Vehicle Maintenance", table: "rpt_tr_maintenance", ...TR_MAINTENANCE },
    ],
  },
  {
    key: "staff",
    label: "Staff & Salary",
    sources: [
      { key: "staff_master", label: "Staff Master", table: "staff", ...STAFF_MASTER_UI },
      { key: "staff_attendance", label: "Staff Attendance", table: "staff_attendance", ...STAFF_ATTENDANCE_UI },
      { key: "staff_salary", label: "Salary", table: "staff_salary", ...STAFF_SALARY_UI },
    ],
  },
  {
    key: "store",
    label: "Store",
    sources: [
      { key: "store_stock", label: "Stock / Items", table: "rpt_store_stock", ...STORE_STOCK },
      { key: "store_purchases", label: "Purchases", table: "rpt_store_purchases", ...STORE_PURCHASES },
      { key: "store_payments", label: "Supplier Payments", table: "rpt_store_payments", ...STORE_PAYMENTS },
      { key: "store_issues", label: "Issue / Distribution", table: "rpt_store_issues", ...STORE_ISSUES },
    ],
  },
  {
    key: "account",
    label: "Account",
    sources: [
      { key: "account_income", label: "Income", table: "rpt_account_income", ...ACCOUNT_INCOME },
      { key: "account_expense", label: "Expense", table: "rpt_account_expense", ...ACCOUNT_EXPENSE },
      { key: "account_daybook", label: "Day Book (Income + Expense)", table: "rpt_account_daybook", ...ACCOUNT_DAYBOOK },
    ],
  },
  {
    key: "library",
    label: "Library",
    sources: [
      { key: "library_books", label: "Books / Stock", table: "rpt_library_books", ...LIBRARY_BOOKS },
      { key: "library_issues", label: "Issue Register", table: "rpt_library_issues", ...LIBRARY_ISSUES },
      { key: "library_returns", label: "Returns", table: "rpt_library_returns", ...LIBRARY_RETURNS },
      { key: "library_members", label: "Members", table: "rpt_library_members", ...LIBRARY_MEMBERS },
    ],
  },
  {
    key: "hostel",
    label: "Hostel",
    sources: [
      { key: "hostel_allotments", label: "Allotments", table: "rpt_hostel_allotments", ...HOSTEL_ALLOTMENTS },
      { key: "hostel_receipts", label: "Fee Receipts", table: "rpt_hostel_receipts", ...HOSTEL_RECEIPTS },
      { key: "hostel_rooms", label: "Hostels & Rooms", table: "rpt_hostel_rooms", ...HOSTEL_ROOMS },
    ],
  },
  {
    key: "health",
    label: "Health",
    sources: [
      { key: "health_visits", label: "Health Visits", table: "rpt_health_visits", ...HEALTH_VISITS },
      { key: "health_medicines", label: "Medicines", table: "rpt_health_medicines", ...HEALTH_MEDICINES },
    ],
  },
];

export const SOURCE_CONFIG = Object.fromEntries(
  REPORT_GROUPS.flatMap((group) =>
    group.sources.map((source) => [
      source.key,
      { ...source, group: group.key },
    ])
  )
);

// legacy names that older screens might still send
SOURCE_CONFIG.admissions = SOURCE_CONFIG.students;

export const DEFAULT_SOURCES = ["students"];

