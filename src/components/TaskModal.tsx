import { useState } from 'react';
import { X } from 'lucide-react';
import type { CareTask, TaskCategory, TaskPriority } from '../types.ts';

interface TaskModalProps {
  isOpen: boolean;
  onClose: () => void;
  activeCaregiver: string;
  onCreated: (task: CareTask) => void;
}

const CATEGORIES: TaskCategory[] = ['Medication', 'Meal', 'Walk', 'Vitals', 'Hygiene'];

export function TaskModal({ isOpen, onClose, activeCaregiver, onCreated }: TaskModalProps) {
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<TaskCategory>('Medication');
  const [howToTake, setHowToTake] = useState('');
  const [scheduledTime, setScheduledTime] = useState('16:00');
  const [priority, setPriority] = useState<TaskPriority>('Normal');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (!isOpen) return null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) {
      setError('Please enter a medicine or task name.');
      return;
    }
    setError('');
    setSubmitting(true);
    try {
      const res = await fetch('/api/tasks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: title.trim(),
          category,
          how_to_take: howToTake.trim(),
          scheduled_time: scheduledTime,
          priority,
          added_via: 'Manual',
          caregiver: activeCaregiver,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Could not save task.');
        return;
      }
      onCreated(data as CareTask);
      setTitle('');
      setHowToTake('');
      setScheduledTime('16:00');
      setPriority('Normal');
      setCategory('Medication');
      onClose();
    } catch {
      setError('Network error while saving task.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="add-task-title"
    >
      <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <h2 id="add-task-title" className="text-lg font-bold text-slate-900">
            Add Daily Care Task
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 px-6 py-5">
          <div>
            <label htmlFor="task-title" className="block text-sm font-semibold text-slate-800">
              Task or Medicine Name
            </label>
            <input
              id="task-title"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Telmisartan 40mg or Evening Tea"
              className="mt-1.5 min-h-[44px] w-full rounded-xl border border-slate-300 px-3.5 text-base text-slate-900 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="task-category" className="block text-sm font-semibold text-slate-800">
                Category
              </label>
              <select
                id="task-category"
                value={category}
                onChange={(e) => setCategory(e.target.value as TaskCategory)}
                className="mt-1.5 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3.5 text-base text-slate-900 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="task-time" className="block text-sm font-semibold text-slate-800">
                Scheduled Time
              </label>
              <input
                id="task-time"
                type="time"
                value={scheduledTime}
                onChange={(e) => setScheduledTime(e.target.value)}
                className="mt-1.5 min-h-[44px] w-full rounded-xl border border-slate-300 px-3.5 font-mono text-base text-slate-900 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
              />
            </div>
          </div>

          <div>
            <label htmlFor="task-instructions" className="block text-sm font-semibold text-slate-800">
              How to Take / Care Instructions
            </label>
            <input
              id="task-instructions"
              type="text"
              value={howToTake}
              onChange={(e) => setHowToTake(e.target.value)}
              placeholder="e.g., 1 tablet with lukewarm water after meal"
              className="mt-1.5 min-h-[44px] w-full rounded-xl border border-slate-300 px-3.5 text-base text-slate-900 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
            />
          </div>

          <div>
            <span className="block text-sm font-semibold text-slate-800">Priority</span>
            <div className="mt-1.5 flex gap-2">
              {(['Normal', 'High'] as TaskPriority[]).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setPriority(p)}
                  className={`min-h-[42px] flex-1 rounded-xl border text-sm font-semibold transition-colors ${
                    priority === p
                      ? p === 'High'
                        ? 'border-red-600 bg-red-50 text-red-800'
                        : 'border-teal-700 bg-teal-50 text-teal-900'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  {p === 'High' ? 'High Priority' : 'Normal'}
                </button>
              ))}
            </div>
          </div>

          {error && (
            <p role="alert" className="text-sm font-medium text-red-700">
              {error}
            </p>
          )}

          <div className="flex justify-end gap-2 border-t border-slate-200 pt-4">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] rounded-xl border border-slate-200 px-5 text-sm font-semibold text-slate-700 hover:bg-slate-100"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="min-h-[44px] rounded-xl bg-teal-700 px-5 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
            >
              {submitting ? 'Saving...' : 'Save Task'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
