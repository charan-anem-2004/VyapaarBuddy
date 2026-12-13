import * as XLSX from "xlsx";

/**
 * Flexible inventory import.
 *  - Columns may be in any order and may be named differently from the sample
 *    ("Profile Name", "Wt Kg/m", "Rate per kg" ...). Names are matched to the
 *    standard fields by alias list + similarity, and the user can correct them.
 *  - The header row does not have to be the first row.
 *  - Numbers are cleaned ("1,200", "₹118", " 5.9 ").
 *  - Missing PACKS / LENGTHS / QTY / AMOUNT are calculated with the same
 *    formulas used in the sample file.
 *  - TOTAL rows in the file are ignored; the server recreates TOTAL.
 */

// ---------------------------------------------------------------- fields ---
export const FIELDS = [
  {
    key: "PROFILE",
    label: "Profile",
    required: true,
    type: "text",
    aliases: ["profilename", "profiletype", "item", "itemname", "product", "productname", "section", "series"],
  },
  {
    key: "CODE",
    label: "Code",
    required: true,
    type: "text",
    aliases: ["itemcode", "productcode", "profilecode", "partno", "partcode", "sku", "codeno"],
  },
  {
    key: "HSN_CODE",
    label: "HSN Code",
    required: false,
    type: "text",
    aliases: ["hsn", "hsnno", "hsnsac", "hsncodeno"],
  },
  {
    key: "DESCRIPTION",
    label: "Description",
    required: false,
    type: "text",
    aliases: ["desc", "itemdescription", "productdescription", "details", "particulars", "itemdesc"],
  },
  {
    key: "WEIGHT_KG_M",
    label: "Weight (kg per metre)",
    required: true,
    type: "number",
    positive: true,
    aliases: ["weight", "weightperm", "weightpermeter", "weightpermetre", "weightkg", "wtkgm", "wtperm", "kgm", "kgpermeter", "kgpermtr"],
  },
  {
    key: "PROFILE_LEGT",
    label: "Profile length (m)",
    required: true,
    type: "number",
    positive: true,
    aliases: ["profilelength", "length", "lengthm", "profilelen", "barlength", "lengthofprofile", "lengthmtr", "lengthmeter"],
  },
  {
    key: "LENGT_PACKT",
    label: "Lengths per packet",
    required: true,
    type: "number",
    positive: true,
    aliases: ["lengthperpacket", "lengthsperpacket", "lengthpacket", "lengthperpack", "lengthsperpack", "piecesperpacket", "pcsperpacket", "pcsperpack", "packetsize", "packsize", "qtyperpack", "qtyperpacket"],
  },
  {
    key: "PACKS",
    label: "Packs",
    required: false,
    type: "number",
    aliases: ["packets", "packet", "pack", "noofpacks", "noofpackets", "packsqty", "bundles"],
  },
  {
    key: "LENGTHS",
    label: "Lengths",
    required: false,
    type: "number",
    aliases: ["pieces", "pcs", "nos", "noofpieces", "totallengths", "nooflengths"],
  },
  {
    key: "QTY",
    label: "Qty (kg)",
    required: false,
    type: "number",
    aliases: ["quantity", "qtykg", "totalweight", "stockqty", "stock", "quantitykg"],
  },
  {
    key: "RATE",
    label: "Rate",
    required: true,
    type: "number",
    positive: true,
    aliases: ["price", "rateperkg", "priceperkg", "unitprice", "ratekg", "rs", "rateinr"],
  },
  {
    key: "AMOUNT",
    label: "Amount",
    required: false,
    type: "number",
    aliases: ["totalamount", "value", "stockvalue", "totalvalue", "amt", "amountinr"],
  },
];

const MATCH_THRESHOLD = 0.8;

// --------------------------------------------------------------- helpers ---
const norm = (s) => String(s ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");

const levenshtein = (a, b) => {
  const m = a.length;
  const n = b.length;
  if (!m) return n;
  if (!n) return m;
  // Optimal string alignment distance: an adjacent swap ("weigth") counts as 1 edit
  const d = Array.from({ length: m + 1 }, (_, i) => [i, ...Array(n).fill(0)]);
  for (let j = 1; j <= n; j++) d[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
      }
    }
  }
  return d[m][n];
};

const similarity = (a, b) => 1 - levenshtein(a, b) / Math.max(a.length, b.length);

const scoreHeader = (normHeader, field) => {
  if (!normHeader) return null;
  const targets = [norm(field.key), ...field.aliases.map(norm)];
  if (targets.includes(normHeader)) return { score: 1, match: "exact" };
  if (normHeader.length < 4) return null;
  const best = Math.max(...targets.map((t) => similarity(normHeader, t)));
  return best >= MATCH_THRESHOLD ? { score: best, match: "similar" } : null;
};

