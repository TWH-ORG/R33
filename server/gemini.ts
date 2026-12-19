import { GoogleGenAI } from '@google/genai';
import type {
  CareTask,
  HandoverLog,
  TaskCategory,
  TaskPriority,
  VoiceLanguage,
} from '../src/types.ts';

function getClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function stripJsonCodeFences(raw: string): string {
  const trimmed = raw.trim();
  const fenced = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(trimmed);
  if (fenced) {
    return fenced[1].trim();
  }
  const firstBrace = trimmed.indexOf('{');
  const lastBrace = trimmed.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    return trimmed.slice(firstBrace, lastBrace + 1);
  }
  return trimmed;
}

function sanitizeTime(value: unknown, fallback = '09:00'): string {
  if (typeof value !== 'string') return fallback;
  const match = /^(\d{1,2}):(\d{2})$/.exec(value.trim());
  if (!match) return fallback;
  const hh = Number(match[1]);
  const mm = Number(match[2]);
  if (hh < 0 || hh > 23 || mm < 0 || mm > 59) return fallback;
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

function sanitizeCategory(value: unknown): TaskCategory {
  const allowed: TaskCategory[] = ['Medication', 'Meal', 'Walk', 'Vitals', 'Hygiene'];
  if (typeof value === 'string' && allowed.includes(value as TaskCategory)) {
    return value as TaskCategory;
  }
  return 'Medication';
}

function sanitizePriority(value: unknown): TaskPriority {
  return value === 'High' ? 'High' : 'Normal';
}

export interface ParsedVoiceResponse {
  medicine_name: string;
  when_to_take: string;
  how_to_take: string;
  guidance_reply: string;
  should_set_reminder: boolean;
  scheduled_time: string;
  category: TaskCategory;
  priority: TaskPriority;
  ai_source: 'gemini' | 'local-fallback';
  ai_notice?: string;
}

function buildLocalVoiceFallback(
  transcript: string,
  language: VoiceLanguage,
  existingTasks: CareTask[],
  reason: string
): ParsedVoiceResponse {
  const lower = transcript.toLowerCase();

  let medicineName = 'Daily Medicine';
  let whenToTake = '09:00 AM (After Breakfast)';
  let scheduledTime = '09:00';
  let howToTake = '1 tablet with a glass of clean water after meal';
  let category: TaskCategory = 'Medication';
  let priority: TaskPriority = 'Normal';

  if (lower.includes('amlodipine') || lower.includes('bp')) {
    medicineName = 'Amlodipine 5mg (BP Medicine)';
    whenToTake = '08:00 AM · After Breakfast';
    scheduledTime = '08:00';
    howToTake = '1 tablet with lukewarm water right after breakfast';
    priority = 'High';
  } else if (lower.includes('vitamin d') || lower.includes('d3')) {
    medicineName = 'Vitamin D3';
    whenToTake = '02:00 PM · After Lunch';
    scheduledTime = '14:00';
    howToTake = '1 softgel capsule with milk or right after lunch for better absorption';
    priority = 'Normal';
  } else if (lower.includes('metformin') || lower.includes('sugar') || lower.includes('diabetes')) {
    medicineName = 'Metformin 500mg (Diabetes)';
    whenToTake = '01:30 PM · After Lunch';
    scheduledTime = '13:30';
    howToTake = '1 tablet with water immediately after lunch to prevent stomach upset';
    priority = 'High';
  } else if (lower.includes('calcium')) {
    medicineName = 'Calcium + Vitamin D Tablet';
    whenToTake = '09:00 PM · After Dinner';
    scheduledTime = '21:00';
    howToTake = '1 tablet after dinner with water; stay upright for 30 minutes';
    priority = 'Normal';
  } else if (lower.includes('walk') || lower.includes('tah') || lower.includes('saair')) {
    medicineName = 'Gentle Evening Walk';
    whenToTake = '05:30 PM · Evening';
    scheduledTime = '17:30';
    howToTake = 'Walk gently for 15–20 minutes in comfortable shoes and carry water';
    category = 'Walk';
  } else if (lower.includes('dawai') || lower.includes('medicine') || lower.includes('tablet')) {
    const matched = existingTasks.find((t) =>
      t.category === 'Medication' && lower.includes(t.title.split(' ')[0].toLowerCase())
    );
    if (matched) {
      medicineName = matched.title;
      scheduledTime = matched.scheduled_time;
      whenToTake = `${matched.scheduled_time} (Scheduled Routine)`;
      howToTake = matched.how_to_take;
      priority = matched.priority;
    } else {
      medicineName = transcript.trim().slice(0, 60);
    }
  }

  // Detect explicit time words in English/Hindi
  if (lower.includes('subah') || lower.includes('morning')) {
    scheduledTime = '08:00';
    whenToTake = '08:00 AM · Morning after breakfast';
  } else if (lower.includes('dopahar') || lower.includes('afternoon') || lower.includes('lunch')) {
    scheduledTime = '14:00';
    whenToTake = '02:00 PM · Afternoon after lunch';
  } else if (lower.includes('shaam') || lower.includes('evening')) {
    scheduledTime = '18:00';
    whenToTake = '06:00 PM · Evening';
  } else if (lower.includes('raat') || lower.includes('night') || lower.includes('dinner')) {
    scheduledTime = '21:00';
    whenToTake = '09:00 PM · Night after dinner';
  }

  const timeMatch = /\b(\d{1,2})(?::(\d{2}))?\s*(am|pm|baje)\b/i.exec(lower);
  if (timeMatch) {
    let h = Number(timeMatch[1]);
    const m = timeMatch[2] ? Number(timeMatch[2]) : 0;
    const period = timeMatch[3].toLowerCase();
    if (period === 'pm' && h < 12) h += 12;
    if (period === 'am' && h === 12) h = 0;
    if (period === 'baje' && (lower.includes('shaam') || lower.includes('raat') || lower.includes('dopahar')) && h < 12) {
      h += 12;
    }
    if (h >= 0 && h <= 23 && m >= 0 && m <= 59) {
      scheduledTime = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
    }
  }

  const shouldSetReminder =
    !lower.startsWith('when') &&
    !lower.startsWith('how') &&
    !lower.startsWith('what') &&
    !lower.includes('kab leni') &&
    !lower.includes('kaise leni')
      ? true
      : lower.includes('remind') ||
        lower.includes('set') ||
        lower.includes('leni hai') ||
        lower.includes('yaad dila') ||
        lower.includes('add');

  const guidanceReply =
    language === 'hi-IN'
      ? `Namaste Rajeshwar Ji. ${medicineName} ko ${whenToTake} par lein. Kaise lena hai: ${howToTake}. Kripya hamesha apne doctor ki di gayi parchi ke anusaar hi dawai lein.`
      : `Hello Rajeshwar Ji. Take ${medicineName} at ${whenToTake}. How to take it: ${howToTake}. Please always follow your doctor's exact prescription.`;

  return {
    medicine_name: medicineName,
    when_to_take: whenToTake,
    how_to_take: howToTake,
    guidance_reply: guidanceReply,
    should_set_reminder: shouldSetReminder || true,
    scheduled_time: scheduledTime,
    category,
    priority,
    ai_source: 'local-fallback',
    ai_notice: reason,
  };
}

export async function analyzeVoiceMedicine(
  transcript: string,
  language: VoiceLanguage,
  existingTasks: CareTask[]
): Promise<ParsedVoiceResponse> {
  const ai = getClient();
  if (!ai) {
    return buildLocalVoiceFallback(
      transcript,
      language,
      existingTasks,
      'Gemini API key not configured in environment — using offline local parser so the demo remains smooth.'
    );
  }

  const routineContext = existingTasks
    .map((t) => `- ${t.title} (${t.category}, ${t.scheduled_time}, ${t.how_to_take}, status: ${t.status})`)
    .join('\n');

  const targetLanguage = language === 'hi-IN' ? 'simple warm Hindi (written in Devanagari script or clear Hinglish easy for speech synthesis)' : 'warm, simple Indian English';

  const systemInstruction = `You are CareBridge, a caring, calm, and clear elder-care medicine assistant helping a 74-year-old Indian grandfather (Rajeshwar Ji) and his family caregivers.
Always be reassuring, clear, and concise. Never prescribe new drugs or change dosages — always include a polite reminder to follow the doctor's prescription.
Extract structured JSON with these exact keys:
- medicine_name: string (clear title of medicine or care task)
- when_to_take: string (friendly time & meal timing, e.g. "08:00 AM · After Breakfast")
- how_to_take: string (simple dosage/instructions, e.g. "1 tablet with lukewarm water after meal")
- guidance_reply: string (2-3 warm, easy-to-hear sentences spoken aloud in ${targetLanguage}, explaining when and how to take it plus a polite reminder to follow the doctor's prescription)
- should_set_reminder: boolean (true if the user is adding a reminder, describing a medicine they need to take, or asking to be reminded; false only if purely chatting)
- scheduled_time: string (24-hour "HH:MM" format)
- category: one of "Medication", "Meal", "Walk", "Vitals", "Hygiene"
- priority: "High" for BP/heart/diabetes/urgent medicines or vitals checks, otherwise "Normal"`;

  try {
    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      system_instruction: systemInstruction,
      input: `User spoke (${language}): "${transcript}"\n\nExisting care schedule for context:\n${routineContext}\n\nReturn ONLY the JSON object matching the schema.`,
      generation_config: { thinking_level: 'low' },
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            medicine_name: { type: 'string' },
            when_to_take: { type: 'string' },
            how_to_take: { type: 'string' },
            guidance_reply: { type: 'string' },
            should_set_reminder: { type: 'boolean' },
            scheduled_time: { type: 'string' },
            category: {
              type: 'string',
              enum: ['Medication', 'Meal', 'Walk', 'Vitals', 'Hygiene'],
            },
            priority: {
              type: 'string',
              enum: ['Normal', 'High'],
            },
          },
          required: [
            'medicine_name',
            'when_to_take',
            'how_to_take',
            'guidance_reply',
            'should_set_reminder',
            'scheduled_time',
            'category',
            'priority',
          ],
        },
      },
    });

    const rawText = interaction.output_text ?? '';
    const cleaned = stripJsonCodeFences(rawText);
    const parsed = JSON.parse(cleaned) as Record<string, unknown>;

    return {
      medicine_name:
        typeof parsed.medicine_name === 'string' && parsed.medicine_name.trim()
          ? parsed.medicine_name.trim()
          : 'Medicine Reminder',
      when_to_take:
        typeof parsed.when_to_take === 'string' && parsed.when_to_take.trim()
          ? parsed.when_to_take.trim()
          : '09:00 AM',
      how_to_take:
        typeof parsed.how_to_take === 'string' && parsed.how_to_take.trim()
          ? parsed.how_to_take.trim()
          : 'Follow doctor prescription instructions with water.',
      guidance_reply:
        typeof parsed.guidance_reply === 'string' && parsed.guidance_reply.trim()
          ? parsed.guidance_reply.trim()
          : 'Please take this medicine as directed by your doctor.',
      should_set_reminder: Boolean(parsed.should_set_reminder),
      scheduled_time: sanitizeTime(parsed.scheduled_time, '09:00'),
      category: sanitizeCategory(parsed.category),
      priority: sanitizePriority(parsed.priority),
      ai_source: 'gemini',
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unable to reach Gemini API';
    return buildLocalVoiceFallback(
      transcript,
      language,
      existingTasks,
      `Using offline local guidance fallback (${msg.slice(0, 120)}).`
    );
  }
}

