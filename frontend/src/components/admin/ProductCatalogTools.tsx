"use client";

import Image from "next/image";
import { ChangeEvent, FormEvent, useState } from "react";
import { Button } from "@/components/admin/AdminPrimitives";
import { AdminRecord, apiErrorMessage, asText } from "@/components/admin/AdminDataTable";
import { useAdminShell } from "@/components/admin/AdminShellContext";
import { useStaffSession } from "@/components/StaffSessionProvider";
import { resilientFetch } from "@/lib/resilientFetch";

function csrfToken() {
  return decodeURIComponent(
    document.cookie
      .split("; ")
      .find((entry) => entry.startsWith("csrf_token="))
      ?.split("=")
      .slice(1)
      .join("=") || "",
  );
}

type PreviewRow = {
  rowNumber: number;
  sku: string;
  name: string;
  category: string | null;
  sellingPrice: number | null;
  status: string;
  openingQuantity: number | null;
  unitCost: number | null;
  batchCode: string | null;
  stockDate: string | null;
  expiryDate: string | null;
  action: "CREATE" | "UPDATE" | "ERROR";
  errors: string[];
};

type ImportPreview = {
  summary: {
    total: number;
    create: number;
    update: number;
    error: number;
    openingStock: number;
  };
  rows: PreviewRow[];
  priced?: number;
  openingPosted?: number;
  error?: string;
};

type ImportFieldDefinition = {
  key: string;
  label: string;
  required?: boolean;
  aliases: readonly string[];
};

const importFields: readonly ImportFieldDefinition[] = [
  { key: "sku", label: "SKU", required: true, aliases: ["sku", "product_sku", "item_code", "code"] },
  { key: "name", label: "Product name", required: true, aliases: ["name", "product_name", "name_en", "item_name"] },
  { key: "description", label: "Description", aliases: ["description", "description_en"] },
  { key: "category", label: "Category", aliases: ["category", "category_name", "department"] },
  { key: "pack_size", label: "Pack size", aliases: ["pack_size", "pack", "size"] },
  { key: "unit", label: "Unit", aliases: ["unit", "uom", "unit_en"] },
  { key: "selling_price", label: "Selling price (NPR)", aliases: ["selling_price", "price", "mrp", "retail_price"] },
  { key: "status", label: "Status", aliases: ["status", "publication_status"] },
  { key: "opening_quantity", label: "Opening quantity", aliases: ["opening_quantity", "opening_qty", "opening_stock", "opening_stock_qty", "opening_stock_quantity", "stock_qty", "stock", "quantity", "qty"] },
  { key: "unit_cost", label: "Unit cost (NPR)", aliases: ["unit_cost", "unit_cost_npr", "cost_price", "purchase_price", "buying_price", "cost"] },
  { key: "batch_code", label: "Batch code", aliases: ["batch_code", "batch", "batch_number"] },
  { key: "stock_date", label: "Stock as of", aliases: ["stock_date", "stock_as_of", "opening_date"] },
  { key: "expiry_date", label: "Expiry date", aliases: ["expiry_date", "expiry", "best_before"] },
  { key: "opening_reason", label: "Opening reason", aliases: ["opening_reason", "reason"] },
  { key: "image_url", label: "Image URL", aliases: ["image_url", "image", "photo_url"] },
];

function normalizeHeader(value: string) {
  return value
    .replace(/^\uFEFF/, "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;

  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (quoted) {
      if (char === '"') {
        if (text[index + 1] === '"') {
          field += '"';
          index += 1;
        } else {
          quoted = false;
        }
      } else {
        field += char;
      }
      continue;
    }

    if (char === '"') quoted = true;
    else if (char === ",") {
      row.push(field);
      field = "";
    } else if (char === "\n") {
      row.push(field);
      if (row.some((value) => value.trim() !== "")) rows.push(row);
      row = [];
      field = "";
    } else if (char !== "\r") {
      field += char;
    }
  }

  row.push(field);
  if (row.some((value) => value.trim() !== "")) rows.push(row);
  if (quoted) throw new Error("CSV contains an unclosed quoted field");
  return rows;
}


