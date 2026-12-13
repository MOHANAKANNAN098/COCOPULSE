export type UserRole = 'super_admin' | 'broker';
export type AccountStatus = 'active' | 'suspended' | 'archived';

export type NavPage =
  | 'dashboard'
  | 'farmers'
  | 'counter'
  | 'sessions'
  | 'payments'
  | 'receipts'
  | 'reports'
  | 'settings'
  | 'admin_dashboard'
  | 'admin_brokers'
  | 'admin_farmers'
  | 'admin_farms'
  | 'admin_sessions'
  | 'admin_records'
  | 'admin_payments'
  | 'admin_media'
  | 'admin_reports'
  | 'admin_alerts'
  | 'admin_logs'
  | 'admin_users'
  | 'admin_settings';

export interface User {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  account_status: AccountStatus;
  business_name: string;
  mobile: string;
  address?: string;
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
  supabaseConnected: boolean;
  supabaseUrl: string;
  storageMode: 'supabase' | 'local_server_fallback';
  needsAdminBootstrap?: boolean;
}

export interface BrokerRecord {
  id: string;
  user_id: string;
  broker_code: string;
  broker_name: string;
  business_name: string;
  email: string;
  phone: string;
  address: string;
  role?: UserRole;
  account_status: AccountStatus;
  registration_date: string;
  created_at: string;
  total_farmers: number;
  total_farms: number;
  total_sessions: number;
  total_coconuts: number;
  total_harvest_value: number;
  total_paid: number;
  total_outstanding: number;
}

export interface Farm {
  id: string;
  broker_id: string;
  farmer_id: string;
  farm_code: string;
  farm_name: string;
  gps_latitude: number | null;
  gps_longitude: number | null;
  address: string;
  village: string;
  district: string;
  farm_photo_path: string | null;
  farm_photo_media_id?: string | null;
  status: 'active' | 'archived';
  registration_date: string;
  created_at: string;
  updated_at: string;
  farmer_name?: string;
  farmer_code?: string;
  broker_name?: string;
  total_coconuts?: number;
  total_sessions?: number;
}

export interface Farmer {
  id: string;
  broker_id: string;
  broker_name?: string;
  farmer_code: string;
  farmer_name: string;
  mobile: string;
  village: string;
  district: string;
  state?: string;
  pin_code?: string;
  address: string;
  farm_name: string;
  profile_photo_path?: string | null;
  rate_per_coconut: number;
  notes: string;
  status?: 'active' | 'archived';
  is_demo: number;
  registration_date: string;
  created_at: string;
  updated_at: string;
  farm_count?: number;
  session_count?: number;
  total_coconuts?: number;
  total_amount?: number;
  total_paid?: number;
  outstanding_amount?: number;
}

export interface HarvestingSession {
  id: string;
  broker_id: string;
  broker_name?: string;
  farmer_id: string;
  farm_id?: string | null;
  session_code: string;
  receipt_number: string | null;
  collection_date: string;
  start_time?: string;
  end_time?: string | null;
  coconut_count: number;
  ai_estimated_count: number;
  confirmed_count?: number;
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
  farm_code?: string;
}

export interface HarvestRecordItem {
  id: string;
  session_id: string;
  session_code?: string;
  broker_id: string;
  broker_name?: string;
  farmer_id: string;
  farmer_name?: string;
  farmer_code?: string;
  farm_id: string | null;
  farm_name?: string;
  coconut_count: number;
  counting_method: string;
  verification_status: 'pending' | 'verified' | 'corrected' | 'flagged';
  recorded_at: string;
}

