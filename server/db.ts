import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type {
  CareTask,
  DoctorAppointment,
  EmergencyContact,
  HandoverLog,
  LogActionType,
  TaskAddedVia,
  TaskCategory,
  TaskPriority,
  TaskStatus,
} from '../src/types.ts';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_PATH = path.join(DATA_DIR, 'carebridge.db');

if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

const db = new DatabaseSync(DB_PATH);

db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');

function initSchema() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS tasks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      category TEXT NOT NULL CHECK (category IN ('Medication', 'Meal', 'Walk', 'Vitals', 'Hygiene')),
      how_to_take TEXT NOT NULL DEFAULT '',
      scheduled_time TEXT NOT NULL,
      priority TEXT NOT NULL DEFAULT 'Normal' CHECK (priority IN ('Normal', 'High')),
      status TEXT NOT NULL DEFAULT 'Pending' CHECK (status IN ('Pending', 'Done', 'Overdue')),
      completed_by TEXT,
      completed_at TEXT,
      added_via TEXT NOT NULL DEFAULT 'Manual' CHECK (added_via IN ('Manual', 'AI Voice')),
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      caregiver TEXT NOT NULL,
      action_type TEXT NOT NULL,
      message TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS appointments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      doctor_name TEXT NOT NULL,
      specialty TEXT NOT NULL,
      date_time TEXT NOT NULL,
      clinic TEXT NOT NULL,
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS emergency_contacts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      relation TEXT NOT NULL,
      phone TEXT NOT NULL,
      availability TEXT NOT NULL,
      is_critical INTEGER NOT NULL DEFAULT 0
    );
  `);
}

function nowTimeString(): string {
  const now = new Date();
  return now.toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
}

function seedDemoData() {
  const nowIso = new Date().toISOString();

  const insertTask = db.prepare(`
    INSERT INTO tasks (title, category, how_to_take, scheduled_time, priority, status, completed_by, completed_at, added_via, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const seedTasks: Array<[string, TaskCategory, string, string, TaskPriority, TaskStatus, string | null, string | null, TaskAddedVia]> = [
    [
      'Morning BP Medicine — Amlodipine 5mg',
      'Medication',
      '1 tablet with lukewarm water right after breakfast',
      '08:00',
      'High',
      'Done',
      'Rahul (Son)',
      '08:12 AM',
      'Manual',
    ],
    [
      'Fasting Blood Sugar Check',
      'Vitals',
      'Use glucometer on ring finger; note reading in handover log',
      '07:30',
      'High',
      'Done',
      'Rahul (Son)',
      '07:38 AM',
      'Manual',
    ],
    [
      'Low-Salt Warm Breakfast & Tea',
      'Meal',
      '2 soft idlis or daliya with mild sambar; ginger tea without sugar',
      '08:30',
      'Normal',
      'Done',
      'Rahul (Son)',
      '08:55 AM',
      'Manual',
    ],
    [
      'Metformin 500mg (Diabetes)',
      'Medication',
      '1 tablet after lunch with a full glass of room-temperature water',
      '13:30',
      'High',
      'Overdue',
      null,
      null,
      'Manual',
    ],
    [
      'Afternoon Vitamin D3 (60,000 IU weekly / 1000 IU daily)',
      'Medication',
      '1 softgel capsule with milk or after lunch for better absorption',
      '14:15',
      'Normal',
      'Pending',
      null,
      null,
      'AI Voice',
    ],
    [
      'Gentle Courtyard Walk (20 mins)',
      'Walk',
      'Wear cushioned walking shoes; carry water bottle and walking stick',
      '17:30',
      'Normal',
      'Pending',
      null,
      null,
      'Manual',
    ],
    [
      'Evening Blood Pressure & SpO2 Check',
      'Vitals',
      'Rest quietly for 5 minutes seated before reading on left arm',
      '18:30',
      'High',
      'Pending',
      null,
      null,
      'Manual',
    ],
    [
      'Light Dinner & Warm Turmeric Milk',
      'Meal',
      'Moong dal khichdi with steamed vegetables; low salt and ghee',
      '20:00',
      'Normal',
      'Pending',
      null,
      null,
      'Manual',
    ],
    [
      'Night Calcium + Joint Care Tablet',
      'Medication',
      '1 tablet after dinner with water; wait 30 min before lying down',
      '21:00',
      'Normal',
      'Pending',
      null,
      null,
      'Manual',
    ],
  ];

  for (const row of seedTasks) {
    insertTask.run(...row, nowIso);
  }

  const insertLog = db.prepare(`
    INSERT INTO logs (caregiver, action_type, message, created_at)
    VALUES (?, ?, ?, ?)
  `);

  const seedLogs: Array<[string, LogActionType, string, string]> = [
    [
      'Rahul (Son)',
      'Completed',
      'Completed Fasting Blood Sugar Check — reading was 118 mg/dL (within target range).',
      '07:38 AM',
    ],
    [
      'Rahul (Son)',
      'Completed',
      'Completed Morning BP Medicine — Amlodipine 5mg with warm water after breakfast.',
      '08:12 AM',
    ],
    [
      'Rahul (Son)',
      'Note',
      'Morning BP checked at 126/82 mmHg. Rajeshwar Ji slept well and had a good appetite.',
      '09:04 AM',
    ],
    [
      'Priya (Daughter)',
      'AI Voice',
      'Added reminder via AI Voice: Afternoon Vitamin D3 at 02:15 PM (with milk after lunch).',
      '11:20 AM',
    ],
    [
      'Sunita (Home Nurse)',
      'Note',
      'Reviewed weekly pillbox stock — Amlodipine has 6 tablets left; refill by Sunday.',
      '12:15 PM',
    ],
  ];

  for (const row of seedLogs) {
    insertLog.run(...row);
  }

  const insertAppt = db.prepare(`
    INSERT INTO appointments (doctor_name, specialty, date_time, clinic, notes, created_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `);

  const seedAppointments: Array<[string, string, string, string, string]> = [
    [
      'Dr. Arvind Mehta',
      'Cardiologist & Internal Medicine',
      'Tomorrow, 10:30 AM',
      'Apollo Clinic, Indiranagar · Room 204',
      'Carry morning BP logbook, HbA1c lab report, and current prescription strip.',
    ],
    [
      'Dr. Kavita Deshmukh',
      'Diabetology & Senior Care',
      'Thu, 24 Dec · 04:00 PM',
      'Fortis Care Center, OPD Wing B',
      'Quarterly diabetes review and Vitamin D dosage check.',
    ],
    [
      'Ramesh Physiotherapy Visit',
      'Home Mobility & Knee Care',
      'Sat, 26 Dec · 09:00 AM',
      'Home Visit — Living Room',
      '30-minute gentle knee strengthening and balance exercises.',
    ],
  ];

  for (const row of seedAppointments) {
    insertAppt.run(...row, nowIso);
  }

  const insertContact = db.prepare(`
    INSERT INTO emergency_contacts (name, relation, phone, availability, is_critical)
    VALUES (?, ?, ?, ?, ?)
  `);

  const seedContacts: Array<[string, string, string, string, number]> = [
    ['National Ambulance', 'Medical Emergency (India)', '108', '24×7 Toll-Free', 1],
    ['Emergency Helpline', 'All-in-One Police / Fire / Med', '112', '24×7 Toll-Free', 1],
    ['Dr. Arvind Mehta', 'Family Doctor & Cardiologist', '+91 98450 22190', '09:00 AM – 08:00 PM', 0],
    ['Apollo Hospital Casualty', 'Nearest Hospital (2.4 km)', '080 2630 4050', '24×7 Emergency Desk', 1],
    ['Rahul Sharma (Son)', 'Primary Family Caregiver', '+91 98201 44120', 'Always On Call', 0],
    ['Priya Sharma (Daughter)', 'Secondary Family Caregiver', '+91 98201 55318', 'Evening / Backup', 0],
  ];

  for (const row of seedContacts) {
    insertContact.run(...row);
  }
}