export interface GeneratedHandoverSummary {
  bullets: string[];
  missed_task_risk: string;
  risk_level: 'Low' | 'Moderate' | 'High';
  whatsapp_text: string;
  ai_source: 'gemini' | 'local-fallback';
  ai_notice?: string;
}

function buildLocalHandoverFallback(
  tasks: CareTask[],
  logs: HandoverLog[],
  activeCaregiver: string,
  reason: string
): GeneratedHandoverSummary {
  const done = tasks.filter((t) => t.status === 'Done');
  const overdue = tasks.filter((t) => t.status === 'Overdue');
  const pendingHigh = tasks.filter((t) => t.status === 'Pending' && t.priority === 'High');
  const nextPending = tasks.filter((t) => t.status === 'Pending')[0];
  const latestNote = logs.find((l) => l.action_type === 'Note');

  const bullets = [
    `Completed ${done.length} of ${tasks.length} daily care items so far (latest shift: ${activeCaregiver}).`,
    overdue.length > 0
      ? `Urgent overdue: ${overdue.map((t) => `${t.title} (${t.scheduled_time})`).join(', ')}.`
      : 'No overdue medications or vitals checks right now.',
    nextPending
      ? `Next upcoming routine: ${nextPending.title} at ${nextPending.scheduled_time} — ${nextPending.how_to_take || 'see care checklist'}.`
      : 'All scheduled tasks for today are complete.',
    latestNote
      ? `Latest family note (${latestNote.caregiver}): "${latestNote.message}"`
      : `Total handover updates recorded today: ${logs.length}.`,
  ];

  const riskLevel: 'Low' | 'Moderate' | 'High' =
    overdue.length > 0 ? 'High' : pendingHigh.length > 0 ? 'Moderate' : 'Low';

  const missedTaskRisk =
    overdue.length > 0
      ? `High Risk: ${overdue[0].title} scheduled at ${overdue[0].scheduled_time} is overdue. Please confirm immediately with Rajeshwar Ji before the next meal/dose window.`
      : pendingHigh.length > 0
        ? `Moderate Risk: ${pendingHigh.length} high-priority item(s) still pending today (${pendingHigh.map((t) => t.title).join(', ')}). Keep the reminder chime active.`
        : 'Low Risk: All high-priority medications and vitals are on track.';

  const whatsappText = [
    `*CareBridge Shift Handover — Rajeshwar Ji*`,
    `From: ${activeCaregiver}`,
    '',
    ...bullets.map((b) => `• ${b}`),
    '',
    `*Missed-Task Risk (${riskLevel}):* ${missedTaskRisk}`,
  ].join('\n');

  return {
    bullets,
    missed_task_risk: missedTaskRisk,
    risk_level: riskLevel,
    whatsapp_text: whatsappText,
    ai_source: 'local-fallback',
    ai_notice: reason,
  };
}

