import { useMemo, useState } from "react";
import {
  FIELDS,
  buildRecords,
  mappingToIndexes,
  colLetter,
} from "../utils/inventoryImport";

const OPTIONAL_HINT = {
  HSN_CODE: "Optional",
  DESCRIPTION: "Optional - Profile is used if empty",
  PACKS: "Optional - calculated if not in file",
  LENGTHS: "Optional - calculated if not in file",
  QTY: "Optional - calculated if not in file",
  AMOUNT: "Optional - calculated if not in file",
};

export default function ImportPreviewModal({
  fileName,
  parsed,
  importing,
  onCancel,
  onConfirm,
}) {
  const autoIdx = useMemo(() => mappingToIndexes(parsed.mapping), [parsed]);
  const [mapping, setMapping] = useState(autoIdx);

  const result = useMemo(
    () => buildRecords(parsed.rows, mapping),
    [parsed, mapping],
  );

  const columnOptions = parsed.headers
    .map((h, i) => ({ i, h }))
    .filter(({ h }) => h !== "");

  const setField = (key, value) => {
    const idx = Number(value);
    setMapping((prev) => {
      const next = { ...prev };
      // a column can only feed one field
      if (idx >= 0) {
        Object.keys(next).forEach((k) => {
          if (next[k] === idx) next[k] = -1;
        });
      }
      next[key] = idx;
      return next;
    });
  };

  const statusOf = (field) => {
    const idx = mapping[field.key];
    if (idx < 0) {
      return field.required
        ? {
            text: "Required - choose a column",
            cls: "text-red-600 font-medium",
          }
        : { text: OPTIONAL_HINT[field.key], cls: "text-gray-500" };
    }
    const auto = parsed.mapping[field.key];
    if (!auto || auto.idx !== idx) {
      return { text: "Selected by you", cls: "text-blue-600" };
    }
    return auto.match === "exact"
      ? { text: "Matched", cls: "text-green-600" }
      : {
          text: "Similar name - please verify",
          cls: "text-yellow-700 font-medium",
        };
  };

  const canImport = result.errors.length === 0 && result.records.length > 0;
  const shownErrors = result.errors.slice(0, 8);

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-lg shadow-lg w-full max-w-3xl max-h-[90vh] flex flex-col text-[#1E1E2D]">
        <div className="p-5 border-b">
          <h3 className="text-lg font-semibold">Review import</h3>
          <p className="text-sm text-gray-600 mt-1">
            <strong>{fileName}</strong> - sheet "{parsed.sheetName}", headers on
            row {parsed.headerRowNumber}, {parsed.rows.length} rows. Check that
            each field below points to the right column of your file.
          </p>
        </div>

        <div className="p-5 overflow-y-auto space-y-4">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-gray-600 border-b">
                <th className="py-2 pr-3">Field</th>
                <th className="py-2 pr-3">Column in your file</th>
                <th className="py-2">Status</th>
              </tr>
            </thead>
            <tbody>
              {FIELDS.map((field) => {
                const status = statusOf(field);
                return (
                  <tr key={field.key} className="border-b last:border-none">
                    <td className="py-2 pr-3 whitespace-nowrap">
                      {field.label}
                      {field.required && (
                        <span className="text-red-500"> *</span>
                      )}
                    </td>
                    <td className="py-2 pr-3">
                      <select
                        value={mapping[field.key]}
                        onChange={(e) => setField(field.key, e.target.value)}
                        className="border rounded px-2 py-1 w-full max-w-xs"
                      >
                        <option value={-1}>- not in file -</option>
                        {columnOptions.map(({ i, h }) => (
                          <option key={i} value={i}>
                            {colLetter(i)} - {h}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className={`py-2 ${status.cls}`}>{status.text}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>

          {shownErrors.length > 0 && (
            <div className="bg-red-50 border-l-4 border-red-500 text-red-800 p-3 rounded text-sm">
              <p className="font-semibold mb-1">
                Fix these before importing ({result.errors.length}):
              </p>
              <ul className="list-disc pl-5 space-y-0.5">
                {shownErrors.map((e, i) => (
                  <li key={i}>{e}</li>
                ))}
              </ul>
              {result.errors.length > shownErrors.length && (
                <p className="mt-1">
                  …and {result.errors.length - shownErrors.length} more. Correct
                  your Excel file and upload it again.
                </p>
              )}
            </div>
          )}

          {result.warnings.length > 0 && (
            <div className="bg-yellow-50 border-l-4 border-yellow-500 text-yellow-900 p-3 rounded text-sm">
              <ul className="list-disc pl-5 space-y-0.5">
                {result.warnings.map((w, i) => (
                  <li key={i}>{w}</li>
                ))}
              </ul>
            </div>
          )}

          {result.records.length > 0 && (
            <div>
              <p className="text-sm font-medium mb-1">
                Preview (first {Math.min(3, result.records.length)} of{" "}
                {result.records.length} items)
              </p>
              <div className="overflow-x-auto">
                <table className="w-full text-xs border">
                  <thead className="bg-gray-100">
                    <tr>
                      {[
                        "PROFILE",
                        "CODE",
                        "RATE",
                        "PACKS",
                        "LENGTHS",
                        "QTY",
                        "AMOUNT",
                      ].map((h) => (
                        <th key={h} className="p-1.5 text-left border-b">
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {result.records.slice(0, 3).map((r, i) => (
                      <tr key={i} className="border-b last:border-none">
                        <td className="p-1.5">{r.PROFILE}</td>
                        <td className="p-1.5">{r.CODE}</td>
                        <td className="p-1.5">{r.RATE}</td>
                        <td className="p-1.5">{r.PACKS}</td>
                        <td className="p-1.5">{r.LENGTHS}</td>
                        <td className="p-1.5">{r.QTY}</td>
                        <td className="p-1.5">{r.AMOUNT}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        <div className="p-4 border-t flex justify-end gap-3">
          <button
            onClick={onCancel}
            disabled={importing}
            className="px-4 py-2 bg-gray-300 text-black rounded disabled:opacity-60"
          >
            Cancel
          </button>
          <button
            onClick={() => onConfirm(result.records)}
            disabled={!canImport || importing}
            className="px-4 py-2 bg-green-600 text-white rounded hover:bg-green-700 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {importing
              ? "Importing..."
              : `Import ${result.records.length} item${result.records.length === 1 ? "" : "s"}`}
          </button>
        </div>
      </div>
    </div>
  );
}