initSchema();

const taskCountRow = db.prepare('SELECT COUNT(*) AS count FROM tasks').get() as { count: number };
if (taskCountRow.count === 0) {
  seedDemoData();
}

export function getAllTasks(): CareTask[] {
  const rows = db
    .prepare(
      `SELECT id, title, category, how_to_take, scheduled_time, priority, status, completed_by, completed_at, added_via, created_at
       FROM tasks
       ORDER BY
         CASE status WHEN 'Overdue' THEN 0 WHEN 'Pending' THEN 1 ELSE 2 END,
         scheduled_time ASC,
         id ASC`
    )
    .all() as unknown as CareTask[];
  return rows;
}

export function getTaskById(id: number): CareTask | undefined {
  return db
    .prepare(
      `SELECT id, title, category, how_to_take, scheduled_time, priority, status, completed_by, completed_at, added_via, created_at
       FROM tasks WHERE id = ?`
    )
    .get(id) as unknown as CareTask | undefined;
}

export interface CreateTaskInput {
  title: string;
  category: TaskCategory;
  how_to_take: string;
  scheduled_time: string;
  priority: TaskPriority;
  added_via: TaskAddedVia;
  caregiver: string;
}

export function createTask(input: CreateTaskInput): CareTask {
  const createdAt = new Date().toISOString();
  const res = db
    .prepare(
      `INSERT INTO tasks (title, category, how_to_take, scheduled_time, priority, status, completed_by, completed_at, added_via, created_at)
       VALUES (?, ?, ?, ?, ?, 'Pending', NULL, NULL, ?, ?)`
    )
    .run(
      input.title,
      input.category,
      input.how_to_take,
      input.scheduled_time,
      input.priority,
      input.added_via,
      createdAt
    );

  const insertedId = Number(res.lastInsertRowid);
  const actionType: LogActionType = input.added_via === 'AI Voice' ? 'AI Voice' : 'Added';
  const logMsg =
    input.added_via === 'AI Voice'
      ? `Added reminder via AI Voice: ${input.title} at ${formatTo12Hour(input.scheduled_time)}${input.how_to_take ? ` (${input.how_to_take})` : ''}.`
      : `Added ${input.category.toLowerCase()} task: ${input.title} scheduled for ${formatTo12Hour(input.scheduled_time)}.`;

  createLog({
    caregiver: input.caregiver,
    action_type: actionType,
    message: logMsg,
  });

  return getTaskById(insertedId)!;
}

