import React, { useState, useEffect } from 'react';
import { RefreshCw, X, AlertCircle } from 'lucide-react';

const REVISIT_PRESETS = [
  'Customer called back for urgent order',
  'Missed payment / cheque collection',
  'Stock exchange / damaged return',
  'Forgotten item / invoice correction',
  'Owner was unavailable earlier'
];

export default function RevisitReasonModal({
  open,
  storeName,
  loading = false,
  onClose,
  onConfirm
}) {
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (open) {
      setReason('');
      setError('');
    }
  }, [open]);

  if (!open) return null;

  const handleSubmit = (e) => {
    e.preventDefault();
    const clean = reason.trim();
    if (clean.length < 3) {
      setError('Please enter a brief reason (at least 3 characters) for revisiting today.');
      return;
    }
    setError('');
    onConfirm(clean);
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="bg-white border border-slate-200 w-full max-w-md rounded-t-3xl sm:rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        <div className="shrink-0 flex items-center justify-between gap-2.5 px-4 sm:px-5 pt-4 pb-3 border-b border-slate-200 bg-white">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="p-2 rounded-xl bg-amber-50 text-amber-600 border border-amber-200 shrink-0">
              <RefreshCw className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-black text-slate-900 truncate">
                Unexpected Same-Day Revisit
              </h3>
              <p className="text-[11px] text-slate-500 truncate">
                {storeName || 'Retail Store'}
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label="Close"
            onClick={onClose}
            className="p-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-500 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-4 sm:p-5 space-y-3 overflow-y-auto">
          <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-[11px] font-semibold text-emerald-800">
            This opens the shop workspace for urgent work and records your revisit in history — your daily store visit count will <strong>NOT</strong> increase.
          </div>

          <div className="space-y-1.5">
            <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wide">
              Quick Reason Select
            </label>
            <div className="flex flex-wrap gap-1.5">
              {REVISIT_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => { setReason(preset); setError(''); }}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer text-left ${
                    reason === preset
                      ? 'bg-amber-100 text-amber-900 border-amber-300'
                      : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200'
                  }`}
                >
                  {preset}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wide mb-1">
              Revisit Reason <span className="text-rose-500">*</span>
            </label>
            <textarea
              rows="3"
              required
              value={reason}
              onChange={(e) => { setReason(e.target.value); setError(''); }}
              placeholder="Explain why you are revisiting this store today..."
              className="w-full bg-white border border-slate-300 rounded-xl px-3 py-2 text-xs sm:text-sm text-slate-900 placeholder:text-slate-400 leading-relaxed resize-none focus:outline-none focus:border-amber-500"
            />
          </div>

          {error && (
            <p className="text-xs font-bold text-rose-600 flex items-center gap-1.5">
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              <span>{error}</span>
            </p>
          )}

          <div className="flex items-center gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl border border-slate-200 text-xs font-bold text-slate-600 hover:bg-slate-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading}
              className="flex-1 py-2.5 px-4 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-black text-xs sm:text-sm cursor-pointer disabled:opacity-50 shadow-sm"
            >
              {loading ? 'Opening Revisit...' : 'Confirm Revisit & Open Shop'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
