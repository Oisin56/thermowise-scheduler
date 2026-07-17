#!/usr/bin/env node
// Fires a CloudMailin-shaped webhook at /api/inbound to exercise multi-job
// (batch) ingestion end-to-end.
//
// It builds a sample .xlsx in memory (~10 rows, deliberately awkward column
// headings, one row with no address AND no eircode, and two rows that duplicate
// earlier job_refs), base64-encodes it into the payload, and POSTs it.
//
// Usage:
//   node scripts/test-inbound-batch.mjs [--single] [URL] [SECRET]
//   URL    defaults to http://localhost:3000
//   SECRET defaults to $CLOUDMAILIN_WEBHOOK_SECRET
//
//   --single  sends a plain single-job email (no attachment) instead, to
//             confirm the ordinary path still lands one draft as before.
//
// After running, open /inbox: the batch appears as one card
// ("10 jobs from EnergyFirst OSS · attachment jobs_wk29.xlsx") with the missing
// -address row flagged "Needs attention" and the two repeats "Already in system".

import * as XLSX from "xlsx";

const args = process.argv.slice(2);
const single = args.includes("--single");
const positional = args.filter((a) => !a.startsWith("--"));
const URL = positional[0] || process.env.URL || "http://localhost:3000";
const SECRET = positional[1] || process.env.CLOUDMAILIN_WEBHOOK_SECRET || "";

if (!SECRET) {
  console.error(
    "No secret. Pass it as the 2nd arg or set CLOUDMAILIN_WEBHOOK_SECRET.",
  );
  process.exit(1);
}

const messageId = `<test-${Date.now()}-${Math.random().toString(36).slice(2)}@thermowise.test>`;

function buildXlsxBase64() {
  // Quirky, non-obvious headings — exercises the column-mapping prompt.
  const rows = [
    ["Job No", "Customer Name", "Site Address", "Eircode", "Loft m2", "Cavity m2", "Contact Mobile", "Notes"],
    ["EF-3001", "Mary Kelly", "12 Oak Rd, Tullamore, Co. Offaly", "R35 AB12", 60, "", "087 111 1111", "attic top-up"],
    ["EF-3002", "John Doyle", "5 Elm St, Athlone, Co. Westmeath", "N37 CD34", "", 95, "086 222 2222", "cavity pump"],
    ["EF-3003", "Paddy Nolan", "9 Birch Ave, Nenagh, Co. Tipperary", "E45 EF56", 70, 110, "083 333 3333", "attic + walls"],
    ["EF-3004", "", "", "", 55, "", "", "NO ADDRESS — should be flagged for attention"],
    ["EF-3005", "Sinead Ryan", "Canal View (6 units), Portarlington, Co. Laois", "R32 GH78", 300, 240, "", "6-unit new build"],
    ["EF-3006", "Tom Burke", "22 Maple Dr, Roscrea, Co. Tipperary", "E53 IJ90", 80, "", "085 555 5555", ""],
    ["EF-3007", "Anne Fahy", "3 Cedar Cl, Portlaoise, Co. Laois", "R32 KL12", "", 130, "086 666 6666", ""],
    ["EF-3008", "Liam Walsh", "7 Willow Way, Mullingar, Co. Westmeath", "N91 MN34", 90, 120, "087 777 7777", ""],
    ["EF-3001", "Mary Kelly", "12 Oak Rd, Tullamore, Co. Offaly", "R35 AB12", 60, "", "087 111 1111", "DUPLICATE of the first row"],
    ["EF-3002", "John Doyle", "5 Elm St, Athlone, Co. Westmeath", "N37 CD34", "", 95, "086 222 2222", "DUPLICATE of the second row"],
  ];
  const ws = XLSX.utils.aoa_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Week 29");
  const buf = XLSX.write(wb, { type: "buffer", bookType: "xlsx" });
  return Buffer.from(buf).toString("base64");
}

let payload;
if (single) {
  payload = {
    envelope: { from: "dispatch@energyfirst.ie", to: "thermowise@cloudmailin.net" },
    headers: {
      from: "EnergyFirst OSS <dispatch@energyfirst.ie>",
      to: "ThermoWise <thermowise@cloudmailin.net>",
      message_id: messageId,
      subject: "New job — EF-9001, Birr",
    },
    plain:
      "Hi,\n\nOne job to schedule.\nRef: EF-9001\nHomeowner: Kevin Brennan\nPhone: 087 100 2001\nAddress: Main St, Cloghan, Co. Offaly\nEircode: R42 AB11\nAttic: 100 sqm.\n\nThanks,\nEnergyFirst",
    html: null,
    reply_plain: null,
    attachments: [],
  };
} else {
  payload = {
    envelope: { from: "dispatch@energyfirst.ie", to: "thermowise@cloudmailin.net" },
    headers: {
      from: "EnergyFirst OSS <dispatch@energyfirst.ie>",
      to: "ThermoWise <thermowise@cloudmailin.net>",
      message_id: messageId,
      subject: "Week 29 job allocations (10) — see attached",
    },
    plain:
      "Hi ThermoWise,\n\nPlease schedule the attached week-29 allocations. Contractor: EnergyFirst OSS. All attic figures are 300mm top-ups unless the row says otherwise. Confirm directly with each homeowner.\n\nThanks,\nEnergyFirst OSS",
    html: null,
    reply_plain: null,
    attachments: [
      {
        file_name: "jobs_wk29.xlsx",
        content_type:
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        disposition: "attachment",
        content: buildXlsxBase64(),
      },
    ],
  };
  payload.attachments[0].size = Buffer.from(
    payload.attachments[0].content,
    "base64",
  ).length;
}

const url = `${URL.replace(/\/$/, "")}/api/inbound?token=${encodeURIComponent(SECRET)}`;
console.log(`POST ${url}`);
console.log(`Mode: ${single ? "single job (control)" : "batch (10-row xlsx)"}`);

const res = await fetch(url, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(payload),
});
const body = await res.text();
console.log(`\nHTTP ${res.status}`);
console.log(body);
console.log(
  "\nThe webhook acknowledges immediately and extracts in the background.",
);
console.log("Give it a few seconds, then open /inbox to review.");
if (!single) {
  console.log(
    "Expect: one batch card of 10 jobs, 1 row 'Needs attention' (no address),\n" +
      "and 2 rows 'Already in system' (the repeated EF-3001 / EF-3002).",
  );
}
