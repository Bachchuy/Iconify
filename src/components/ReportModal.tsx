import React, { useState } from 'react';
import { ShieldAlert, X } from 'lucide-react';
import type { Language, ReportReason } from '../types/iconify';
import { getT } from '../utils/i18n';

interface ReportModalProps {
  open: boolean;
  lang: Language;
  targetLabel: string;
  onClose: () => void;
  onSubmit: (reason: ReportReason, details: string) => Promise<void>;
}

const REASONS: ReportReason[] = [
  'impersonation',
  'harassment',
  'deceptive_political',
  'non_consensual',
  'other',
];

export function ReportModal({
  open,
  lang,
  targetLabel,
  onClose,
  onSubmit,
}: ReportModalProps) {
  const t = getT(lang);
  const [reason, setReason] = useState<ReportReason>('impersonation');
  const [details, setDetails] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await onSubmit(reason, details);
      setDetails('');
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="report-modal-title"
    >
      <div className="w-full max-w-md rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 p-6 space-y-5 shadow-xl">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
              <ShieldAlert className="w-5 h-5" />
            </div>
            <div>
              <h2 id="report-modal-title" className="text-lg font-bold text-zinc-950 dark:text-zinc-50">
                {t.moderation.reportTitle}
              </h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">{targetLabel}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.actions.cancel}
            className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <p className="text-sm text-zinc-600 dark:text-zinc-300">{t.moderation.reportDesc}</p>

        <form onSubmit={handleSubmit} className="space-y-4">
          <fieldset className="space-y-2">
            <legend className="sr-only">{t.moderation.reportTitle}</legend>
            {REASONS.map((item) => (
              <label
                key={item}
                className={`flex items-center gap-3 p-3 rounded-xl border cursor-pointer transition-colors ${
                  reason === item
                    ? 'border-violet-600 bg-violet-50/70 dark:bg-violet-950/30 dark:border-violet-500'
                    : 'border-zinc-200 dark:border-zinc-800 hover:bg-zinc-50 dark:hover:bg-zinc-800/50'
                }`}
              >
                <input
                  type="radio"
                  name="report-reason"
                  value={item}
                  checked={reason === item}
                  onChange={() => setReason(item)}
                  className="accent-violet-600 w-4 h-4"
                />
                <span className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
                  {t.moderation.reasons[item]}
                </span>
              </label>
            ))}
          </fieldset>

          <div>
            <textarea
              value={details}
              onChange={(e) => setDetails(e.target.value)}
              maxLength={500}
              rows={3}
              placeholder={t.moderation.detailsPlaceholder}
              className="w-full rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 px-3.5 py-2.5 text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-violet-500"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl text-sm font-medium text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
            >
              {t.actions.cancel}
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-sm font-semibold transition-colors"
            >
              {t.actions.report}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
