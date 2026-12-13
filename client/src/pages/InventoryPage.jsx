import { useEffect, useRef, useState } from "react";
import TableView from "../components/TableView";
import ImportPreviewModal from "../components/ImportPreviewModal";
import { parseWorkbook } from "../utils/inventoryImport";
import { FileUp, Trash2, Box, Download } from "lucide-react";
import { toast } from "react-toastify";
import API from "./Api";

const InventoryPage = () => {
  const [inventory, setInventory] = useState([]);
  const [loading, setLoading] = useState(true);
  const [imported, setImported] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [pendingImport, setPendingImport] = useState(null); // { fileName, parsed }
  const [importing, setImporting] = useState(false);
  const fileInputRef = useRef(null);

  useEffect(() => {
    const fetchInventory = async () => {
      try {
        const res = await API.get(`/inventory`);
        setInventory(res.data);
        setImported(res.data.length > 0);
      } catch (error) {
        console.error("Failed to fetch inventory:", error);
        toast.error("Failed to load inventory");
      } finally {
        setLoading(false);
      }
    };

    fetchInventory();
  }, []);

  const handleImportClick = () => fileInputRef.current?.click();

  const handleFileChange = async (e) => {
    const file = e.target.files[0];
    if (!file) return; // dialog cancelled
    const input = e.target;

    if (!/\.(xlsx|xls)$/i.test(file.name)) {
      toast.error("Please select an Excel file (.xlsx or .xls)");
      input.value = "";
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      toast.error("File is too large (max 5 MB)");
      input.value = "";
      return;
    }

    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        // Detect sheet, header row and column names; user confirms in the preview
        const parsed = parseWorkbook(event.target.result);
        setPendingImport({ fileName: file.name, parsed });
      } catch (err) {
        toast.error(err.message || "Could not read this file");
      } finally {
        input.value = ""; // allow re-selecting the same file
      }
    };
    reader.onerror = () => {
      toast.error("Could not read this file");
      input.value = "";
    };
    reader.readAsArrayBuffer(file);
  };

  const handleImportConfirmed = async (records) => {
    setImporting(true);
    try {
      await API.post(`/inventory/upload`, records);
      // Reload from the server so the table shows the saved records
      const res = await API.get(`/inventory`);
      setInventory(res.data);
      setImported(res.data.length > 0);
      setPendingImport(null);
      toast.success(`Imported ${records.length} items successfully`);
    } catch (err) {
      console.error("Upload failed:", err);
      const data = err.response?.data;
      toast.error(
        data?.details?.[0]
          ? `${data.error}: ${data.details[0]}`
          : data?.error || "Failed to upload inventory",
      );
    } finally {
      setImporting(false);
    }
  };

  const handleDelete = () => setShowConfirm(true);

  const handleDeleteConfirmed = async () => {
    try {
      await API.delete(`/inventory/delete`);
      setInventory([]);
      setImported(false);
      setShowConfirm(false);
      toast.success("Inventory deleted successfully");
    } catch (err) {
      console.error("Failed to delete inventory:", err);
      toast.error("Failed to delete inventory");
    }
  };

  return (
    <div className="p-6 text-[#1E1E2D]">
      {/* Notice Bar */}
      <div className="mb-4 p-3 bg-yellow-100 border-l-4 border-yellow-500 text-yellow-800 rounded">
        📢 Columns can be in any order and named similarly to the{" "}
        <a
          href="/sample_inventory.xlsx"
          download
          className="font-semibold underline hover:text-yellow-900"
        >
          sample Excel format
        </a>
        . We will match them and let you review before importing. Required
        columns: Profile, Code, Weight (kg/m), Profile length, Lengths per
        packet and Rate.
      </div>

      <div className="flex justify-between items-center mb-6">
        <h2 className="text-2xl font-bold flex items-center gap-2">
          <Box className="text-[#fabd05]" /> Inventory Management
        </h2>
        {!imported ? (
          <div className="flex gap-3">
            {/* Download Sample Excel */}
            <a
              href="/sample_inventory.xlsx"
              download
              className="flex items-center gap-2 bg-blue-600 text-white px-4 py-2 rounded hover:bg-blue-700"
            >
              <Download className="w-5 h-5" /> Download Sample
            </a>

            {/* Import Excel */}
            <button
              onClick={handleImportClick}
              className="flex items-center gap-2 bg-green-600 text-white px-4 py-2 rounded hover:bg-green-700"
            >
              <FileUp className="w-5 h-5" /> Import Excel
            </button>
            <input
              type="file"
              accept=".xlsx,.xls"
              ref={fileInputRef}
              onChange={handleFileChange}
              className="hidden"
            />
          </div>
        ) : (
          <button
            onClick={handleDelete}
            className="flex items-center gap-2 bg-red-600 text-white px-4 py-2 rounded hover:bg-red-700"
          >
            <Trash2 className="w-5 h-5" /> Delete Inventory
          </button>
        )}
      </div>

      <div className="bg-white shadow-md rounded-lg p-4 border border-gray-200">
        {loading ? (
          <div className="flex justify-center items-center py-10">
            <div className="w-10 h-10 border-4 border-[#1E1E2D] border-t-transparent rounded-full animate-spin"></div>
            <span className="ml-4 text-[#1E1E2D] font-medium">
              Loading inventory...
            </span>
          </div>
        ) : inventory.length > 0 ? (
          <TableView data={inventory} />
        ) : (
          <p className="text-gray-500 text-sm">
            No inventory data uploaded yet.
          </p>
        )}
      </div>

      {/* Confirm Delete Modal */}
      {showConfirm && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <div className="bg-white p-6 rounded-lg shadow-lg text-center max-w-md w-full">
            <h3 className="text-lg font-semibold mb-4 text-red-700">
              Confirm Deletion
            </h3>
            <p className="mb-4 text-gray-700">
              Are you sure you want to delete all inventory data?
            </p>
            <div className="flex justify-center gap-4">
              <button
                className="px-4 py-2 bg-red-600 text-white rounded"
                onClick={handleDeleteConfirmed}
              >
                Yes, Delete
              </button>
              <button
                className="px-4 py-2 bg-gray-300 text-black rounded"
                onClick={() => setShowConfirm(false)}
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {pendingImport && (
        <ImportPreviewModal
          fileName={pendingImport.fileName}
          parsed={pendingImport.parsed}
          importing={importing}
          onCancel={() => setPendingImport(null)}
          onConfirm={handleImportConfirmed}
        />
      )}
    </div>
  );
};

export default InventoryPage;