export async function generateShiftHandoverSummary(
  tasks: CareTask[],
  logs: HandoverLog[],
  activeCaregiver: string
): Promise<GeneratedHandoverSummary> {
  const ai = getClient();
  if (!ai) {
    return buildLocalHandoverFallback(
      tasks,
      logs,
      activeCaregiver,
      'Gemini API key not configured in environment — generated concise local shift brief from SQLite records.'
    );
  }

  const taskList = tasks
    .map(
      (t) =>
        `[${t.status}] ${t.scheduled_time} | ${t.title} (${t.category}, Priority: ${t.priority}) | Instructions: ${t.how_to_take}${t.completed_by ? ` | Done by ${t.completed_by} at ${t.completed_at}` : ''}`
    )
    .join('\n');

  const logList = logs
    .slice(0, 10)
    .map((l) => `- ${l.created_at} | ${l.caregiver} (${l.action_type}): ${l.message}`)
    .join('\n');

  try {
    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      system_instruction: `You are CareBridge's Shift Handover Assistant for an Indian family caring for Rajeshwar Ji (74, hypertension, mild diabetes).
Summarize today's progress for the incoming family caregiver in strict JSON:
- bullets: array of EXACTLY 4 crisp, practical bullet points (no leading dashes/bullets in the strings) covering completed care, overdue/urgent items, next upcoming tasks with timings, and notable vitals/notes.
- missed_task_risk: 1-2 sentences describing the biggest missed-task risk right now and what the next caregiver should do first.
- risk_level: "Low" | "Moderate" | "High"
- whatsapp_text: clean WhatsApp-ready formatted message using *bold* titles and bullet points (•).`,
      input: `Outgoing caregiver: ${activeCaregiver}\n\nToday's Tasks:\n${taskList}\n\nRecent Handover Log:\n${logList}\n\nReturn ONLY the JSON object.`,
      generation_config: { thinking_level: 'low' },
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            bullets: {
              type: 'array',
              items: { type: 'string' },
            },
            missed_task_risk: { type: 'string' },
            risk_level: {
              type: 'string',
              enum: ['Low', 'Moderate', 'High'],
            },
            whatsapp_text: { type: 'string' },
          },
          required: ['bullets', 'missed_task_risk', 'risk_level', 'whatsapp_text'],
        },
      },
    });

    const rawText = interaction.output_text ?? '';
    const cleaned = stripJsonCodeFences(rawText);
    const parsed = JSON.parse(cleaned) as Record<string, unknown>;

    const bullets = Array.isArray(parsed.bullets)
      ? parsed.bullets.filter((b): b is string => typeof b === 'string' && b.trim().length > 0).slice(0, 4)
      : [];

    const riskLevel: 'Low' | 'Moderate' | 'High' =
      parsed.risk_level === 'High' || parsed.risk_level === 'Moderate' ? parsed.risk_level : 'Low';

    const missedTaskRisk =
      typeof parsed.missed_task_risk === 'string' && parsed.missed_task_risk.trim()
        ? parsed.missed_task_risk.trim()
        : 'Review pending high-priority medicines before the next shift.';

    const whatsappText =
      typeof parsed.whatsapp_text === 'string' && parsed.whatsapp_text.trim()
        ? parsed.whatsapp_text.trim()
        : `*CareBridge Shift Handover*\nFrom: ${activeCaregiver}\n\n${bullets.map((b) => `• ${b}`).join('\n')}\n\n*Risk (${riskLevel}):* ${missedTaskRisk}`;

    if (bullets.length === 0) {
      return buildLocalHandoverFallback(tasks, logs, activeCaregiver, 'AI returned an empty summary; using local brief.');
    }

    return {
      bullets,
      missed_task_risk: missedTaskRisk,
      risk_level: riskLevel,
      whatsapp_text: whatsappText,
      ai_source: 'gemini',
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unable to reach Gemini API';
    return buildLocalHandoverFallback(
      tasks,
      logs,
      activeCaregiver,
      `Using offline local handover summary (${msg.slice(0, 120)}).`
    );
  }
}
