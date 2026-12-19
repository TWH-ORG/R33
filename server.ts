import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import express, { type Request, type Response } from 'express';
import { createServer as createViteServer } from 'vite';
import {
  createAppointment,
  createLog,
  createTask,
  deleteAppointment,
  deleteTask,
  getAllAppointments,
  getAllEmergencyContacts,
  getAllLogs,
  getAllTasks,
  resetDemoData,
  toggleTask,
} from './server/db.ts';
import { analyzeVoiceMedicine, generateShiftHandoverSummary } from './server/gemini.ts';
import type { TaskCategory, TaskPriority, VoiceLanguage } from './src/types.ts';

const PORT = Number(process.env.PORT) || 3000;
const ALLOWED_CATEGORIES: TaskCategory[] = ['Medication', 'Meal', 'Walk', 'Vitals', 'Hygiene'];
const ALLOWED_PRIORITIES: TaskPriority[] = ['Normal', 'High'];

function cleanText(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

function parseId(raw: string): number | null {
  if (!/^\d+$/.test(raw)) return null;
  const num = Number(raw);
  return Number.isSafeInteger(num) && num > 0 ? num : null;
}

function isValidTime(value: string): boolean {
  const m = /^(\d{2}):(\d{2})$/.exec(value);
  if (!m) return false;
  const hh = Number(m[1]);
  const mm = Number(m[2]);
  return hh >= 0 && hh <= 23 && mm >= 0 && mm <= 59;
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '1mb' }));

  // Lightweight security headers without blocking iframe preview
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  // Health / privacy metadata
  app.get('/api/status', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      storage: 'Local SQLite (data/carebridge.db)',
      geminiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
    });
  });

  // Tasks CRUD
  app.get('/api/tasks', (_req: Request, res: Response) => {
    res.json(getAllTasks());
  });

  app.post('/api/tasks', (req: Request, res: Response) => {
    const title = cleanText(req.body?.title, 140);
    const categoryRaw = cleanText(req.body?.category, 32);
    const howToTake = cleanText(req.body?.how_to_take, 260);
    const scheduledTime = cleanText(req.body?.scheduled_time, 10);
    const priorityRaw = cleanText(req.body?.priority, 16);
    const addedVia = req.body?.added_via === 'AI Voice' ? 'AI Voice' : 'Manual';
    const caregiver = cleanText(req.body?.caregiver, 80) || 'Rahul (Son)';

    if (!title) {
      res.status(400).json({ error: 'Task title is required.' });
      return;
    }
    if (!isValidTime(scheduledTime)) {
      res.status(400).json({ error: 'Scheduled time must use 24-hour HH:MM format.' });
      return;
    }

    const category: TaskCategory = ALLOWED_CATEGORIES.includes(categoryRaw as TaskCategory)
      ? (categoryRaw as TaskCategory)
      : 'Medication';
    const priority: TaskPriority = ALLOWED_PRIORITIES.includes(priorityRaw as TaskPriority)
      ? (priorityRaw as TaskPriority)
      : 'Normal';

    const created = createTask({
      title,
      category,
      how_to_take: howToTake,
      scheduled_time: scheduledTime,
      priority,
      added_via: addedVia,
      caregiver,
    });
    res.status(201).json(created);
  });

  app.patch('/api/tasks/:id/toggle', (req: Request, res: Response) => {
    const id = parseId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Invalid task ID.' });
      return;
    }
    const caregiver = cleanText(req.body?.caregiver, 80) || 'Rahul (Son)';
    const updated = toggleTask(id, caregiver);
    if (!updated) {
      res.status(404).json({ error: 'Task not found.' });
      return;
    }
    res.json(updated);
  });

  app.delete('/api/tasks/:id', (req: Request, res: Response) => {
    const id = parseId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Invalid task ID.' });
      return;
    }
    const caregiver = cleanText(req.query?.caregiver ?? req.body?.caregiver, 80) || 'Rahul (Son)';
    const deleted = deleteTask(id, caregiver);
    if (!deleted) {
      res.status(404).json({ error: 'Task not found.' });
      return;
    }
    res.json({ deleted: true, id });
  });

  // Handover Logs
  app.get('/api/logs', (_req: Request, res: Response) => {
    res.json(getAllLogs());
  });

  app.post('/api/logs', (req: Request, res: Response) => {
    const message = cleanText(req.body?.message, 500);
    const caregiver = cleanText(req.body?.caregiver, 80) || 'Rahul (Son)';
    if (!message) {
      res.status(400).json({ error: 'Handover note message is required.' });
      return;
    }
    const created = createLog({
      caregiver,
      action_type: 'Note',
      message,
    });
    res.status(201).json(created);
  });

  // Appointments
  app.get('/api/appointments', (_req: Request, res: Response) => {
    res.json(getAllAppointments());
  });

  app.post('/api/appointments', (req: Request, res: Response) => {
    const doctorName = cleanText(req.body?.doctor_name, 100);
    const specialty = cleanText(req.body?.specialty, 100) || 'General Consultation';
    const dateTime = cleanText(req.body?.date_time, 80);
    const clinic = cleanText(req.body?.clinic, 140) || 'Local Clinic';
    const notes = cleanText(req.body?.notes, 280);
    const caregiver = cleanText(req.body?.caregiver, 80) || 'Rahul (Son)';

    if (!doctorName || !dateTime) {
      res.status(400).json({ error: 'Doctor name and date/time are required.' });
      return;
    }
    const created = createAppointment({
      doctor_name: doctorName,
      specialty,
      date_time: dateTime,
      clinic,
      notes,
      caregiver,
    });
    res.status(201).json(created);
  });

  app.delete('/api/appointments/:id', (req: Request, res: Response) => {
    const id = parseId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Invalid appointment ID.' });
      return;
    }
    const caregiver = cleanText(req.query?.caregiver ?? req.body?.caregiver, 80) || 'Rahul (Son)';
    const deleted = deleteAppointment(id, caregiver);
    if (!deleted) {
      res.status(404).json({ error: 'Appointment not found.' });
      return;
    }
    res.json({ deleted: true, id });
  });

  // Emergency Contacts
  app.get('/api/contacts', (_req: Request, res: Response) => {
    res.json(getAllEmergencyContacts());
  });

  // AI Voice Medicine Assistant
  app.post('/api/ai/voice-assistant', async (req: Request, res: Response) => {
    const transcript = cleanText(req.body?.transcript, 500);
    const language: VoiceLanguage = req.body?.language === 'hi-IN' ? 'hi-IN' : 'en-IN';
    const caregiver = cleanText(req.body?.caregiver, 80) || 'Rahul (Son)';
    const autoCreate = req.body?.auto_create !== false;

    if (!transcript) {
      res.status(400).json({ error: 'Please speak or type a medicine question first.' });
      return;
    }

    const existingTasks = getAllTasks();
    const aiResult = await analyzeVoiceMedicine(transcript, language, existingTasks);

    let createdTask = null;
    if (autoCreate && aiResult.should_set_reminder) {
      createdTask = createTask({
        title: aiResult.medicine_name,
        category: aiResult.category,
        how_to_take: aiResult.how_to_take,
        scheduled_time: aiResult.scheduled_time,
        priority: aiResult.priority,
        added_via: 'AI Voice',
        caregiver,
      });
    }

    res.json({
      transcript,
      language,
      ...aiResult,
      created_task: createdTask,
    });
  });

  // AI Shift Handover Brief
  app.post('/api/ai/handover-summary', async (req: Request, res: Response) => {
    const caregiver = cleanText(req.body?.caregiver, 80) || 'Rahul (Son)';
    const tasks = getAllTasks();
    const logs = getAllLogs();
    const summary = await generateShiftHandoverSummary(tasks, logs, caregiver);

    res.json({
      ...summary,
      generated_at: new Date().toLocaleTimeString('en-IN', {
        hour: '2-digit',
        minute: '2-digit',
        hour12: true,
      }),
    });
  });

  // Reset Demo Data
  app.post('/api/reset', (_req: Request, res: Response) => {
    resetDemoData();
    res.json({
      reset: true,
      tasks: getAllTasks(),
      logs: getAllLogs(),
      appointments: getAllAppointments(),
      contacts: getAllEmergencyContacts(),
    });
  });

  // Unknown API route fallback
  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  // Vite dev middleware vs production static serving
  const isProd = process.env.NODE_ENV === 'production';
  const distDir = path.resolve(process.cwd(), 'dist');

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else if (fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`CareBridge server running at http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start CareBridge server:', err);
  process.exit(1);
});