export function toggleTask(id: number, caregiver: string): CareTask | null {
  const existing = getTaskById(id);
  if (!existing) return null;

  const isCompleting = existing.status !== 'Done';
  const nextStatus: TaskStatus = isCompleting ? 'Done' : 'Pending';
  const completedBy = isCompleting ? caregiver : null;
  const completedAt = isCompleting ? nowTimeString() : null;

  db.prepare(
    `UPDATE tasks SET status = ?, completed_by = ?, completed_at = ? WHERE id = ?`
  ).run(nextStatus, completedBy, completedAt, id);

  createLog({
    caregiver,
    action_type: 'Completed',
    message: isCompleting
      ? `Marked "${existing.title}" as Done${existing.how_to_take ? ` (${existing.how_to_take})` : ''}.`
      : `Reopened "${existing.title}" as Pending.`,
  });

  return getTaskById(id)!;
}

export function deleteTask(id: number, caregiver: string): boolean {
  const existing = getTaskById(id);
  if (!existing) return false;

  const res = db.prepare('DELETE FROM tasks WHERE id = ?').run(id);
  if (Number(res.changes) > 0) {
    createLog({
      caregiver,
      action_type: 'System',
      message: `Removed task "${existing.title}" from daily routine.`,
    });
    return true;
  }
  return false;
}

