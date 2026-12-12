export type NavPage =
  | 'dashboard'
  | 'farmers'
  | 'counter'
  | 'sessions'
  | 'payments'
  | 'receipts'
  | 'reports'
  | 'settings';

export interface User {
  id: number;
  name: string;
  email: string;
  business_name: string;
  mobile: string;
  currency: string;
  default_rate: number;
  language: 'en' | 'ta';
  theme: 'light' | 'dark';
  device_api_key_prefix: string | null;
  created_at: string;
}

export interface Capabilities {
  geminiConfigured: boolean;
  customYoloConfigured: boolean;
}

export interface Farmer {
  id: number;
  broker_id: number;
  farmer_code: string;
  farmer_name: string;
  mobile: string;
  village: string;
  district: string;
  address: string;
  farm_name: string;
  rate_per_coconut: number;
  notes: string;
  is_demo: number;
  registration_date: string;
  created_at: string;
  updated_at: string;
  session_count?: number;
  total_coconuts?: number;
  total_amount?: number;
  total_paid?: number;
  outstanding_amount?: number;
}

export interface HarvestingSession {
  id: number;
  broker_id: number;
  farmer_id: number;
  session_code: string;
  receipt_number: string | null;
  collection_date: string;
  coconut_count: number;
  ai_estimated_count: number;
  manually_corrected: number;
  rate_per_coconut: number;
  total_amount: number;
  paid_amount: number;
  outstanding_amount: number;
  payment_status: 'Pending' | 'Partially Paid' | 'Paid';
  session_status: 'In Progress' | 'Completed' | 'Cancelled';
  is_demo: number;
  created_at: string;
  completed_at: string | null;
  farmer_name?: string;
  farmer_code?: string;
  mobile?: string;
  village?: string;
  district?: string;
  address?: string;
  farm_name?: string;
}

export interface PaymentRecord {
  id: number;
  broker_id: number;
  farmer_id: number;
  session_id: number;
  amount: number;
  payment_method: 'Cash' | 'UPI' | 'Bank Transfer' | 'Other';
  payment_date: string;
  reference_number: string;
  notes: string;
  is_adjustment: number;
  created_at: string;
  session_code?: string;
  receipt_number?: string | null;
  farmer_name?: string;
  farmer_code?: string;
  mobile?: string;
}

export interface CountLog {
  id: number;
  session_id: number;
  detection_source:
    | 'gemini_vision'
    | 'camera_capture'
    | 'manual'
    | 'demo_counter'
    | 'iot_device'
    | 'custom_yolo'
    | 'post_completion_correction';
  detected_count: number;
  confirmed_count: number;
  confidence: string;
  correction_reason: string;
  created_at: string;
}

export interface DeviceEvent {
  id: number;
  broker_id: number;
  device_id: string;
  event_id: string;
  farmer_id: number | null;
  session_id: number | null;
  detected_count: number;
  event_timestamp: string;
  device_status: string;
  created_at: string;
  farmer_name?: string | null;
  farmer_code?: string | null;
  session_code?: string | null;
}

export interface CoconutDetection {
  id: number;
  label: string;
  box_2d: [number, number, number, number];
}

export interface CoconutAnalysisResult {
  estimatedCount: number;
  confidence: 'high' | 'medium' | 'low';
  confidenceScore: number;
  summary: string;
  detections: CoconutDetection[];
  modelUsed: string;
  disclaimer: string;
}

export interface DashboardData {
  hasDemoData: boolean;
  summary: {
    totalFarmers: number;
    demoFarmers: number;
    coconutsToday: number;
    coconutsThisMonth: number;
    totalCoconutsAllTime: number;
    totalPaymentAmount: number;
    totalPaidAmount: number;
    pendingPayments: number;
    completedSessions: number;
  };
  activeSession: HarvestingSession | null;
  charts: {
    daily: Array<{ date: string; label: string; coconuts: number; value: number }>;
    weekly: Array<{ label: string; coconuts: number; value: number }>;
    monthly: Array<{ label: string; coconuts: number; value: number }>;
  };
  topFarmers: Array<{
    id: number;
    farmer_code: string;
    farmer_name: string;
    village: string;
    is_demo: number;
    sessions_count: number;
    total_coconuts: number;
    total_amount: number;
    outstanding_amount: number;
  }>;
  recentSessions: HarvestingSession[];
}

export interface ReportData {
  totals: {
    totalSessions: number;
    totalCoconuts: number;
    totalCollectionValue: number;
    totalReceived: number;
    totalOutstanding: number;
  };
  daily: Array<{ period: string; sessions: number; coconuts: number; value: number; paid: number }>;
  weekly: Array<{ period: string; sessions: number; coconuts: number; value: number; paid: number }>;
  monthly: Array<{ period: string; sessions: number; coconuts: number; value: number; paid: number }>;
  farmerReport: Array<{
    id: number;
    farmer_code: string;
    farmer_name: string;
    mobile: string;
    village: string;
    district: string;
    current_rate: number;
    is_demo: number;
    sessions: number;
    total_coconuts: number;
    total_value: number;
    total_paid: number;
    outstanding_balance: number;
  }>;
}
