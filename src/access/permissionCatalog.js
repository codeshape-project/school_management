/* =========================================================
   WHAT CAN BE GIVEN TO A STAFF LOGIN
   module names = main dashboard sidebar names
   sections     = left-menu items of that module
   aliases      = top-bar names that open the same screen as a left-menu item
========================================================= */

export const PERMISSION_CATALOG = [
  {
    module: "Student",
    sections: ["Enquiry", "Registration", "Student Admission", "Student's Report", "TC", "Complain", "Fee Format", "Fee Dues", "Student Ledger"],
    aliases: {},
  },
  {
    module: "Fee",
    sections: ["Receipt", "Blank Receipt", "Collection Report", "Student Ledger", "Student Admission", "Fee Format", "Fee Dues"],
    aliases: { "Fee Collection Report": "Collection Report", "Dues Report": "Fee Dues" },
  },
  {
    module: "Transport",
    sections: ["Vehicle Master", "Route & Stop Master", "Transport Allotment", "Conveyance Student", "Conveyance Amount", "Transport Collection", "Vehiclewise Student Chart", "Repair & Maintenance"],
    aliases: {
      Transport: "Transport Allotment",
      Reports: "Vehiclewise Student Chart",
      "Conveyance Report": "Conveyance Student",
      "Dues Report": "Conveyance Amount",
      "Collection Report": "Transport Collection",
    },
  },
  {
    module: "Library",
    sections: ["Book Entry", "Member Registration", "Issue Book", "Return Book", "Library Report"],
    aliases: {},
  },
  {
    module: "Hostel",
    sections: ["Hostel Master", "Room Management", "Hostel Allotment", "Hostel Fees", "Hostel Dues", "Hostel Report"],
    aliases: {},
  },
  {
    module: "Store",
    sections: ["Purchase", "Stock", "Issue", "Payment", "Reports"],
    aliases: {},
  },
  {
    module: "Staff & Salary",
    sections: ["Staff Registration", "Staff Attendance", "Salary Entry", "Salary Report", "Staff Report"],
    aliases: {},
  },
  {
    module: "Health",
    sections: ["Health Record", "Add Medicine", "Reports"],
    aliases: {},
  },
  {
    module: "Account",
    sections: ["Income", "Expense", "Ledger", "Reports"],
    aliases: {},
  },
  {
    module: "I-Card",
    sections: ["Student I-Card", "Staff I-Card", "Templates", "Print"],
    aliases: {},
  },
  {
    module: "SMS",
    sections: ["Send SMS", "Templates", "Delivery Report", "Contacts"],
    aliases: {},
  },
  {
    module: "Visitor",
    sections: ["Visitor Entry", "Visitor Pass", "Visit Report", "Search"],
    aliases: {},
  },
  {
    module: "Reports",
    sections: ["All Reports"],
    aliases: {},
  },
];

export const MODULE_NAMES = PERMISSION_CATALOG.map((m) => m.module);

export function catalogFor(moduleName) {
  return PERMISSION_CATALOG.find((m) => m.module === moduleName) || null;
}