/**
 * headers: array of header strings (one per column)
 * returns { FIELD_KEY: { idx, match: "exact" | "similar" } }
 */
export const autoMap = (headers) => {
  const candidates = [];
  headers.forEach((h, idx) => {
    const nh = norm(h);
    FIELDS.forEach((field) => {
      const r = scoreHeader(nh, field);
      if (r) candidates.push({ idx, field: field.key, ...r });
    });
  });
  // best matches first; exact beats similar; required fields win ties
  const isRequired = (k) => FIELDS.find((f) => f.key === k).required;
  candidates.sort(
    (a, b) => b.score - a.score || Number(isRequired(b.field)) - Number(isRequired(a.field))
  );

  const mapping = {};
  const usedCols = new Set();
  for (const c of candidates) {
    if (mapping[c.field] || usedCols.has(c.idx)) continue;
    mapping[c.field] = { idx: c.idx, match: c.match };
    usedCols.add(c.idx);
  }
  return mapping;
};

const colLetter = (idx) => {
  let s = "";
  let n = idx + 1;
  while (n > 0) {
    const r = (n - 1) % 26;
    s = String.fromCharCode(65 + r) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
};
export { colLetter };

// ----------------------------------------------------------- parse a file ---
/**
 * Reads the workbook, finds the sheet + header row that best matches the
 * inventory fields, and returns the raw data rows with their sheet row numbers.
 */
export const parseWorkbook = (buffer) => {
  let wb;
  try {
    wb = XLSX.read(buffer, { type: "array" });
  } catch {
    throw new Error("This file could not be read. Please upload an Excel file (.xlsx or .xls).");
  }

  let best = null;
  for (const sheetName of wb.SheetNames) {
    const sheet = wb.Sheets[sheetName];
    if (!sheet || !sheet["!ref"]) continue;
    const startRow = XLSX.utils.decode_range(sheet["!ref"]).s.r;
    const aoa = XLSX.utils.sheet_to_json(sheet, {
      header: 1,
      defval: "",
      raw: true,
      blankrows: true,
    });

    for (let i = 0; i < Math.min(aoa.length, 15); i++) {
      const headers = aoa[i].map((c) => String(c ?? "").trim());
      if (headers.filter(Boolean).length < 3) continue;
      const mapping = autoMap(headers);
      const count = Object.keys(mapping).length;
      if (count >= 3 && (!best || count > best.count)) {
        best = {
          count,
          sheetName,
          headers,
          headerRowNumber: startRow + i + 1,
          mapping,
          rows: aoa.slice(i + 1).map((cells, j) => ({
            rowNumber: startRow + i + 2 + j,
            cells,
          })),
        };
      }
    }
  }

  if (!best) {
    throw new Error(
      "Could not find a header row with inventory columns (like PROFILE, CODE, RATE). Please check the file or use the sample format."
    );
  }
  return best;
};

// ----------------------------------------------------- numbers & records ---
const toNumber = (v) => {
  if (v === undefined || v === null) return { empty: true };
  if (typeof v === "number") return Number.isFinite(v) ? { value: v } : { invalid: true };
  const cleaned = String(v)
    .trim()
    .replace(/(rs\.?|inr|₹|\$)/gi, "")
    .replace(/[,\s]/g, "");
  if (cleaned === "") return { empty: true };
  const n = Number(cleaned);
  return Number.isFinite(n) ? { value: n } : { invalid: true };
};

const toText = (v) => {
  if (v === undefined || v === null) return "";
  if (typeof v === "number") return String(v);
  return String(v).trim();
};

const round = (n, d) => +n.toFixed(d);

/** Fill PACKS / LENGTHS / QTY / AMOUNT that are missing (same formulas as the sample). */
export const deriveQuantities = (rec) => {
  const { WEIGHT_KG_M: w, PROFILE_LEGT: pl, LENGT_PACKT: lp, RATE: rate } = rec;
  let { PACKS: packs, LENGTHS: lengths, QTY: qty, AMOUNT: amount } = rec;
  const derived = [];

  if (packs == null && lengths != null) { packs = round(lengths / lp, 4); derived.push("PACKS"); }
  if (lengths == null && packs != null) { lengths = round(packs * lp, 4); derived.push("LENGTHS"); }
  if (qty == null && lengths != null) { qty = round(lengths * pl * w, 4); derived.push("QTY"); }
  if (lengths == null && qty != null) {
    lengths = round(qty / (pl * w), 4); derived.push("LENGTHS");
    if (packs == null) { packs = round(lengths / lp, 4); derived.push("PACKS"); }
  }
  if (packs == null && lengths == null && qty == null) {
    packs = 0; lengths = 0; qty = 0;
  }
  if (amount == null) { amount = round(qty * rate, 2); derived.push("AMOUNT"); }

  return { ...rec, PACKS: packs, LENGTHS: lengths, QTY: qty, AMOUNT: amount, _derived: derived };
};

/**
 * mapping: { FIELD_KEY: columnIndex }  (unmapped fields are absent / -1)
 * returns { records, errors, warnings, skippedTotals }
 */
export const buildRecords = (rows, mapping) => {
  const errors = [];
  const warnings = [];
  const records = [];
  const seenCodes = new Map();
  const duplicateCodes = [];
  let skippedTotals = 0;
  const skippedBlankLabel = [];
  const derivedCounts = {};

  const missingRequired = FIELDS.filter((f) => f.required && !(mapping[f.key] >= 0));
  if (missingRequired.length) {
    return {
      records: [],
      errors: [`Select a column for: ${missingRequired.map((f) => f.label).join(", ")}`],
      warnings,
      skippedTotals,
    };
  }

  const get = (cells, key) => (mapping[key] >= 0 ? cells[mapping[key]] : undefined);

  for (const { rowNumber, cells } of rows) {
    if (cells.every((c) => c === "" || c === null || c === undefined)) continue; // blank row

    const profile = toText(get(cells, "PROFILE"));
    const code = toText(get(cells, "CODE"));
    const nProfile = norm(profile);

    if (nProfile === "total" || nProfile === "grandtotal") {
      skippedTotals++;
      continue;
    }
    if (!profile && !code) {
      skippedBlankLabel.push(rowNumber); // e.g. an unlabeled totals line
      continue;
    }

    const rowErrors = [];
    if (!profile) rowErrors.push("PROFILE is empty");
    if (!code) rowErrors.push("CODE is empty");

    const rec = {
      PROFILE: profile,
      CODE: code,
      HSN_CODE: toText(get(cells, "HSN_CODE")),
      DESCRIPTION: toText(get(cells, "DESCRIPTION")) || profile,
    };

    for (const f of FIELDS.filter((x) => x.type === "number")) {
      if (!(mapping[f.key] >= 0)) {
        if (f.required) rowErrors.push(`${f.label} column is missing`);
        continue;
      }
      const r = toNumber(get(cells, f.key));
      if (r.invalid) {
        rowErrors.push(`${f.label} "${toText(get(cells, f.key))}" is not a number`);
      } else if (r.empty) {
        if (f.required) rowErrors.push(`${f.label} is empty`);
      } else if (f.positive && r.value <= 0) {
        rowErrors.push(`${f.label} must be greater than 0`);
      } else if (r.value < 0) {
        rowErrors.push(`${f.label} cannot be negative`);
      } else {
        rec[f.key] = r.value;
      }
    }

    if (code) {
      if (seenCodes.has(code)) {
        duplicateCodes.push(`"${code}" (rows ${seenCodes.get(code)} and ${rowNumber})`);
      } else {
        seenCodes.set(code, rowNumber);
      }
    }

    if (rowErrors.length) {
      rowErrors.forEach((e) => errors.push(`Row ${rowNumber}: ${e}`));
      continue;
    }

    const full = deriveQuantities(rec);
    full._derived.forEach((k) => (derivedCounts[k] = (derivedCounts[k] || 0) + 1));
    delete full._derived;
    records.push(full);
  }

  if (!records.length && !errors.length) {
    errors.push("No inventory rows were found below the header row.");
  }

  if (duplicateCodes.length) {
    warnings.push(
      `Repeated CODE: ${duplicateCodes.slice(0, 3).join(", ")}${duplicateCodes.length > 3 ? "…" : ""}. They will be imported as separate items - check if this is a typo.`
    );
  }
  if (skippedTotals) warnings.push("The TOTAL row in your file was ignored - totals are calculated automatically.");
  if (skippedBlankLabel.length) {
    warnings.push(
      `Row${skippedBlankLabel.length > 1 ? "s" : ""} ${skippedBlankLabel.slice(0, 5).join(", ")}${skippedBlankLabel.length > 5 ? "…" : ""} skipped (no PROFILE or CODE).`
    );
  }
  Object.entries(derivedCounts).forEach(([k, n]) =>
    warnings.push(`${k} was not provided (or empty) for ${n} item${n > 1 ? "s" : ""} - calculated automatically.`)
  );
  if (!(mapping.HSN_CODE >= 0)) warnings.push("No HSN code column selected - invoices will show '-' for HSN.");

  return { records, errors, warnings, skippedTotals };
};

/** Turn the auto-detected mapping into { FIELD: columnIndex } */
export const mappingToIndexes = (autoMapping) =>
  Object.fromEntries(FIELDS.map((f) => [f.key, autoMapping[f.key] ? autoMapping[f.key].idx : -1]));