export interface PaymentRecord {
  id: string;
  broker_id: string;
  broker_name?: string;
  farmer_id: string;
  farm_id?: string | null;
  session_id: string;
  total_amount?: number;
  amount: number;
  outstanding_after?: number;
  payment_method: 'Cash' | 'UPI' | 'Bank Transfer' | 'Other';
  payment_date: string;
  reference_number: string;
  notes: string;
  payment_status?: 'Pending' | 'Partially Paid' | 'Paid';
  is_adjustment: number;
  created_at: string;
  session_code?: string;
  receipt_number?: string | null;
  farmer_name?: string;
  farmer_code?: string;
  mobile?: string;
}

export interface CountLog {
  id: string;
  session_id: string;
  detection_source:
    | 'gemini_vision'
    | 'browser_vision'
    | 'camera_capture'
    | 'manual'
    | 'demo_counter'
    | 'iot_device'
    | 'custom_yolo'
    | 'post_completion_correction';
  previous_count?: number;
  detected_count: number;
  confirmed_count: number;
  confidence: string;
  correction_reason: string;
  updated_by?: string | null;
  created_at: string;
}

export interface MediaFileRecord {
  id: string;
  broker_id: string;
  broker_name?: string;
  farmer_id: string | null;
  farmer_name?: string;
  farmer_code?: string;
  farm_id: string | null;
  farm_name?: string;
  session_id: string | null;
  session_code?: string;
  file_name: string;
  file_type: string;
  category:
    | 'coconut_detection'
    | 'harvest_verification'
    | 'farmer_photo'
    | 'farm_photo'
    | 'receipt'
    | 'report'
    | 'document';
  storage_bucket: string;
  storage_path: string;
  uploaded_by: string;
  uploaded_by_name?: string;
  file_size: number;
  created_at: string;
  signed_url?: string;
}

export interface AlertRecord {
  id: string;
  broker_id: string | null;
  broker_name?: string;
  alert_type:
    | 'count_mismatch'
    | 'duplicate_entry'
    | 'duplicate_payment'
    | 'ai_error'
    | 'failed_upload'
    | 'missing_info'
    | 'unusual_correction'
    | 'system';
  title: string;
  description: string;
  severity: 'low' | 'medium' | 'high' | 'critical';
  farmer_id: string | null;
  farmer_name?: string;
  farm_id: string | null;
  session_id: string | null;
  session_code?: string;
  status: 'open' | 'acknowledged' | 'resolved';
  resolved_by: string | null;
  resolved_at: string | null;
  created_at: string;
}

export interface AuditLogRecord {
  id: string;
  user_id: string | null;
  user_name?: string;
  user_email?: string;
  user_role: string;
  broker_id: string | null;
  broker_name?: string;
  action: string;
  entity_type: string;
  entity_id: string;
  description: string;
  metadata: Record<string, unknown>;
  created_at: string;
}

export interface DeviceEvent {
  id: string;
  broker_id: string;
  device_id: string;
  event_id: string;
  farmer_id: string | null;
  session_id: string | null;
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
    totalFarms?: number;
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
    id: string;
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

export interface AdminDashboardData {
  range: string;
  from: string;
  to: string;
  stats: {
    totalBrokers: number;
    activeBrokers: number;
    totalFarmers: number;
    totalFarms: number;
    totalSessions: number;
    totalCoconuts: number;
    totalHarvestValue: number;
    totalPaymentsCount: number;
    totalAmountPaid: number;
    pendingPayments: number;
    totalUploadedMedia: number;
    totalReceipts: number;
    totalReportsExported: number;
    activeAlerts: number;
  };
  charts: {
    daily: Array<{ label: string; coconuts: number; value: number }>;
    monthly: Array<{ label: string; coconuts: number; value: number }>;
    byBroker: Array<{ name: string; coconuts: number; value: number }>;
    byFarmer: Array<{ name: string; coconuts: number; value: number }>;
    byFarm: Array<{ name: string; coconuts: number; value: number }>;
    paymentSplit: Array<{ name: string; value: number }>;
  };
  recentActivity: AuditLogRecord[];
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
    id: string;
    farmer_code: string;
    farmer_name: string;
    broker_name?: string;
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
