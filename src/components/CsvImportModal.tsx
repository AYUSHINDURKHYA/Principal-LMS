import React, { useMemo, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, Download, FileSpreadsheet, Upload } from 'lucide-react';
import { Modal } from './Modal';
import { downloadCsvTemplate, parseCsvText } from '../utils/csvParser';

export interface CsvValidatedRow<T> {
  rowIndex: number;
  data: T | null;
  display: Record<string, string>;
  error?: string;
}

interface CsvImportModalProps<T> {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle: string;
  templateFilename: string;
  templateHeaders: string[];
  templateSamples: string[][];
  previewColumns: { key: string; label: string }[];
  validateRow: (row: Record<string, string>, rowIndex: number) => CsvValidatedRow<T>;
  onImport: (validItems: T[]) => Promise<number>;
}

export function CsvImportModal<T>({
  open,
  onClose,
  title,
  subtitle,
  templateFilename,
  templateHeaders,
  templateSamples,
  previewColumns,
  validateRow,
  onImport,
}: CsvImportModalProps<T>) {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [fileName, setFileName] = useState('');
  const [rawRows, setRawRows] = useState<Record<string, string>[]>([]);
  const [dragging, setDragging] = useState(false);
  const [importing, setImporting] = useState(false);
  const [parseError, setParseError] = useState('');

  const validated = useMemo(
    () => rawRows.map((row, idx) => validateRow(row, idx + 2)),
    [rawRows, validateRow]
  );

  const validItems = useMemo(
    () => validated.filter((v): v is CsvValidatedRow<T> & { data: T } => v.data !== null && !v.error),
    [validated]
  );
  const errorCount = validated.length - validItems.length;

  const resetAndClose = () => {
    setFileName('');
    setRawRows([]);
    setParseError('');
    setDragging(false);
    if (fileRef.current) fileRef.current.value = '';
    onClose();
  };

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    setParseError('');
    try {
      const text = await file.text();
      const parsed = parseCsvText(text);
      if (parsed.headers.length === 0 || parsed.rows.length === 0) {
        setParseError('CSV appears empty. Add a header row and at least one record.');
        return;
      }
      if (parsed.rows.length > 300) {
        setParseError('Please import up to 300 rows per batch.');
        return;
      }
      setFileName(file.name);
      setRawRows(parsed.rows);
    } catch {
      setParseError('Unable to read this file. Make sure it is a valid .csv file.');
    }
  };

  const handleConfirmImport = async () => {
    if (validItems.length === 0) return;
    setImporting(true);
    try {
      await onImport(validItems.map((item) => item.data));
      resetAndClose();
    } catch (err) {
      setParseError(err instanceof Error ? err.message : 'Import failed. Please check your data.');
    } finally {
      setImporting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={resetAndClose}
      title={title}
      subtitle={subtitle}
      size="xl"
    >
      <div className="space-y-4">
        {/* Template + Dropzone */}
        <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-teal-50/60 border border-teal-200/70">
          <div className="text-xs text-teal-900">
            <span className="font-semibold">Columns:</span> {templateHeaders.join(', ')}
          </div>
          <button
            type="button"
            onClick={() => downloadCsvTemplate(templateFilename, templateHeaders, templateSamples)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-teal-800 bg-white border border-teal-200 hover:bg-teal-50 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Template CSV
          </button>
        </div>

        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            void handleFile(e.dataTransfer.files?.[0]);
          }}
          onClick={() => fileRef.current?.click()}
          className={`rounded-2xl border-2 border-dashed px-5 py-7 text-center transition-colors cursor-pointer ${
            dragging
              ? 'border-teal-600 bg-teal-50/70'
              : 'border-slate-300 bg-slate-50/60 hover:border-teal-500/70 hover:bg-white/80'
          }`}
        >
          <input
            ref={fileRef}
            type="file"
            accept=".csv,text/csv"
            className="hidden"
            onChange={(e) => void handleFile(e.target.files?.[0])}
          />
          <div className="w-10 h-10 rounded-xl bg-white border border-slate-200 text-teal-700 flex items-center justify-center mx-auto mb-2.5 shadow-xs">
            {fileName ? <FileSpreadsheet className="w-5 h-5" /> : <Upload className="w-5 h-5" />}
          </div>
          <div className="text-xs font-semibold text-slate-900">
            {fileName ? fileName : 'Drop a CSV file here, or click to browse'}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            Up to 300 rows per upload. Validated before saving.
          </div>
        </div>

        {parseError && (
          <div className="flex items-start gap-2 p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{parseError}</span>
          </div>
        )}

        {/* Validation Preview */}
        {validated.length > 0 && (
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center gap-3 text-xs">
              <span className="inline-flex items-center gap-1.5 font-semibold text-teal-800">
                <CheckCircle2 className="w-3.5 h-3.5" />
                {validItems.length} ready
              </span>
              {errorCount > 0 && (
                <span className="inline-flex items-center gap-1.5 font-semibold text-amber-700">
                  <AlertTriangle className="w-3.5 h-3.5" />
                  {errorCount} skipped
                </span>
              )}
            </div>
            <div className="max-h-60 overflow-auto rounded-xl border border-slate-200/80 bg-white/80 clean-scroll">
              <table className="modern-table">
                <thead>
                  <tr>
                    <th>Row</th>
                    {previewColumns.map((col) => (
                      <th key={col.key}>{col.label}</th>
                    ))}
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {validated.slice(0, 50).map((item) => (
                    <tr key={item.rowIndex} className={item.error ? 'bg-red-50/50' : ''}>
                      <td className="font-display tabular-nums text-slate-400">#{item.rowIndex}</td>
                      {previewColumns.map((col) => (
                        <td key={col.key} className="text-slate-800 max-w-[160px] truncate">
                          {item.display[col.key] || '—'}
                        </td>
                      ))}
                      <td>
                        {item.error ? (
                          <span className="text-red-700 font-medium">{item.error}</span>
                        ) : (
                          <span className="text-teal-700 font-semibold">Valid</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {validated.length > 50 && (
              <p className="text-[11px] text-slate-500">
                Showing first 50 of {validated.length} rows.
              </p>
            )}
          </div>
        )}

        <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200/70">
          <button
            type="button"
            onClick={resetAndClose}
            className="px-4 py-2 text-xs font-semibold text-slate-600 hover:text-slate-900 rounded-xl hover:bg-slate-100 transition-colors cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={validItems.length === 0 || importing}
            onClick={() => void handleConfirmImport()}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-gradient-to-r from-teal-700 to-teal-600 hover:from-teal-800 hover:to-teal-700 disabled:opacity-50 rounded-xl shadow-sm transition-all cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            {importing ? 'Importing...' : `Import ${validItems.length} Record${validItems.length === 1 ? '' : 's'}`}
          </button>
        </div>
      </div>
    </Modal>
  );
}
