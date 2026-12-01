"use client";

import { WarningCircle } from "@phosphor-icons/react";
import { ModalShell } from "@/components/ui/modal-shell";

export type ImportRowError = { row: number; message: string };

interface ImportErrorsModalProps {
  isOpen: boolean;
  errors: ImportRowError[];
  onClose: () => void;
  title?: string;
}

export function ImportErrorsModal({
  isOpen,
  errors,
  onClose,
  title = "Import failed",
}: ImportErrorsModalProps) {
  return (
    <ModalShell
      isOpen={isOpen}
      onClose={onClose}
      title={title}
      icon={<WarningCircle size={18} weight="bold" className="text-red-600" />}
      maxWidth="lg"
      footer={
        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="h-8 rounded-lg bg-gray-800 px-4 text-xs font-bold text-white hover:bg-gray-900"
          >
            Close
          </button>
        </div>
      }
    >
      <p className="mb-2 text-xs text-gray-500">
        {errors.length} row{errors.length !== 1 ? "s" : ""} could not be imported:
      </p>
      <ul className="divide-y divide-red-100 rounded-lg border border-red-100 bg-red-50">
        {errors.map((err, i) => (
          <li key={`${err.row}-${i}`} className="px-3 py-2 text-[11px] text-red-700">
            <span className="font-bold">Row {err.row}:</span> {err.message}
          </li>
        ))}
      </ul>
    </ModalShell>
  );
}
