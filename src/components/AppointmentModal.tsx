import { useState } from 'react';
import { X } from 'lucide-react';
import type { DoctorAppointment } from '../types.ts';

interface AppointmentModalProps {
  isOpen: boolean;
  onClose: () => void;
  activeCaregiver: string;
  onCreated: (appt: DoctorAppointment) => void;
}

export function AppointmentModal({
  isOpen,
  onClose,
  activeCaregiver,
  onCreated,
}: AppointmentModalProps) {
  const [doctorName, setDoctorName] = useState('');
  const [specialty, setSpecialty] = useState('');
  const [dateTime, setDateTime] = useState('');
  const [clinic, setClinic] = useState('');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (!isOpen) return null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!doctorName.trim() || !dateTime.trim()) {
      setError('Doctor name and appointment date/time are required.');
      return;
    }
    setError('');
    setSubmitting(true);
    try {
      const res = await fetch('/api/appointments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          doctor_name: doctorName.trim(),
          specialty: specialty.trim() || 'General Consultation',
          date_time: dateTime.trim(),
          clinic: clinic.trim() || 'Local Clinic',
          notes: notes.trim(),
          caregiver: activeCaregiver,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Could not schedule appointment.');
        return;
      }
      onCreated(data as DoctorAppointment);
      setDoctorName('');
      setSpecialty('');
      setDateTime('');
      setClinic('');
      setNotes('');
      onClose();
    } catch {
      setError('Network error while saving appointment.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="add-appt-title"
    >
      <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <h2 id="add-appt-title" className="text-lg font-bold text-slate-900">
            Add Doctor Appointment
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
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="appt-doctor" className="block text-sm font-semibold text-slate-800">
                Doctor Name
              </label>
              <input
                id="appt-doctor"
                type="text"
                value={doctorName}
                onChange={(e) => setDoctorName(e.target.value)}
                placeholder="e.g., Dr. Arvind Mehta"
                className="mt-1.5 min-h-[44px] w-full rounded-xl border border-slate-300 px-3.5 text-base text-slate-900 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
              />
            </div>
            <div>
              <label htmlFor="appt-specialty" className="block text-sm font-semibold text-slate-800">
                Specialty
              </label>
              <input
                id="appt-specialty"
                type="text"
                value={specialty}
                onChange={(e) => setSpecialty(e.target.value)}
                placeholder="e.g., Cardiologist"
                className="mt-1.5 min-h-[44px] w-full rounded-xl border border-slate-300 px-3.5 text-base text-slate-900 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="appt-datetime" className="block text-sm font-semibold text-slate-800">
                Date &amp; Time
              </label>
              <input
                id="appt-datetime"
                type="text"
                value={dateTime}
                onChange={(e) => setDateTime(e.target.value)}
                placeholder="e.g., Mon, 28 Dec · 11:00 AM"
                className="mt-1.5 min-h-[44px] w-full rounded-xl border border-slate-300 px-3.5 text-base text-slate-900 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
              />
            </div>
            <div>
              <label htmlFor="appt-clinic" className="block text-sm font-semibold text-slate-800">
                Hospital / Clinic
              </label>
              <input
                id="appt-clinic"
                type="text"
                value={clinic}
                onChange={(e) => setClinic(e.target.value)}
                placeholder="e.g., Apollo Clinic, Indiranagar"
                className="mt-1.5 min-h-[44px] w-full rounded-xl border border-slate-300 px-3.5 text-base text-slate-900 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
              />
            </div>
          </div>

          <div>
            <label htmlFor="appt-notes" className="block text-sm font-semibold text-slate-800">
              Preparation Notes
            </label>
            <input
              id="appt-notes"
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g., Carry BP logbook and fasting sugar report"
              className="mt-1.5 min-h-[44px] w-full rounded-xl border border-slate-300 px-3.5 text-base text-slate-900 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
            />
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
              {submitting ? 'Saving...' : 'Schedule Visit'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
