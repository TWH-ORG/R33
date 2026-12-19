import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  BellOff,
  Calendar,
  Check,
  CheckCircle2,
  ClipboardList,
  Clock,
  Copy,
  Mic,
  Phone,
  Plus,
  RotateCcw,
  Search,
  Send,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { AppointmentModal } from './components/AppointmentModal.tsx';
import { Avatar } from './components/Avatar.tsx';
import { TaskModal } from './components/TaskModal.tsx';
import { VoiceAssistantModal } from './components/VoiceAssistantModal.tsx';
import {
  CAREGIVERS,
  CARE_RECIPIENT,
  type CareTask,
  type DashboardMetrics,
  type DoctorAppointment,
  type EmergencyContact,
  type HandoverLog,
  type HandoverSummaryResult,
} from './types.ts';
import { formatTo12Hour, getCurrentHHMM, playReminderChime } from './utils/format.ts';

type RoutineFilter = 'All' | 'Pending' | 'Overdue' | 'Done' | 'Medication';

export default function App() {
  const [tasks, setTasks] = useState<CareTask[]>([]);
  const [logs, setLogs] = useState<HandoverLog[]>([]);
  const [appointments, setAppointments] = useState<DoctorAppointment[]>([]);
  const [contacts, setContacts] = useState<EmergencyContact[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const [activeCaregiverId, setActiveCaregiverId] = useState<string>(CAREGIVERS[0].id);
  const activeCaregiver = useMemo(
    () => CAREGIVERS.find((c) => c.id === activeCaregiverId) ?? CAREGIVERS[0],
    [activeCaregiverId]
  );

  const [filter, setFilter] = useState<RoutineFilter>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [noteInput, setNoteInput] = useState('');
  const [savingNote, setSavingNote] = useState(false);

  const [isVoiceOpen, setIsVoiceOpen] = useState(false);
  const [isTaskModalOpen, setIsTaskModalOpen] = useState(false);
  const [isApptModalOpen, setIsApptModalOpen] = useState(false);

  const [summary, setSummary] = useState<HandoverSummaryResult | null>(null);
  const [generatingSummary, setGeneratingSummary] = useState(false);
  const [copiedWhatsApp, setCopiedWhatsApp] = useState(false);

  const [soundEnabled, setSoundEnabled] = useState(true);
  const [activeAlertTask, setActiveAlertTask] = useState<CareTask | null>(null);
  const alertedIdsRef = useRef<Set<string>>(new Set());

  const [toast, setToast] = useState<{ text: string; tone: 'success' | 'info' | 'warning' } | null>(
    null
  );
  const [resetting, setResetting] = useState(false);

  const showToast = useCallback(
    (text: string, tone: 'success' | 'info' | 'warning' = 'success') => {
      setToast({ text, tone });
    },
    []
  );

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 3800);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const fetchAllData = useCallback(async () => {
    try {
      setLoadError('');
      const [tasksRes, logsRes, apptsRes, contactsRes] = await Promise.all([
        fetch('/api/tasks'),
        fetch('/api/logs'),
        fetch('/api/appointments'),
        fetch('/api/contacts'),
      ]);
      if (!tasksRes.ok || !logsRes.ok || !apptsRes.ok || !contactsRes.ok) {
        throw new Error('Failed to load CareBridge records from local database.');
      }
      const [tasksData, logsData, apptsData, contactsData] = await Promise.all([
        tasksRes.json(),
        logsRes.json(),
        apptsRes.json(),
        contactsRes.json(),
      ]);
      setTasks(tasksData as CareTask[]);
      setLogs(logsData as HandoverLog[]);
      setAppointments(apptsData as DoctorAppointment[]);
      setContacts(contactsData as EmergencyContact[]);
    } catch {
      setLoadError('Unable to reach the local CareBridge server. Please refresh or retry.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchAllData();
  }, [fetchAllData]);

  // Lightweight in-browser reminder alert checker (every 30 seconds)
  useEffect(() => {
    const checkDueTasks = () => {
      const currentTime = getCurrentHHMM();
      const dueTask = tasks.find(
        (t) => t.status === 'Pending' && t.scheduled_time === currentTime
      );
      if (!dueTask) return;

      const alertKey = `${dueTask.id}-${currentTime}`;
      if (alertedIdsRef.current.has(alertKey)) return;

      alertedIdsRef.current.add(alertKey);
      setActiveAlertTask(dueTask);
      if (soundEnabled) {
        playReminderChime();
      }
      showToast(`Reminder due now: ${dueTask.title}`, 'warning');
    };

    checkDueTasks();
    const interval = window.setInterval(checkDueTasks, 30_000);
    return () => window.clearInterval(interval);
  }, [tasks, soundEnabled, showToast]);

  const metrics: DashboardMetrics = useMemo(() => {
    const completedToday = tasks.filter((t) => t.status === 'Done').length;
    const pendingRoutine = tasks.filter((t) => t.status === 'Pending').length;
    const priorityOrOverdue = tasks.filter(
      (t) => t.status === 'Overdue' || (t.status === 'Pending' && t.priority === 'High')
    ).length;
    return {
      completedToday,
      pendingRoutine,
      priorityOrOverdue,
      handoverLogs: logs.length,
    };
  }, [tasks, logs]);

  const filteredTasks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return tasks.filter((task) => {
      const matchesFilter =
        filter === 'All'
          ? true
          : filter === 'Medication'
            ? task.category === 'Medication'
            : task.status === filter;

      const matchesSearch =
        !q ||
        task.title.toLowerCase().includes(q) ||
        task.how_to_take.toLowerCase().includes(q) ||
        task.category.toLowerCase().includes(q);

      return matchesFilter && matchesSearch;
    });
  }, [tasks, filter, searchQuery]);

  async function refreshLogs() {
    const res = await fetch('/api/logs');
    if (res.ok) {
      setLogs((await res.json()) as HandoverLog[]);
    }
  }

  async function refreshTasks() {
    const res = await fetch('/api/tasks');
    if (res.ok) {
      setTasks((await res.json()) as CareTask[]);
    }
  }

  async function handleToggleTask(taskId: number) {
    try {
      const res = await fetch(`/api/tasks/${taskId}/toggle`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ caregiver: activeCaregiver.name }),
      });
      if (!res.ok) return;
      const updated = (await res.json()) as CareTask;
      await Promise.all([refreshTasks(), refreshLogs()]);
      if (activeAlertTask?.id === taskId && updated.status === 'Done') {
        setActiveAlertTask(null);
      }
      showToast(
        updated.status === 'Done'
          ? `Marked "${updated.title}" as Done`
          : `Reopened "${updated.title}"`,
        'success'
      );
    } catch {
      showToast('Could not update task status.', 'warning');
    }
  }

  async function handleDeleteTask(taskId: number, title: string) {
    try {
      const res = await fetch(
        `/api/tasks/${taskId}?caregiver=${encodeURIComponent(activeCaregiver.name)}`,
        { method: 'DELETE' }
      );
      if (!res.ok) return;
      await Promise.all([refreshTasks(), refreshLogs()]);
      if (activeAlertTask?.id === taskId) {
        setActiveAlertTask(null);
      }
      showToast(`Removed "${title}"`, 'info');
    } catch {
      showToast('Could not delete task.', 'warning');
    }
  }

  async function handleAddNote(e: React.FormEvent) {
    e.preventDefault();
    const cleaned = noteInput.trim();
    if (!cleaned) return;
    setSavingNote(true);
    try {
      const res = await fetch('/api/logs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          caregiver: activeCaregiver.name,
          message: cleaned,
        }),
      });
      if (!res.ok) return;
      setNoteInput('');
      await refreshLogs();
      showToast('Handover note saved locally.', 'success');
    } catch {
      showToast('Could not save note.', 'warning');
    } finally {
      setSavingNote(false);
    }
  }

  async function handleDeleteAppointment(id: number, doctorName: string) {
    try {
      const res = await fetch(
        `/api/appointments/${id}?caregiver=${encodeURIComponent(activeCaregiver.name)}`,
        { method: 'DELETE' }
      );
      if (!res.ok) return;
      const [apptsRes] = await Promise.all([fetch('/api/appointments'), refreshLogs()]);
      if (apptsRes.ok) {
        setAppointments((await apptsRes.json()) as DoctorAppointment[]);
      }
      showToast(`Removed appointment with ${doctorName}`, 'info');
    } catch {
      showToast('Could not remove appointment.', 'warning');
    }
  }

  async function handleGenerateSummary() {
    setGeneratingSummary(true);
    try {
      const res = await fetch('/api/ai/handover-summary', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ caregiver: activeCaregiver.name }),
      });
      if (!res.ok) {
        showToast('Could not generate handover brief.', 'warning');
        return;
      }
      const data = (await res.json()) as HandoverSummaryResult;
      setSummary(data);
      showToast('Shift handover brief ready.', 'success');
    } catch {
      showToast('Network issue while generating brief.', 'warning');
    } finally {
      setGeneratingSummary(false);
    }
  }

  async function handleCopyWhatsApp() {
    if (!summary) return;
    try {
      await navigator.clipboard.writeText(summary.whatsapp_text);
      setCopiedWhatsApp(true);
      showToast('Handover brief copied for WhatsApp.', 'success');
      window.setTimeout(() => setCopiedWhatsApp(false), 2500);
    } catch {
      showToast('Could not access clipboard. Select the text manually.', 'warning');
    }
  }

  async function handleResetDemo() {
    setResetting(true);
    try {
      const res = await fetch('/api/reset', { method: 'POST' });
      if (!res.ok) return;
      const data = await res.json();
      setTasks(data.tasks as CareTask[]);
      setLogs(data.logs as HandoverLog[]);
      setAppointments(data.appointments as DoctorAppointment[]);
      setContacts(data.contacts as EmergencyContact[]);
      setSummary(null);
      setActiveAlertTask(null);
      alertedIdsRef.current.clear();
      showToast('Demo data restored to default Indian elder-care schedule.', 'info');
    } catch {
      showToast('Failed to reset demo data.', 'warning');
    } finally {
      setResetting(false);
    }
  }

  function handleTestAlert() {
    const sample =
      tasks.find((t) => t.status === 'Overdue') ??
      tasks.find((t) => t.status === 'Pending') ??
      tasks[0];
    if (!sample) return;
    setActiveAlertTask(sample);
    if (soundEnabled) {
      playReminderChime();
    }
  }

  const completedPercent =
    tasks.length > 0 ? Math.round((metrics.completedToday / tasks.length) * 100) : 0;

  return (
    <div className="min-h-screen bg-[#F8FAFB] text-slate-900">
      {/* Top Bar Contract: 3 clean single-line zones */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-sm">
        <div className="mx-auto flex max-w-[1320px] items-center justify-between gap-6 px-4 py-3.5 sm:px-6">
          {/* Zone 1: Single-line Wordmark */}
          <a
            href="#top"
            className="whitespace-nowrap shrink-0 font-display text-lg font-extrabold tracking-tight text-slate-900 sm:text-xl"
          >
            CareBridge — Elder Care Coordination
          </a>

          {/* Zone 2: Clean single-line text nav links */}
          <nav
            aria-label="Primary sections"
            className="hidden items-center gap-6 text-sm font-medium text-slate-600 lg:flex"
          >
            <a href="#routine" className="whitespace-nowrap shrink-0 hover:text-teal-800">
              Routine
            </a>
            <a href="#appointments" className="whitespace-nowrap shrink-0 hover:text-teal-800">
              Appointments
            </a>
            <a href="#handover" className="whitespace-nowrap shrink-0 hover:text-teal-800">
              Handover
            </a>
            <a href="#contacts" className="whitespace-nowrap shrink-0 hover:text-teal-800">
              Contacts
            </a>
          </nav>

          {/* Zone 3: 1 primary action */}
          <button
            type="button"
            onClick={() => setIsVoiceOpen(true)}
            className="inline-flex min-h-[42px] shrink-0 items-center gap-2 whitespace-nowrap rounded-xl bg-teal-700 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-teal-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
          >
            <Mic className="h-4 w-4" />
            <span>Ask Voice AI</span>
          </button>
        </div>
      </header>

      <main id="top" className="mx-auto max-w-[1320px] space-y-6 px-4 py-6 pb-28 sm:px-6">
        {/* Household Context, Badges & Active Caregiver Shift Bar */}
        <section
          aria-label="Patient profile and active shift controls"
          className="flex flex-col gap-5 rounded-2xl border border-slate-200 bg-white p-5 lg:flex-row lg:items-center lg:justify-between"
        >
          <div className="flex items-start gap-4 sm:items-center">
            <Avatar
              src={CARE_RECIPIENT.avatar}
              alt={CARE_RECIPIENT.name}
              sizeClass="h-16 w-16"
            />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-medium text-slate-600">
                <span className="font-mono font-semibold text-teal-800">
                  TECHNEX-26 | PS ID: R3
                </span>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1 font-medium text-slate-700">
                  <ShieldCheck className="h-3.5 w-3.5 text-teal-700" />
                  Local-Only Privacy
                </span>
              </div>
              <h1 className="mt-1 text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
                {CARE_RECIPIENT.name}, {CARE_RECIPIENT.age}
              </h1>
              <p className="mt-0.5 text-sm text-slate-600">
                {CARE_RECIPIENT.conditions} · Blood Group {CARE_RECIPIENT.bloodGroup} · Allergy:{' '}
                <span className="font-medium text-red-700">{CARE_RECIPIENT.allergies}</span>
              </p>
            </div>
          </div>

          {/* Caregiver Role Switcher & Workspace Actions */}
          <div className="flex flex-wrap items-center gap-3 lg:justify-end">
            <div className="flex min-w-[240px] items-center gap-2.5 rounded-xl border border-slate-200 bg-[#F8FAFB] px-3 py-2">
              <Avatar
                src={activeCaregiver.avatar}
                alt={activeCaregiver.name}
                sizeClass="h-9 w-9"
              />
              <div className="min-w-0 flex-1">
                <label
                  htmlFor="caregiver-select"
                  className="block text-[11px] font-medium text-slate-500"
                >
                  Active Shift Caregiver
                </label>
                <select
                  id="caregiver-select"
                  value={activeCaregiverId}
                  onChange={(e) => {
                    const next = CAREGIVERS.find((c) => c.id === e.target.value);
                    setActiveCaregiverId(e.target.value);
                    if (next) {
                      showToast(`Switched active shift to ${next.name}`, 'info');
                    }
                  }}
                  className="w-full cursor-pointer bg-transparent text-sm font-semibold text-slate-900 focus:outline-none"
                >
                  {CAREGIVERS.map((cg) => (
                    <option key={cg.id} value={cg.id}>
                      {cg.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setSoundEnabled((v) => !v)}
              title={soundEnabled ? 'Mute reminder chime' : 'Enable reminder chime'}
              className="inline-flex min-h-[44px] items-center gap-1.5 whitespace-nowrap rounded-xl border border-slate-200 bg-white px-3.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50"
            >
              {soundEnabled ? (
                <Bell className="h-4 w-4 text-teal-700" />
              ) : (
                <BellOff className="h-4 w-4 text-slate-400" />
              )}
              <span>{soundEnabled ? 'Chime On' : 'Muted'}</span>
            </button>

            <button
              type="button"
              onClick={handleTestAlert}
              className="inline-flex min-h-[44px] items-center whitespace-nowrap rounded-xl border border-slate-200 bg-white px-3.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50"
            >
              Test Alert
            </button>

            <button
              type="button"
              onClick={() => void handleResetDemo()}
              disabled={resetting}
              className="inline-flex min-h-[44px] items-center gap-1.5 whitespace-nowrap rounded-xl border border-slate-200 bg-white px-3.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50"
            >
              <RotateCcw className="h-4 w-4" />
              <span>{resetting ? 'Resetting...' : 'Reset Demo Data'}</span>
            </button>
          </div>
        </section>

        {/* Live Medicine Reminder Alert Banner */}
        {activeAlertTask && (
          <div
            role="alert"
            className="flex flex-col gap-3 rounded-2xl border border-red-300 bg-red-50 px-5 py-4 sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="flex items-start gap-3">
              <AlertTriangle className="mt-0.5 h-6 w-6 shrink-0 text-red-700" />
              <div>
                <p className="text-base font-bold text-red-900">
                  Medicine Reminder: {activeAlertTask.title}
                </p>
                <p className="mt-0.5 text-sm text-red-800">
                  Scheduled for{' '}
                  <span className="font-mono font-semibold tabular-nums">
                    {formatTo12Hour(activeAlertTask.scheduled_time)}
                  </span>{' '}
                  {activeAlertTask.how_to_take ? `· ${activeAlertTask.how_to_take}` : ''}
                </p>
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              {activeAlertTask.status !== 'Done' && (
                <button
                  type="button"
                  onClick={() => void handleToggleTask(activeAlertTask.id)}
                  className="min-h-[42px] whitespace-nowrap rounded-xl bg-red-700 px-4 text-sm font-semibold text-white hover:bg-red-800"
                >
                  Mark Done
                </button>
              )}
              <button
                type="button"
                onClick={() => setActiveAlertTask(null)}
                className="min-h-[42px] whitespace-nowrap rounded-xl border border-red-200 bg-white px-4 text-sm font-semibold text-red-800 hover:bg-red-100"
              >
                Dismiss
              </button>
            </div>
          </div>
        )}

        {loadError && (
          <div
            role="alert"
            className="flex items-center justify-between gap-4 rounded-2xl border border-red-200 bg-red-50 px-5 py-4 text-sm text-red-900"
          >
            <span>{loadError}</span>
            <button
              type="button"
              onClick={() => void fetchAllData()}
              className="shrink-0 rounded-lg border border-red-300 bg-white px-3 py-1.5 font-semibold text-red-800 hover:bg-red-100"
            >
              Retry
            </button>
          </div>
        )}

        {/* 4-Card Top Dashboard Metrics */}
        <section
          aria-label="Daily care summary metrics"
          className="grid grid-cols-2 gap-4 lg:grid-cols-4"
        >
          <div className="rounded-2xl border border-slate-200 bg-white p-5">
            <p className="text-sm font-medium text-slate-600">Completed Today</p>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="font-display text-3xl font-bold tabular-nums text-slate-900 sm:text-4xl">
                {metrics.completedToday}
              </span>
              <span className="text-sm font-medium text-teal-700 tabular-nums">
                of {tasks.length} ({completedPercent}%)
              </span>
            </div>
            <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
              <div
                className="h-full rounded-full bg-teal-700 transition-all duration-300"
                style={{ width: `${completedPercent}%` }}
              />
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5">
            <p className="text-sm font-medium text-slate-600">Pending Routine</p>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="font-display text-3xl font-bold tabular-nums text-slate-900 sm:text-4xl">
                {metrics.pendingRoutine}
              </span>
              <span className="text-sm text-slate-500">remaining</span>
            </div>
            <p className="mt-3 text-xs text-slate-500">
              Next due checked every 30 seconds
            </p>
          </div>

          <div
            className={`rounded-2xl border p-5 ${
              metrics.priorityOrOverdue > 0
                ? 'border-red-200 bg-red-50/60'
                : 'border-slate-200 bg-white'
            }`}
          >
            <p
              className={`text-sm font-medium ${
                metrics.priorityOrOverdue > 0 ? 'text-red-800' : 'text-slate-600'
              }`}
            >
              Priority / Overdue
            </p>
            <div className="mt-2 flex items-baseline gap-2">
              <span
                className={`font-display text-3xl font-bold tabular-nums sm:text-4xl ${
                  metrics.priorityOrOverdue > 0 ? 'text-red-700' : 'text-slate-900'
                }`}
              >
                {metrics.priorityOrOverdue}
              </span>
              <span
                className={`text-sm font-medium ${
                  metrics.priorityOrOverdue > 0 ? 'text-red-700' : 'text-slate-500'
                }`}
              >
                {metrics.priorityOrOverdue > 0 ? 'needs attention' : 'all on track'}
              </span>
            </div>
            <p className="mt-3 text-xs text-slate-600">
              Overdue items highlighted in red below
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5">
            <p className="text-sm font-medium text-slate-600">Handover Logs</p>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="font-display text-3xl font-bold tabular-nums text-slate-900 sm:text-4xl">
                {metrics.handoverLogs}
              </span>
              <span className="text-sm text-slate-500">entries</span>
            </div>
            <p className="mt-3 text-xs text-slate-500">
              Audit trail stored locally in SQLite
            </p>
          </div>
        </section>

        {/* Main 2-Column Responsive Layout */}
        <div className="grid gap-6 lg:grid-cols-12 lg:items-start">
          {/* LEFT COLUMN: Daily Care Routine & Medicines + Upcoming Appointments */}
          <div className="space-y-6 lg:col-span-7">
            {/* Daily Care Routine & Medicines */}
            <section
              id="routine"
              className="overflow-hidden rounded-2xl border border-slate-200 bg-white"
            >
              <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 px-5 py-5 sm:px-6">
                <div>
                  <h2 className="text-lg font-bold tracking-tight text-slate-900 sm:text-xl">
                    Daily Care Routine &amp; Medicines
                  </h2>
                  <p className="mt-0.5 text-sm text-slate-600">
                    Tap the check circle to record completion under {activeCaregiver.name}.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setIsTaskModalOpen(true)}
                  className="inline-flex min-h-[42px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-900 transition-colors hover:bg-slate-50"
                >
                  <Plus className="h-4 w-4" />
                  <span>Add Task</span>
                </button>
              </div>

              {/* Filter Tabs & Search */}
              <div className="flex flex-col gap-3 border-b border-slate-200 bg-[#F8FAFB] px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-6">
                <div
                  className="flex flex-wrap items-center gap-1 rounded-xl border border-slate-200 bg-white p-1"
                  role="tablist"
                  aria-label="Filter care tasks"
                >
                  {(['All', 'Pending', 'Overdue', 'Done', 'Medication'] as RoutineFilter[]).map(
                    (tab) => (
                      <button
                        key={tab}
                        role="tab"
                        aria-selected={filter === tab}
                        type="button"
                        onClick={() => setFilter(tab)}
                        className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors sm:text-sm ${
                          filter === tab
                            ? 'bg-teal-700 text-white'
                            : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                        }`}
                      >
                        {tab}
                      </button>
                    )
                  )}
                </div>

                <div className="relative sm:w-56">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search medicines..."
                    aria-label="Search medicines and tasks"
                    className="min-h-[40px] w-full rounded-xl border border-slate-200 bg-white pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
                  />
                </div>
              </div>

              {/* Tasks List */}
              {loading ? (
                <div className="divide-y divide-slate-100 p-6">
                  {[1, 2, 3, 4].map((n) => (
                    <div key={n} className="h-16 animate-pulse rounded-lg bg-slate-100 my-2" />
                  ))}
                </div>
              ) : filteredTasks.length === 0 ? (
                <div className="px-6 py-12 text-center">
                  <p className="text-base font-semibold text-slate-800">
                    No matching tasks found
                  </p>
                  <p className="mt-1 text-sm text-slate-500">
                    Try another filter or add a new medicine using the Voice AI microphone.
                  </p>
                  <button
                    type="button"
                    onClick={() => setIsVoiceOpen(true)}
                    className="mt-4 inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-teal-700 px-4 text-sm font-semibold text-white hover:bg-teal-800"
                  >
                    <Mic className="h-4 w-4" />
                    Add via Voice AI
                  </button>
                </div>
              ) : (
                <ul className="divide-y divide-slate-200">
                  {filteredTasks.map((task) => {
                    const isOverdue = task.status === 'Overdue';
                    const isDone = task.status === 'Done';
                    return (
                      <li
                        key={task.id}
                        className={`flex items-start gap-3.5 px-5 py-4 transition-colors sm:px-6 ${
                          isOverdue
                            ? 'bg-red-50/70'
                            : isDone
                              ? 'bg-slate-50/60'
                              : 'hover:bg-slate-50/70'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => void handleToggleTask(task.id)}
                          aria-label={
                            isDone
                              ? `Mark ${task.title} as pending`
                              : `Mark ${task.title} as done`
                          }
                          className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full border-2 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700 ${
                            isDone
                              ? 'border-teal-700 bg-teal-700 text-white'
                              : isOverdue
                                ? 'border-red-600 bg-white text-transparent hover:bg-red-50'
                                : 'border-slate-300 bg-white text-transparent hover:border-teal-600'
                          }`}
                        >
                          <Check className="h-5 w-5" />
                        </button>

                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-baseline justify-between gap-2">
                            <h3
                              className={`text-base font-semibold ${
                                isDone
                                  ? 'text-slate-500 line-through'
                                  : isOverdue
                                    ? 'text-red-950'
                                    : 'text-slate-900'
                              }`}
                            >
                              {task.title}
                            </h3>
                            <span
                              className={`inline-flex shrink-0 items-center gap-1 font-mono text-sm font-semibold tabular-nums ${
                                isOverdue
                                  ? 'text-red-700'
                                  : isDone
                                    ? 'text-slate-500'
                                    : 'text-teal-800'
                              }`}
                            >
                              <Clock className="h-3.5 w-3.5" />
                              {formatTo12Hour(task.scheduled_time)}
                            </span>
                          </div>

                          {task.how_to_take && (
                            <p
                              className={`mt-1 text-sm leading-relaxed ${
                                isDone ? 'text-slate-500' : 'text-slate-700'
                              }`}
                            >
                              {task.how_to_take}
                            </p>
                          )}

                          {/* Clean metadata line with typographic separators */}
                          <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-medium text-slate-600">
                            <span>{task.category}</span>
                            <span aria-hidden="true">·</span>
                            <span
                              className={
                                isOverdue
                                  ? 'font-semibold text-red-700'
                                  : task.priority === 'High' && !isDone
                                    ? 'font-semibold text-amber-800'
                                    : 'text-slate-600'
                              }
                            >
                              {isOverdue
                                ? 'Overdue'
                                : isDone
                                  ? 'Done'
                                  : task.priority === 'High'
                                    ? 'High Priority'
                                    : 'Normal'}
                            </span>
                            {task.added_via === 'AI Voice' && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="inline-flex items-center gap-1 font-semibold text-teal-800">
                                  <Mic className="h-3 w-3" />
                                  Added via AI Voice
                                </span>
                              </>
                            )}
                            {task.completed_by && task.completed_at && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span>
                                  Done by {task.completed_by} at {task.completed_at}
                                </span>
                              </>
                            )}
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => void handleDeleteTask(task.id, task.title)}
                          aria-label={`Delete ${task.title}`}
                          className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-red-50 hover:text-red-700"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>

            {/* Upcoming Doctor Appointments */}
            <section
              id="appointments"
              className="overflow-hidden rounded-2xl border border-slate-200 bg-white"
            >
              <div className="flex items-center justify-between gap-4 border-b border-slate-200 px-5 py-5 sm:px-6">
                <div>
                  <h2 className="text-lg font-bold tracking-tight text-slate-900 sm:text-xl">
                    Upcoming Doctor Appointments
                  </h2>
                  <p className="mt-0.5 text-sm text-slate-600">
                    Scheduled consultations and home physiotherapy visits.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setIsApptModalOpen(true)}
                  className="inline-flex min-h-[42px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-900 hover:bg-slate-50"
                >
                  <Plus className="h-4 w-4" />
                  <span>Add Visit</span>
                </button>
              </div>

              {appointments.length === 0 ? (
                <div className="px-6 py-10 text-center text-sm text-slate-500">
                  No upcoming doctor appointments scheduled.
                </div>
              ) : (
                <ul className="divide-y divide-slate-200">
                  {appointments.map((appt) => (
                    <li
                      key={appt.id}
                      className="flex items-start justify-between gap-4 px-5 py-4 sm:px-6"
                    >
                      <div className="flex items-start gap-3.5">
                        <div className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-[#F8FAFB] text-teal-800">
                          <Calendar className="h-5 w-5" />
                        </div>
                        <div>
                          <h3 className="text-base font-semibold text-slate-900">
                            {appt.doctor_name}
                          </h3>
                          <p className="mt-0.5 text-xs font-medium text-slate-600">
                            {appt.specialty} ·{' '}
                            <span className="font-mono text-teal-800">{appt.date_time}</span>
                          </p>
                          <p className="mt-1 text-sm text-slate-700">{appt.clinic}</p>
                          {appt.notes && (
                            <p className="mt-1 text-xs text-slate-500">Note: {appt.notes}</p>
                          )}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleDeleteAppointment(appt.id, appt.doctor_name)}
                        aria-label={`Remove appointment with ${appt.doctor_name}`}
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-red-50 hover:text-red-700"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>

          {/* RIGHT COLUMN: AI Shift Handover Brief + Family Handover Log + Emergency Contacts */}
          <div className="space-y-6 lg:col-span-5">
            {/* AI Shift Handover Brief */}
            <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-lg font-bold tracking-tight text-slate-900">
                    AI Shift Handover Brief
                  </h2>
                  <p className="mt-0.5 text-sm text-slate-600">
                    4-bullet summary &amp; missed-task risk alert for the next caregiver.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleGenerateSummary()}
                  disabled={generatingSummary}
                  className="inline-flex min-h-[42px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl bg-teal-700 px-4 text-sm font-semibold text-white transition-colors hover:bg-teal-800 disabled:opacity-50"
                >
                  <ClipboardList className="h-4 w-4" />
                  <span>{generatingSummary ? 'Summarizing...' : 'Generate Brief'}</span>
                </button>
              </div>

              {!summary ? (
                <div className="mt-4 rounded-xl border border-dashed border-slate-300 bg-[#F8FAFB] px-4 py-6 text-center text-sm text-slate-600">
                  Tap <strong>Generate Brief</strong> when handing off shift from{' '}
                  <strong>{activeCaregiver.name}</strong> to summarize today&apos;s medicines,
                  overdue risks, and notes.
                </div>
              ) : (
                <div className="mt-4 space-y-4">
                  <ul className="space-y-2.5 text-sm leading-relaxed text-slate-800">
                    {summary.bullets.map((bullet, idx) => (
                      <li key={idx} className="flex items-start gap-2.5">
                        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-teal-700" />
                        <span>{bullet}</span>
                      </li>
                    ))}
                  </ul>

                  <div
                    className={`rounded-xl border px-4 py-3 text-sm ${
                      summary.risk_level === 'High'
                        ? 'border-red-200 bg-red-50 text-red-900'
                        : summary.risk_level === 'Moderate'
                          ? 'border-amber-200 bg-amber-50 text-amber-900'
                          : 'border-emerald-200 bg-emerald-50 text-emerald-900'
                    }`}
                  >
                    <p className="font-semibold">
                      Missed-Task Risk Alert — {summary.risk_level} Risk
                    </p>
                    <p className="mt-1 leading-relaxed">{summary.missed_task_risk}</p>
                  </div>

                  {summary.ai_notice && (
                    <p className="text-xs text-slate-500">{summary.ai_notice}</p>
                  )}

                  <div className="flex items-center justify-between gap-3 border-t border-slate-200 pt-3">
                    <span className="font-mono text-xs text-slate-500 tabular-nums">
                      Generated {summary.generated_at}
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleCopyWhatsApp()}
                      className="inline-flex min-h-[40px] items-center gap-1.5 whitespace-nowrap rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-900 hover:bg-slate-50"
                    >
                      {copiedWhatsApp ? (
                        <>
                          <Check className="h-4 w-4 text-teal-700" />
                          Copied
                        </>
                      ) : (
                        <>
                          <Copy className="h-4 w-4" />
                          Copy for WhatsApp
                        </>
                      )}
                    </button>
                  </div>
                </div>
              )}
            </section>

            {/* Structured Family Handover Log */}
            <section
              id="handover"
              className="overflow-hidden rounded-2xl border border-slate-200 bg-white"
            >
              <div className="border-b border-slate-200 px-5 py-5 sm:px-6">
                <h2 className="text-lg font-bold tracking-tight text-slate-900">
                  Family Handover Log
                </h2>
                <p className="mt-0.5 text-sm text-slate-600">
                  Automatic trail of task updates, voice reminders, and caregiver notes.
                </p>

                <form onSubmit={handleAddNote} className="mt-4 flex gap-2">
                  <input
                    type="text"
                    value={noteInput}
                    onChange={(e) => setNoteInput(e.target.value)}
                    placeholder="Add note (e.g., Dinner finished, BP was 125/82)"
                    aria-label="Add a handover note"
                    className="min-h-[44px] flex-1 rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
                  />
                  <button
                    type="submit"
                    disabled={savingNote || !noteInput.trim()}
                    className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl bg-slate-900 px-4 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
                  >
                    <Send className="h-4 w-4" />
                    <span>Log</span>
                  </button>
                </form>
              </div>

              <ul className="max-h-[380px] divide-y divide-slate-100 overflow-y-auto px-5 py-2 sm:px-6">
                {logs.map((entry) => (
                  <li key={entry.id} className="py-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                      <span className="font-semibold text-slate-800">
                        {entry.caregiver} ·{' '}
                        <span
                          className={
                            entry.action_type === 'AI Voice'
                              ? 'text-teal-700'
                              : entry.action_type === 'Completed'
                                ? 'text-emerald-700'
                                : 'text-slate-600'
                          }
                        >
                          {entry.action_type}
                        </span>
                      </span>
                      <span className="font-mono tabular-nums">{entry.created_at}</span>
                    </div>
                    <p className="mt-1 text-sm leading-relaxed text-slate-700">{entry.message}</p>
                  </li>
                ))}
              </ul>
            </section>

            {/* Emergency Contacts */}
            <section
              id="contacts"
              className="overflow-hidden rounded-2xl border border-slate-200 bg-white"
            >
              <div className="border-b border-slate-200 px-5 py-5 sm:px-6">
                <h2 className="text-lg font-bold tracking-tight text-slate-900">
                  Emergency Contacts
                </h2>
                <p className="mt-0.5 text-sm text-slate-600">
                  One-tap numbers for urgent medical support and family coordination.
                </p>
              </div>

              <ul className="divide-y divide-slate-200">
                {contacts.map((contact) => (
                  <li
                    key={contact.id}
                    className={`flex items-center justify-between gap-3 px-5 py-3.5 sm:px-6 ${
                      contact.is_critical ? 'bg-red-50/40' : 'bg-white'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900">{contact.name}</p>
                      <p className="text-xs text-slate-600">
                        {contact.relation} · {contact.availability}
                      </p>
                    </div>
                    <a
                      href={`tel:${contact.phone.replace(/\s+/g, '')}`}
                      className={`inline-flex min-h-[40px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border px-3.5 font-mono text-sm font-semibold tabular-nums transition-colors ${
                        contact.is_critical
                          ? 'border-red-300 bg-red-600 text-white hover:bg-red-700'
                          : 'border-slate-300 bg-white text-slate-900 hover:bg-slate-50'
                      }`}
                    >
                      <Phone className="h-3.5 w-3.5" />
                      {contact.phone}
                    </a>
                  </li>
                ))}
              </ul>
            </section>
          </div>
        </div>
      </main>

      {/* Subtle Footer */}
      <footer className="border-t border-slate-200 bg-white py-5 text-center text-xs text-slate-500">
        CareBridge · Home-Based Elder Care Coordination · TECHNEX-26 Hackathon Round 2 (PS ID: R3) ·
        All care records stay locally in SQLite on this device.
      </footer>

      {/* Prominent Floating Bottom-Right AI Microphone Button */}
      <button
        type="button"
        onClick={() => setIsVoiceOpen(true)}
        aria-label="Open AI Voice Medicine Assistant"
        className="fixed bottom-6 right-6 z-40 flex h-16 items-center gap-2.5 rounded-full bg-teal-700 px-5 text-white shadow-xl transition-transform duration-150 hover:scale-[1.03] hover:bg-teal-800 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-teal-700 active:scale-95"
      >
        <Mic className="h-7 w-7" />
        <span className="hidden pr-1 text-sm font-bold sm:inline">Voice Medicine AI</span>
      </button>

      {/* Toast Notification */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed bottom-6 left-6 z-50 max-w-sm rounded-xl border px-4 py-3 text-sm font-medium shadow-lg ${
            toast.tone === 'warning'
              ? 'border-amber-300 bg-amber-50 text-amber-950'
              : toast.tone === 'info'
                ? 'border-slate-300 bg-white text-slate-900'
                : 'border-teal-300 bg-teal-900 text-white'
          }`}
        >
          {toast.text}
        </div>
      )}

      {/* Modals */}
      <VoiceAssistantModal
        isOpen={isVoiceOpen}
        onClose={() => setIsVoiceOpen(false)}
        activeCaregiver={activeCaregiver.name}
        onTaskCreated={() => {
          void Promise.all([refreshTasks(), refreshLogs()]);
          showToast('AI Voice reminder added to Daily Routine & Handover Log.', 'success');
        }}
      />

      <TaskModal
        isOpen={isTaskModalOpen}
        onClose={() => setIsTaskModalOpen(false)}
        activeCaregiver={activeCaregiver.name}
        onCreated={() => {
          void Promise.all([refreshTasks(), refreshLogs()]);
          showToast('New care task added.', 'success');
        }}
      />

      <AppointmentModal
        isOpen={isApptModalOpen}
        onClose={() => setIsApptModalOpen(false)}
        activeCaregiver={activeCaregiver.name}
        onCreated={(appt) => {
          setAppointments((prev) => [...prev, appt]);
          void refreshLogs();
          showToast(`Scheduled visit with ${appt.doctor_name}.`, 'success');
        }}
      />
    </div>
  );
}