export function getAllLogs(): HandoverLog[] {
  return db
    .prepare(
      `SELECT id, caregiver, action_type, message, created_at
       FROM logs
       ORDER BY id DESC`
    )
    .all() as unknown as HandoverLog[];
}

export function createLog(input: {
  caregiver: string;
  action_type: LogActionType;
  message: string;
}): HandoverLog {
  const ts = nowTimeString();
  const res = db
    .prepare(
      `INSERT INTO logs (caregiver, action_type, message, created_at)
       VALUES (?, ?, ?, ?)`
    )
    .run(input.caregiver, input.action_type, input.message, ts);

  return db
    .prepare('SELECT id, caregiver, action_type, message, created_at FROM logs WHERE id = ?')
    .get(Number(res.lastInsertRowid)) as unknown as HandoverLog;
}

export function getAllAppointments(): DoctorAppointment[] {
  return db
    .prepare(
      `SELECT id, doctor_name, specialty, date_time, clinic, notes, created_at
       FROM appointments
       ORDER BY id ASC`
    )
    .all() as unknown as DoctorAppointment[];
}

export function createAppointment(input: {
  doctor_name: string;
  specialty: string;
  date_time: string;
  clinic: string;
  notes: string;
  caregiver: string;
}): DoctorAppointment {
  const createdAt = new Date().toISOString();
  const res = db
    .prepare(
      `INSERT INTO appointments (doctor_name, specialty, date_time, clinic, notes, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`
    )
    .run(
      input.doctor_name,
      input.specialty,
      input.date_time,
      input.clinic,
      input.notes,
      createdAt
    );

  createLog({
    caregiver: input.caregiver,
    action_type: 'Appointment',
    message: `Scheduled appointment with ${input.doctor_name} (${input.specialty}) — ${input.date_time}.`,
  });

  return db
    .prepare(
      `SELECT id, doctor_name, specialty, date_time, clinic, notes, created_at
       FROM appointments WHERE id = ?`
    )
    .get(Number(res.lastInsertRowid)) as unknown as DoctorAppointment;
}

export function deleteAppointment(id: number, caregiver: string): boolean {
  const existing = db
    .prepare('SELECT id, doctor_name FROM appointments WHERE id = ?')
    .get(id) as unknown as { id: number; doctor_name: string } | undefined;
  if (!existing) return false;

  const res = db.prepare('DELETE FROM appointments WHERE id = ?').run(id);
  if (Number(res.changes) > 0) {
    createLog({
      caregiver,
      action_type: 'Appointment',
      message: `Cancelled appointment with ${existing.doctor_name}.`,
    });
    return true;
  }
  return false;
}

export function getAllEmergencyContacts(): EmergencyContact[] {
  return db
    .prepare(
      `SELECT id, name, relation, phone, availability, is_critical
       FROM emergency_contacts
       ORDER BY is_critical DESC, id ASC`
    )
    .all() as unknown as EmergencyContact[];
}

export function resetDemoData(): void {
  db.exec('DELETE FROM tasks;');
  db.exec('DELETE FROM logs;');
  db.exec('DELETE FROM appointments;');
  db.exec('DELETE FROM emergency_contacts;');
  db.exec("DELETE FROM sqlite_sequence WHERE name IN ('tasks', 'logs', 'appointments', 'emergency_contacts');");
  seedDemoData();
}

export function formatTo12Hour(hhmm: string): string {
  const match = /^(\d{2}):(\d{2})$/.exec(hhmm.trim());
  if (!match) return hhmm;
  const h = Number(match[1]);
  const m = match[2];
  const suffix = h >= 12 ? 'PM' : 'AM';
  const hour12 = h % 12 === 0 ? 12 : h % 12;
  return `${String(hour12).padStart(2, '0')}:${m} ${suffix}`;
}
