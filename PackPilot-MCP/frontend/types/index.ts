export interface Trip {
  id?: string | number;
  trip_name?: string;
  name?: string;
  origin?: string;
  destination?: string;
  departure_date?: string;
  return_date?: string | null;
  trip_status?: string;
  status?: string;
  purpose?: string | null;
}

export interface AuditCollisionDetails {
  has_collision?: boolean;
  flight_arrival?: string;
  event_start?: string;
  buffer_minutes?: number;
  buffer_end?: string;
  requires_review?: boolean;
}

export interface AuditFinding {
  id?: string;
  event_name?: string;
  message?: string;
  description?: string;
  status?: string;
  severity?: string;
  check_score?: number;
  collision?: boolean | AuditCollisionDetails;
  requires_review?: boolean;
  finding?: { description?: string; severity?: string; status?: string } | null;
  created_at?: string;
}

export interface WeatherData {
  destination?: string;
  country?: string;
  date?: string;
  weather?: string;
  temperature_max_c?: number;
  temperature_min_c?: number;
  rain_probability_percent?: number;
  rainfall_mm?: number;
  maximum_wind_speed_kmh?: number;
}

export interface DashboardSummary {
  status?: string;
  readiness_score?: number;
  upcoming_trips?: number;
  pending_alerts?: number;
  pending_approvals?: number;
  trip?: {
    destination?: string | null;
    flight?: ExtractedTravelDetails | null;
    hotel?: ExtractedTravelDetails | null;
  };
  checklist?: {
    flight_booking?: boolean;
    hotel_booking?: boolean;
    packing_list?: boolean;
    weather_check?: boolean;
  };
}

export interface AuditSummary {
  status?: string;
  total_checks?: number;
  collisions?: number;
  clear_checks?: number;
  audit_score?: number | null;
  score_message?: string;
}

export interface CalendarEvent {
  id?: string;
  title?: string;
  description?: string;
  location?: string | null;
  start_time?: string;
  end_time?: string;
}

export interface ExtractedTravelDetails {
  email_id?: string | number;
  source?: string;
  sender?: string;
  subject?: string;
  type?: string;
  destination?: string;
  flight_number?: string;
  departure_date?: string;
  departure_time?: string;
  arrival_time?: string;
  airline?: string;
  status?: string;
  delay_minutes?: number;
  hotel_name?: string;
  check_in?: string;
  check_out?: string;
  [key: string]: unknown;
}

export interface ExtractedEmailRecord {
  status?: string;
  message?: string;
  extracted_details?: ExtractedTravelDetails;
}

export interface ExtractedEmailsResponse {
  status?: string;
  count?: number;
  extracted_emails?: ExtractedEmailRecord[];
}

export interface EmailTripSummary {
  status?: string;
  message?: string;
  trip_summary?: {
    destination?: string | null;
    flight?: ExtractedTravelDetails | null;
    hotel?: ExtractedTravelDetails | null;
    departure_date?: string | null;
    check_in?: string | null;
    check_out?: string | null;
  };
}

export interface AdminStats {
  total_users?: number;
  total_trips?: number;
  active_automations?: number;
  pending_approvals?: number;
}

export interface AirlineRefundGuide {
  id: string;
  airline_name: string;
  iata_codes: string[];
  refund_portal_url: string;
  manage_booking_url: string;
  support_email?: string | null;
  support_phone?: string | null;
  supports_email_claim: boolean;
  process_steps: string[];
  required_documents: string[];
}

export interface RefundAssessment {
  flight: {
    airline: string;
    flight_number: string;
    booking_reference?: string | null;
    origin?: string | null;
    destination?: string | null;
    departure_date?: string | null;
    status: string;
    delay_minutes: number;
  };
  guide: AirlineRefundGuide;
  eligibility: {
    eligible: boolean;
    disruption_type: string;
    severity: "high" | "medium" | "low" | string;
    headline: string;
    summary: string;
    frameworks: string[];
  };
  claim_kit: {
    subject: string;
    body: string;
    mailto_url?: string | null;
    copy_summary: string;
  };
  gmail_refund_updates: Array<{
    email_id?: string | null;
    subject: string;
    snippet: string;
  }>;
  live_checked?: boolean;
  live_error?: string | null;
}

export type RefundClaimStatus = "eligible" | "submitted" | "follow_up" | "refunded";

export interface RefundClaim {
  id: string;
  airline: string;
  flight_number: string;
  booking_reference?: string | null;
  origin?: string | null;
  destination?: string | null;
  departure_date?: string | null;
  disruption_type: string;
  delay_minutes: number;
  claim_status: RefundClaimStatus;
  notes: string;
  created_at: string;
  updated_at: string;
}
