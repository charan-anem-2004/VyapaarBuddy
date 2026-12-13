const Item = require('../models/Item');

const norm = (s) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');

// Accepts numbers or numeric-looking strings ("1,200", "₹118"). Returns undefined when empty.
const toNumber = (v) => {
  if (v === undefined || v === null || v === '') return undefined;
  if (typeof v === 'number') return Number.isFinite(v) ? v : NaN;
  const cleaned = String(v).trim().replace(/(rs\.?|inr|₹|\$)/gi, '').replace(/[,\s]/g, '');
  if (cleaned === '') return undefined;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : NaN;
};

const text = (v) => (v === undefined || v === null ? '' : String(v).trim());
const round = (n, d) => +n.toFixed(d);

const REQUIRED_POSITIVE = [
  ['WEIGHT_KG_M', 'Weight'],
  ['PROFILE_LEGT', 'Profile length'],
  ['LENGT_PACKT', 'Lengths per packet'],
  ['RATE', 'Rate'],
];
const OPTIONAL_NON_NEGATIVE = [
  ['PACKS', 'Packs'],
  ['LENGTHS', 'Lengths'],
  ['QTY', 'Qty'],
  ['AMOUNT', 'Amount'],
];

// Validates and cleans one incoming item. Returns { doc } or { errors }.
const cleanItem = (raw, label) => {
  const errors = [];
  const profile = text(raw.PROFILE);
  const code = text(raw.CODE);
  if (!profile) errors.push('PROFILE is empty');
  if (!code) errors.push('CODE is empty');

  const doc = {
    PROFILE: profile,
    CODE: code,
    HSN_CODE: text(raw.HSN_CODE),
    DESCRIPTION: text(raw.DESCRIPTION) || profile,
  };

  for (const [key, name] of REQUIRED_POSITIVE) {
    const n = toNumber(raw[key]);
    if (n === undefined) errors.push(`${name} is missing`);
    else if (Number.isNaN(n)) errors.push(`${name} "${text(raw[key])}" is not a number`);
    else if (n <= 0) errors.push(`${name} must be greater than 0`);
    else doc[key] = n;
  }
  for (const [key, name] of OPTIONAL_NON_NEGATIVE) {
    const n = toNumber(raw[key]);
    if (n === undefined) continue;
    if (Number.isNaN(n)) errors.push(`${name} "${text(raw[key])}" is not a number`);
    else if (n < 0) errors.push(`${name} cannot be negative`);
    else doc[key] = n;
  }

  if (errors.length) return { errors: errors.map((e) => `${label}: ${e}`) };

  // Fill any missing quantity fields using the same formulas as the sample sheet
  const { WEIGHT_KG_M: w, PROFILE_LEGT: pl, LENGT_PACKT: lp, RATE: rate } = doc;
  let { PACKS: packs, LENGTHS: lengths, QTY: qty, AMOUNT: amount } = doc;
  if (packs == null && lengths != null) packs = round(lengths / lp, 4);
  if (lengths == null && packs != null) lengths = round(packs * lp, 4);
  if (qty == null && lengths != null) qty = round(lengths * pl * w, 4);
  if (lengths == null && qty != null) {
    lengths = round(qty / (pl * w), 4);
    if (packs == null) packs = round(lengths / lp, 4);
  }
  if (packs == null && lengths == null && qty == null) { packs = 0; lengths = 0; qty = 0; }
  if (amount == null) amount = round(qty * rate, 2);

  return { doc: { ...doc, PACKS: packs, LENGTHS: lengths, QTY: qty, AMOUNT: amount } };
};

// Upload data (user-specific). All rows are validated first; nothing is saved unless every row is valid.
const uploadData = async (req, res) => {
  try {
    const userId = req.user.id; // From auth middleware
    const items = req.body;

    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ error: 'Expected a non-empty array of items' });
    }
    if (items.length > 5000) {
      return res.status(400).json({ error: 'Too many items in one import (max 5000)' });
    }

    // Prevent duplicate imports: inventory must be deleted before re-uploading
    if (await Item.exists({ userId })) {
      return res.status(409).json({ error: 'Inventory already exists. Delete it before importing again.' });
    }

    const docs = [];
    const errors = [];
    items.forEach((raw, i) => {
      if (!raw || typeof raw !== 'object') {
        errors.push(`Item #${i + 1}: invalid row`);
        return;
      }
      // TOTAL rows are never imported - the TOTAL row is rebuilt below
      if (['total', 'grandtotal'].includes(norm(raw.PROFILE))) return;

      const label = `Item #${i + 1}${raw.CODE ? ` (${text(raw.CODE)})` : ''}`;
      const result = cleanItem(raw, label);
      if (result.errors) errors.push(...result.errors);
      else docs.push({ ...result.doc, userId });
    });

    if (errors.length) {
      return res.status(400).json({
        error: `Import rejected: ${errors.length} problem${errors.length > 1 ? 's' : ''} found`,
        details: errors.slice(0, 20),
      });
    }
    if (docs.length === 0) {
      return res.status(400).json({ error: 'No inventory rows found in the upload' });
    }

    const sum = (key) => round(docs.reduce((acc, d) => acc + (d[key] || 0), 0), 4);
    const totalRow = {
      userId,
      PROFILE: 'TOTAL',
      PACKS: sum('PACKS'),
      LENGTHS: sum('LENGTHS'),
      QTY: sum('QTY'),
      AMOUNT: round(docs.reduce((acc, d) => acc + d.AMOUNT, 0), 2),
    };

    await Item.insertMany([...docs, totalRow]);

    res.status(201).json({ message: 'Data uploaded successfully', count: docs.length });
  } catch (error) {
    console.error('Upload Error:', error);
    res.status(500).json({ error: 'Upload failed' });
  }
};

// Delete data (only for logged-in user)
const deleteData = async (req, res) => {
  try {
    const userId = req.user.id;

    await Item.deleteMany({ userId });

    res.status(200).json({ message: 'Data deleted successfully' });
  } catch (error) {
    console.error('Delete Error:', error);
    res.status(500).json({ error: 'Delete failed' });
  }
};

module.exports = { uploadData, deleteData };