async function inflateRaw(data: Uint8Array): Promise<Uint8Array> {
  const copy = Uint8Array.from(data);
  const stream = new Blob([copy.buffer]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

async function unzipXlsx(buffer: ArrayBuffer): Promise<Map<string, Uint8Array>> {
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);
  let eocd = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i -= 1) {
    if (view.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error("Invalid Excel file");
  const entries = view.getUint16(eocd + 10, true);
  let offset = view.getUint32(eocd + 16, true);
  const output = new Map<string, Uint8Array>();
  const decoder = new TextDecoder();
  for (let n = 0; n < entries; n += 1) {
    if (view.getUint32(offset, true) !== 0x02014b50) throw new Error("Invalid Excel ZIP directory");
    const method = view.getUint16(offset + 10, true);
    const compressedSize = view.getUint32(offset + 20, true);
    const nameLength = view.getUint16(offset + 28, true);
    const extraLength = view.getUint16(offset + 30, true);
    const commentLength = view.getUint16(offset + 32, true);
    const localOffset = view.getUint32(offset + 42, true);
    const name = decoder.decode(bytes.slice(offset + 46, offset + 46 + nameLength));
    const localNameLength = view.getUint16(localOffset + 26, true);
    const localExtraLength = view.getUint16(localOffset + 28, true);
    const dataStart = localOffset + 30 + localNameLength + localExtraLength;
    const compressed = bytes.slice(dataStart, dataStart + compressedSize);
    if (method === 0) output.set(name, compressed);
    else if (method === 8) output.set(name, await inflateRaw(compressed));
    offset += 46 + nameLength + extraLength + commentLength;
  }
  return output;
}

function excelSerialToDate(value: string): string {
  const serial = Number(value);
  if (!Number.isFinite(serial)) return value;
  const utc = Date.UTC(1899, 11, 30) + Math.round(serial * 86400000);
  return new Date(utc).toISOString().slice(0, 10);
}

async function parseXlsx(buffer: ArrayBuffer): Promise<string[][]> {
  const files = await unzipXlsx(buffer);
  const decoder = new TextDecoder();
  const sharedXml = files.get("xl/sharedStrings.xml");
  const shared: string[] = [];
  if (sharedXml) {
    const doc = new DOMParser().parseFromString(decoder.decode(sharedXml), "application/xml");
    doc.querySelectorAll("si").forEach((node) => shared.push(node.textContent || ""));
  }
  const sheetBytes = files.get("xl/worksheets/sheet1.xml");
  if (!sheetBytes) throw new Error("Excel workbook does not contain a first worksheet");
  const sheet = new DOMParser().parseFromString(decoder.decode(sheetBytes), "application/xml");
  const output: string[][] = [];
  sheet.querySelectorAll("row").forEach((rowNode) => {
    const row: string[] = [];
    rowNode.querySelectorAll("c").forEach((cell) => {
      const ref = cell.getAttribute("r") || "A1";
      const letters = ref.match(/[A-Z]+/)?.[0] || "A";
      let col = 0;
      for (const ch of letters) col = col * 26 + ch.charCodeAt(0) - 64;
      const type = cell.getAttribute("t");
      const raw = cell.querySelector("v")?.textContent || cell.querySelector("is")?.textContent || "";
      row[col - 1] = type === "s" ? (shared[Number(raw)] || "") : raw;
    });
    while (row.length && !String(row[row.length - 1] || "").trim()) row.pop();
    if (row.some((value) => String(value || "").trim())) output.push(row.map((value) => String(value || "")));
  });
  return output;
}

function automaticMapping(headers: string[]) {
  const normalized = new Map(headers.map((header) => [normalizeHeader(header), header]));
  const result: Record<string, string> = {};
  for (const field of importFields) {
    const match = field.aliases.find((alias) => normalized.has(alias));
    if (match) result[field.key] = normalized.get(match)!;
  }
  return result;
}

function downloadTemplate() {
  const today = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kathmandu",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
  const template =
    "sku,name,description,category,pack_size,unit,selling_price,status,opening_quantity,unit_cost,batch_code,stock_date,expiry_date,opening_reason,image_url\n" +
    `DAL001,Masoor Dal,"Red lentils",Pulses,1 kg,pack,180,DRAFT,25,150,OPEN-DAL001-001,${today},,"Initial stock count",https://example.com/masoor-dal.jpg\n`;
  const url = URL.createObjectURL(new Blob([template], { type: "text/csv;charset=utf-8" }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = "pasalho-product-import-template.csv";
  anchor.click();
  URL.revokeObjectURL(url);
}

export function ProductImportButton({
  onImported,
}: {
  onImported: (message: string) => void;
}) {
  const { selectedStoreId } = useAdminShell();
  const [open, setOpen] = useState(false);
  const [fileName, setFileName] = useState("");
  const [headers, setHeaders] = useState<string[]>([]);
  const [rawRows, setRawRows] = useState<string[][]>([]);
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [importId, setImportId] = useState(() => crypto.randomUUID());

  function reset() {
    setFileName("");
    setHeaders([]);
    setRawRows([]);
    setMapping({});
    setPreview(null);
    setError("");
    setImportId(crypto.randomUUID());
  }

  async function chooseFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    setError("");
    setPreview(null);
    try {
      if (file.size > 4 * 1024 * 1024) {
        throw new Error("Import file must be smaller than 4 MB");
      }
      const isXlsx = file.name.toLowerCase().endsWith(".xlsx");
      const parsed = isXlsx ? await parseXlsx(await file.arrayBuffer()) : parseCsv(await file.text());
      if (parsed.length < 2) throw new Error("File must contain a header row and at least one product");
      if (parsed.length - 1 > 2500) throw new Error("Import supports up to 2,500 products at a time");
      const nextHeaders = parsed[0].map((header) => header.replace(/^\uFEFF/, "").trim());
      if (new Set(nextHeaders.map(normalizeHeader)).size !== nextHeaders.length) {
        throw new Error("File contains duplicate column names");
      }
      setFileName(file.name);
      setHeaders(nextHeaders);
      setRawRows(parsed.slice(1));
      setMapping(automaticMapping(nextHeaders));
    } catch (fileError) {
      reset();
      setError(fileError instanceof Error ? fileError.message : "Unable to read import file");
    } finally {
      event.target.value = "";
    }
  }

  function mappedRows(): Array<Record<string, string>> {
    const missing = importFields
      .filter((field) => field.required && !mapping[field.key])
      .map((field) => field.label);
    if (missing.length) throw new Error(`Map required columns: ${missing.join(", ")}`);

    return rawRows.map((values) => {
      const source = new Map(headers.map((header, index) => [header, values[index] || ""]));
      const output: Record<string, string> = {};
      for (const field of importFields) {
        const header = mapping[field.key];
        if (!header) continue;
        let value = (source.get(header) || "").trim();
        if ((field.key === "stock_date" || field.key === "expiry_date") && /^\d+(?:\.\d+)?$/.test(value)) {
          value = excelSerialToDate(value);
        }
        if (value) output[field.key] = value;
      }
      return output;
    });
  }

  async function requestPreview() {
    setBusy(true);
    setError("");
    try {
      const rows = mappedRows();
      const hasOpeningStock = rows.some((row) => Number(row.opening_quantity || 0) > 0);
      if (hasOpeningStock && selectedStoreId === "all") {
        throw new Error("Choose a specific store before importing opening stock.");
      }
      const response = await resilientFetch("/api/admin/products/import/preview", {
        method: "POST",
        credentials: "include",
        headers: {
          "content-type": "application/json",
          "x-csrf-token": csrfToken(),
        },
        body: JSON.stringify({
          rows,
          ...(selectedStoreId !== "all" ? { store_id: selectedStoreId } : {}),
          import_id: importId,
        }),
      });
      const body = (await response.json()) as ImportPreview;
      if (!response.ok) throw new Error(apiErrorMessage(body, "Unable to preview import"));
      setPreview(body);
    } catch (previewError) {
      setError(previewError instanceof Error ? previewError.message : "Unable to preview import");
    } finally {
      setBusy(false);
    }
  }

  async function commitImport() {
    setBusy(true);
    setError("");
    try {
      const rows = mappedRows();
      const response = await resilientFetch("/api/admin/products/import/commit", {
        method: "POST",
        credentials: "include",
        headers: {
          "content-type": "application/json",
          "x-csrf-token": csrfToken(),
        },
        body: JSON.stringify({
          rows,
          ...(selectedStoreId !== "all" ? { store_id: selectedStoreId } : {}),
          import_id: importId,
        }),
      });
      const body = (await response.json()) as ImportPreview;
      if (!response.ok) {
        setPreview(body.rows ? body : preview);
        throw new Error(apiErrorMessage(body, "Product import failed"));
      }
      onImported(
        `Import complete: ${body.summary.create} created, ${body.summary.update} updated, ${body.priced || 0} prices applied, ${body.openingPosted || 0} opening-stock rows posted.`,
      );
      setOpen(false);
      reset();
    } catch (commitError) {
      setError(commitError instanceof Error ? commitError.message : "Product import failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Button variant="secondary" onClick={() => setOpen(true)}>
        Import Excel
      </Button>
      {open && (
        <div
          className="fixed inset-0 z-[90] flex items-center justify-center bg-slate-950/50 p-4"
          onMouseDown={(event) => {
            if (event.currentTarget === event.target && !busy) setOpen(false);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="product-import-title"
            className="max-h-[92vh] w-full max-w-5xl overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl"
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-xs font-bold uppercase tracking-widest text-emerald-700">Catalog</p>
                <h2 id="product-import-title" className="mt-1 text-xl font-semibold text-slate-950">
                  Import Pasalho master sheet
                </h2>
                <p className="mt-1 text-sm text-slate-600">
                  Excel/CSV → validation → preview → confirmed import. Catalog, prices, and optional opening stock are posted together.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"
                aria-label="Close import"
              >
                ×
              </button>
            </div>

            <div className="mt-6 flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
              <label className="inline-flex cursor-pointer items-center rounded-lg bg-emerald-700 px-3 py-2 text-sm font-semibold text-white hover:bg-emerald-800">
                Choose Excel / CSV
                <input type="file" accept=".xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv" className="sr-only" onChange={chooseFile} />
              </label>
              <Button type="button" variant="secondary" onClick={downloadTemplate}>
                Download template
              </Button>
              <span className="text-sm text-slate-600">{fileName || "No file selected"}</span>
            </div>

            {headers.length > 0 && (
              <div className="mt-6">
                <h3 className="font-semibold text-slate-950">Map spreadsheet columns</h3>
                <p className="mt-1 text-xs leading-5 text-slate-500">
                  To load opening stock, map Opening quantity, Unit cost, Batch code, and Stock as of, and choose a specific store. Re-importing an existing SKU updates the product and can post its opening stock without creating a duplicate.
                </p>
                <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {importFields.map((field) => (
                    <label key={field.key} className="text-sm font-medium text-slate-700">
                      {field.label}{field.required ? " *" : ""}
                      <select
                        value={mapping[field.key] || ""}
                        onChange={(event) => {
                          setMapping((current) => ({ ...current, [field.key]: event.target.value }));
                          setPreview(null);
                        }}
                        className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
                      >
                        <option value="">Do not import</option>
                        {headers.map((header) => (
                          <option key={header} value={header}>{header}</option>
                        ))}
                      </select>
                    </label>
                  ))}
                </div>
                <div className="mt-4 flex justify-end">
                  <Button busy={busy} onClick={() => void requestPreview()}>
                    Preview import
                  </Button>
                </div>
              </div>
            )}

            {error && (
              <p role="alert" className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">
                {error}
              </p>
            )}

            {preview && (
              <div className="mt-6 space-y-4">
                {preview.summary.openingStock === 0 && (
                  <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
                    No opening quantities were detected. Confirming this import will leave stock unchanged. If you want stock loaded, map an Opening quantity column and the required opening-stock fields, then preview again.
                  </p>
                )}
                <div className="grid gap-3 sm:grid-cols-5">
                  {[
                    ["Rows", preview.summary.total],
                    ["Create", preview.summary.create],
                    ["Update", preview.summary.update],
                    ["Opening stock", preview.summary.openingStock],
                    ["Errors", preview.summary.error],
                  ].map(([label, value]) => (
                    <div key={String(label)} className="rounded-xl border border-slate-200 p-4">
                      <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</p>
                      <p className="mt-1 text-2xl font-semibold text-slate-950">{value}</p>
                    </div>
                  ))}
                </div>
                <div className="overflow-x-auto rounded-xl border border-slate-200">
                  <table className="min-w-full text-left text-sm">
                    <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                      <tr>
                        <th className="px-3 py-2">Row</th>
                        <th className="px-3 py-2">SKU</th>
                        <th className="px-3 py-2">Product</th>
                        <th className="px-3 py-2">Price</th>
                        <th className="px-3 py-2">Opening qty</th>
                        <th className="px-3 py-2">Action</th>
                        <th className="px-3 py-2">Validation</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {preview.rows.slice(0, 100).map((row) => (
                        <tr key={`${row.rowNumber}-${row.sku}`}>
                          <td className="px-3 py-2">{row.rowNumber}</td>
                          <td className="px-3 py-2 font-medium">{row.sku || "—"}</td>
                          <td className="px-3 py-2">{row.name || "—"}</td>
                          <td className="px-3 py-2">{row.sellingPrice == null ? "—" : `NPR ${row.sellingPrice.toFixed(2)}`}</td>
                          <td className="px-3 py-2">{row.openingQuantity == null ? "—" : row.openingQuantity}</td>
                          <td className="px-3 py-2">{row.action}</td>
                          <td className="max-w-md px-3 py-2 text-red-700">{row.errors.join("; ") || "Ready"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {preview.rows.length > 100 && (
                  <p className="text-xs text-slate-500">
                    Showing the first 100 of {preview.rows.length} rows.
                  </p>
                )}
              </div>
            )}

            <div className="mt-6 flex flex-wrap justify-end gap-2 border-t border-slate-200 pt-5">
              <Button type="button" variant="secondary" disabled={busy} onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button
                busy={busy}
                disabled={!preview || preview.summary.error > 0}
                onClick={() => void commitImport()}
              >
                Confirm import
              </Button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

export function ProductEditButton({
  id,
  record,
  onUpdated,
}: {
  id: string;
  record: AdminRecord;
  onUpdated: (record: AdminRecord) => void;
}) {
  const { hasCapability } = useStaffSession();
  const { selectedStoreId } = useAdminShell();
  const [open, setOpen] = useState(false);
  const [categories, setCategories] = useState<AdminRecord[]>([]);
  const [loadingCategories, setLoadingCategories] = useState(false);
  const [busy, setBusy] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [imageUrl, setImageUrl] = useState(asText(record.image_url, ""));
  const [error, setError] = useState("");

  if (!hasCapability("catalog.write")) return null;

  async function openEditor() {
    setOpen(true);
    setError("");
    setImageUrl(asText(record.image_url, ""));
    if (categories.length) return;
    setLoadingCategories(true);
    try {
      const response = await resilientFetch("/api/admin/categories?limit=200", {
        credentials: "include",
        cache: "no-store",
      });
      const body = (await response.json()) as { items?: AdminRecord[]; error?: string };
      if (!response.ok) throw new Error(apiErrorMessage(body, "Unable to load categories"));
      setCategories(body.items || []);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Unable to load categories");
    } finally {
      setLoadingCategories(false);
    }
  }

  async function uploadProductImage(file: File) {
    setError("");
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      setError("Use a JPG, PNG, or WebP product image.");
      return;
    }
    if (file.size > 3 * 1024 * 1024) {
      setError("Product image must be 3 MB or smaller.");
      return;
    }
    setUploadingImage(true);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onerror = () => reject(new Error("Unable to read image file"));
        reader.onload = () => resolve(String(reader.result || ""));
        reader.readAsDataURL(file);
      });
      const encoded = dataUrl.split(",", 2)[1];
      if (!encoded) throw new Error("Unable to read image file");
      const response = await resilientFetch("/api/admin/products/image-upload", {
        method: "POST",
        credentials: "include",
        headers: {
          "content-type": "application/json",
          "x-csrf-token": csrfToken(),
        },
        body: JSON.stringify({
          filename: file.name,
          mime_type: file.type,
          data_base64: encoded,
        }),
      });
      const body = (await response.json()) as { image_url?: string; error?: string };
      if (!response.ok || !body.image_url)
        throw new Error(apiErrorMessage(body, "Unable to upload product image"));
      setImageUrl(body.image_url);
    } catch (uploadError) {
      setError(
        uploadError instanceof Error
          ? uploadError.message
          : "Unable to upload product image",
      );
    } finally {
      setUploadingImage(false);
    }
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setError("");
    const form = new FormData(event.currentTarget);
    const priceText = String(form.get("price") || "").trim();
    const originalPriceText = String(form.get("original_price") || "").trim();
    const validFromText = String(form.get("valid_from") || "").trim();
    const validToText = String(form.get("valid_to") || "").trim();
    const validFrom = validFromText ? new Date(validFromText) : null;
    const validTo = validToText ? new Date(validToText) : null;
    if (priceText && validFrom && Number.isNaN(validFrom.getTime())) {
      setError("Enter a valid price start date and time.");
      return;
    }
    if (priceText && validTo && Number.isNaN(validTo.getTime())) {
      setError("Enter a valid price end date and time.");
      return;
    }
    if (priceText && validTo && validFrom && validTo <= validFrom) {
      setError("The price end date must be later than its start date.");
      return;
    }
    if (priceText && originalPriceText && Number(originalPriceText) < Number(priceText)) {
      setError("MRP / original price cannot be lower than the selling price.");
      return;
    }
    setBusy(true);
    const payload: Record<string, unknown> = {
      sku: String(form.get("sku") || "").trim(),
      name_en: String(form.get("name_en") || "").trim(),
      name_ne: String(form.get("name_ne") || "").trim() || null,
      description_en: String(form.get("description_en") || "").trim() || null,
      category_id: String(form.get("category_id") || "").trim() || null,
      pack_size_en: String(form.get("pack_size_en") || "").trim() || null,
      unit_en: String(form.get("unit_en") || "").trim() || null,
      image_url: imageUrl.trim() || null,
      status: String(form.get("status") || "DRAFT"),
      is_featured: form.get("is_featured") === "on",
      ...(priceText
        ? {
            price: Number(priceText),
            original_price: originalPriceText
              ? Number(originalPriceText)
              : null,
            ...(validFrom ? { valid_from: validFrom.toISOString() } : {}),
            ...(validTo ? { valid_to: validTo.toISOString() } : {}),
          }
        : {}),
      ...(selectedStoreId !== "all" ? { store_id: selectedStoreId } : {}),
    };
    try {
      const response = await resilientFetch(`/api/admin/products/${id}`, {
        method: "PUT",
        credentials: "include",
        headers: {
          "content-type": "application/json",
          "x-csrf-token": csrfToken(),
        },
        body: JSON.stringify(payload),
      });
      const body = (await response.json()) as AdminRecord;
      if (!response.ok) throw new Error(apiErrorMessage(body, "Unable to update product"));
      onUpdated(body);
      setOpen(false);
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Unable to update product");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Button variant="secondary" onClick={() => void openEditor()}>
        Edit product
      </Button>
      {open && (
        <div
          className="fixed inset-0 z-[90] flex justify-end bg-slate-950/50"
          onMouseDown={(event) => {
            if (event.currentTarget === event.target && !busy) setOpen(false);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="edit-product-title"
            className="h-full w-full max-w-xl overflow-y-auto bg-white p-6 shadow-2xl"
          >
            <div className="flex items-start justify-between">
              <div>
                <p className="text-xs font-bold uppercase tracking-widest text-emerald-700">Catalog</p>
                <h2 id="edit-product-title" className="mt-1 text-xl font-semibold text-slate-950">
                  Edit product
                </h2>
                <p className="mt-1 text-sm text-slate-600">
                  Price applies to {selectedStoreId === "all" ? "the global catalog" : "the selected store"}.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"
                aria-label="Close editor"
              >
                ×
              </button>
            </div>

            <form onSubmit={save} className="mt-7 space-y-5">
              <label className="block text-sm font-medium text-slate-800">
                SKU *
                <input
                  name="sku"
                  required
                  defaultValue={asText(record.sku, "")}
                  className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2"
                />
              </label>
              <label className="block text-sm font-medium text-slate-800">
                Product name *
                <input
                  name="name_en"
                  required
                  defaultValue={asText(record.name_en, "")}
                  className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2"
                />
              </label>
              <label className="block text-sm font-medium text-slate-800">
                Nepali name
                <input
                  name="name_ne"
                  maxLength={255}
                  defaultValue={asText(record.name_ne, "")}
                  className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2"
                />
              </label>
              <label className="block text-sm font-medium text-slate-800">
                Description
                <textarea
                  name="description_en"
                  rows={4}
                  defaultValue={asText(record.description_en, "")}
                  className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2"
                />
              </label>
              <label className="block text-sm font-medium text-slate-800">
                Category
                <select
                  name="category_id"
                  defaultValue={asText(record.category_id, "")}
                  disabled={loadingCategories}
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
                >
                  <option value="">Uncategorized</option>
                  {categories.map((category) => (
                    <option key={asText(category.id)} value={asText(category.id)}>
                      {asText(category.name_en)}
                    </option>
                  ))}
                </select>
              </label>
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="block text-sm font-medium text-slate-800">
                  Pack size
                  <input
                    name="pack_size_en"
                    defaultValue={asText(record.pack_size_en, "")}
                    placeholder="e.g. 1 kg"
                    className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2"
                  />
                </label>
                <label className="block text-sm font-medium text-slate-800">
                  Unit
                  <input
                    name="unit_en"
                    defaultValue={asText(record.unit_en, "")}
                    placeholder="e.g. pack"
                    className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2"
                  />
                </label>
              </div>
              <div className="space-y-3">
                <div>
                  <p className="text-sm font-medium text-slate-800">Product image</p>
                  <p className="mt-1 text-xs text-slate-500">
                    Use a clear front-of-pack photo so customers can recognize the exact brand and pack size.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-4">
                  <div className="relative h-28 w-28 overflow-hidden rounded-xl border border-slate-200 bg-slate-50">
                    {imageUrl ? (
                      <Image
                        src={imageUrl}
                        alt={asText(record.name_en, "Product image")}
                        fill
                        sizes="112px"
                        unoptimized
                        className="object-contain p-2"
                      />
                    ) : (
                      <div className="grid h-full place-items-center px-3 text-center text-xs text-slate-400">
                        No product image
                      </div>
                    )}
                  </div>
                  <div className="min-w-0 flex-1 space-y-2">
                    <label className="inline-flex cursor-pointer items-center rounded-lg bg-emerald-700 px-3 py-2 text-sm font-semibold text-white hover:bg-emerald-800">
                      {uploadingImage ? "Uploading…" : imageUrl ? "Replace image" : "Upload image"}
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        className="sr-only"
                        disabled={uploadingImage || busy}
                        onChange={(event) => {
                          const file = event.target.files?.[0];
                          if (file) void uploadProductImage(file);
                          event.target.value = "";
                        }}
                      />
                    </label>
                    {imageUrl && (
                      <Button
                        type="button"
                        variant="secondary"
                        disabled={uploadingImage || busy}
                        onClick={() => setImageUrl("")}
                      >
                        Remove image
                      </Button>
                    )}
                    <input
                      name="image_url"
                      type="url"
                      value={imageUrl}
                      onChange={(event) => setImageUrl(event.target.value)}
                      placeholder="Or paste an HTTPS image URL"
                      className="block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                    <p className="text-xs text-slate-500">JPG, PNG, or WebP · max 3 MB.</p>
                  </div>
                </div>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="block text-sm font-medium text-slate-800">
                  Selling price (NPR)
                  <input
                    name="price"
                    type="number"
                    min="0.01"
                    step="0.01"
                    defaultValue={record.price == null ? "" : String(record.price)}
                    className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2"
                  />
                </label>
                <label className="block text-sm font-medium text-slate-800">
                  MRP / original price
                  <input
                    name="original_price"
                    type="number"
                    min="0.01"
                    step="0.01"
                    defaultValue={record.original_price == null ? "" : String(record.original_price)}
                    placeholder="Optional"
                    className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2"
                  />
                </label>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="block text-sm font-medium text-slate-800">
                  Effective from
                  <input
                    name="valid_from"
                    type="datetime-local"
                    className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2"
                  />
                </label>
                <label className="block text-sm font-medium text-slate-800">
                  Effective until
                  <input
                    name="valid_to"
                    type="datetime-local"
                    className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2"
                  />
                </label>
              </div>
              <p className="-mt-2 text-xs leading-5 text-slate-500">
                Leave both dates blank to apply the price now with no end date. A scheduled price takes effect at its start time; an end time lets the prior applicable price resume.
              </p>
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="block text-sm font-medium text-slate-800">
                  Status
                  <select
                    name="status"
                    defaultValue={asText(record.status, "DRAFT")}
                    className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
                  >
                    {["DRAFT", "REVIEW", "PUBLISHED", "SCHEDULED", "UNPUBLISHED"].map((status) => (
                      <option key={status} value={status}>{status.replaceAll("_", " ")}</option>
                    ))}
                  </select>
                </label>
                <label className="flex items-center gap-3 rounded-lg border border-slate-200 px-3 py-3 text-sm font-medium text-slate-800">
                  <input
                    name="is_featured"
                    type="checkbox"
                    defaultChecked={record.is_featured === true}
                    className="h-4 w-4 rounded border-slate-300"
                  />
                  Feature as a popular product
                </label>
              </div>
              <p className="rounded-lg bg-slate-50 p-3 text-xs leading-5 text-slate-600">
                Inventory is intentionally not editable here. Stock must enter through receiving or an authorized inventory adjustment so the inventory trail stays auditable.
              </p>
              {error && (
                <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">
                  {error}
                </p>
              )}
              <div className="flex justify-end gap-2 border-t border-slate-200 pt-5">
                <Button type="button" variant="secondary" disabled={busy} onClick={() => setOpen(false)}>
                  Cancel
                </Button>
                <Button type="submit" busy={busy}>
                  Save product
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
