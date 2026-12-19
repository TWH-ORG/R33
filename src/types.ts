export type TaskCategory = 'Medication' | 'Meal' | 'Walk' | 'Vitals' | 'Hygiene';
export type TaskPriority = 'Normal' | 'High';
export type TaskStatus = 'Pending' | 'Done' | 'Overdue';
export type TaskAddedVia = 'Manual' | 'AI Voice';
export type LogActionType = 'Completed' | 'Added' | 'AI Voice' | 'Note' | 'Appointment' | 'System';
export type VoiceLanguage = 'en-IN' | 'hi-IN';

export interface CareTask {
  id: number;
  title: string;
  category: TaskCategory;
  how_to_take: string;
  scheduled_time: string; // HH:MM 24h format
  priority: TaskPriority;
  status: TaskStatus;
  completed_by: string | null;
  completed_at: string | null;
  added_via: TaskAddedVia;
  created_at: string;
}

export interface HandoverLog {
  id: number;
  caregiver: string;
  action_type: LogActionType;
  message: string;
  created_at: string;
}

export interface DoctorAppointment {
  id: number;
  doctor_name: string;
  specialty: string;
  date_time: string;
  clinic: string;
  notes: string;
  created_at: string;
}

export interface EmergencyContact {
  id: number;
  name: string;
  relation: string;
  phone: string;
  availability: string;
  is_critical: number;
}

export interface CaregiverProfile {
  id: string;
  name: string;
  role: string;
  shift: string;
  avatar: string;
  phone: string;
}

export interface VoiceAssistantResult {
  transcript: string;
  language: VoiceLanguage;
  medicine_name: string;
  when_to_take: string;
  how_to_take: string;
  guidance_reply: string;
  should_set_reminder: boolean;
  scheduled_time: string;
  category: TaskCategory;
  priority: TaskPriority;
  created_task: CareTask | null;
  ai_source: 'gemini' | 'local-fallback';
  ai_notice?: string;
}

export interface HandoverSummaryResult {
  bullets: string[];
  missed_task_risk: string;
  risk_level: 'Low' | 'Moderate' | 'High';
  whatsapp_text: string;
  generated_at: string;
  ai_source: 'gemini' | 'local-fallback';
  ai_notice?: string;
}

export interface DashboardMetrics {
  completedToday: number;
  pendingRoutine: number;
  priorityOrOverdue: number;
  handoverLogs: number;
}

export const CAREGIVERS: CaregiverProfile[] = [
  {
    id: 'rahul',
    name: 'Rahul (Son)',
    role: 'Primary Family Caregiver',
    shift: 'Morning Shift · 07:00 – 14:00',
    avatar: '/src/assets/images/caregiver_rahul_1797684902201.jpg',
    phone: '+91 98201 44120',
  },
  {
    id: 'priya',
    name: 'Priya (Daughter)',
    role: 'Evening Family Caregiver',
    shift: 'Evening Shift · 14:00 – 21:00',
    avatar: '/src/assets/images/caregiver_priya_1797684901585.jpg',
    phone: '+91 98201 55318',
  },
  {
    id: 'amit',
    name: 'Amit (Brother)',
    role: 'Night & Emergency Support',
    shift: 'Overnight Support · 21:00 – 07:00',
    avatar: '/src/assets/images/caregiver_amit_1797684904382.jpg',
    phone: '+91 98204 71209',
  },
  {
    id: 'sunita',
    name: 'Sunita (Home Nurse)',
    role: 'Certified Elder Care Nurse',
    shift: 'Weekday Visits · 09:00 – 17:00',
    avatar: '/src/assets/images/caregiver_nurse_1797684901278.jpg',
    phone: '+91 98119 60842',
  },
];

export const CARE_RECIPIENT = {
  name: 'Rajeshwar Sharma',
  shortName: 'Rajeshwar Ji',
  age: 74,
  conditions: 'Hypertension · Mild Type 2 Diabetes · Vitamin D Deficiency',
  bloodGroup: 'B+',
  allergies: 'Penicillin',
  avatar: '/src/assets/images/care_recipient_portrait_1797684902504.jpg',
};
