/** Mirrors backend/src/campaigns and backend/src/leads views. */
export type StageKind = "OPEN" | "BOOKED" | "WON" | "LOST" | "DNC";
export type LeadFieldType = "TEXT" | "NUMBER" | "DATE" | "EMAIL" | "PHONE" | "URL" | "SELECT";
export type CallOutcome =
  | "NO_ANSWER"
  | "BUSY"
  | "VOICEMAIL"
  | "WRONG_NUMBER"
  | "GATEKEEPER"
  | "INTERESTED"
  | "NOT_INTERESTED"
  | "CALLBACK_REQUESTED"
  | "APPOINTMENT_BOOKED"
  | "DO_NOT_CONTACT";

export interface Stage {
  id: string;
  name: string;
  color: string;
  position: number;
  kind: StageKind;
}

export interface LeadField {
  id: string;
  key: string;
  label: string;
  type: LeadFieldType;
  options: string[];
  position: number;
  showOnCard: boolean;
}

export interface Campaign {
  id: string;
  name: string;
  description: string | null;
  teamId: string | null;
  team: { id: string; name: string } | null;
  timezone: string;
  callingHoursStart: string;
  callingHoursEnd: string;
  callingDays: number[];
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
  stages: Stage[];
  fields: LeadField[];
  _count: { leads: number };
}

export interface Lead {
  id: string;
  campaignId: string;
  batchId: string | null;
  stageId: string;
  assignedToId: string | null;
  listDate: string;
  businessName: string | null;
  contactName: string | null;
  title: string | null;
  phone: string;
  altPhones: string[];
  email: string | null;
  website: string | null;
  address: string | null;
  city: string | null;
  state: string | null;
  zip: string | null;
  timezone: string;
  decisionMakerName: string | null;
  decisionMakerTitle: string | null;
  decisionMakerEmail: string | null;
  decisionMakerPhone: string | null;
  customFields: Record<string, string | number | boolean | null>;
  doNotContact: boolean;
  callAttempts: number;
  lastCalledAt: string | null;
  lastOutcome: CallOutcome | null;
  nextFollowUpAt: string | null;
  createdAt: string;
  updatedAt: string;
  stage: Pick<Stage, "id" | "name" | "color" | "kind" | "position">;
  assignedTo: { id: string; firstName: string; lastName: string } | null;
}

export interface LeadPage {
  items: Lead[];
  total: number;
  page: number;
  pageSize: number;
}

export interface LeadFilters {
  campaignId?: string;
  batchId?: string;
  stageId?: string;
  assignedTo?: string;
  search?: string;
  year?: number;
  month?: number;
  week?: number;
  from?: string;
  to?: string;
  includeDnc?: boolean;
  sort?: string;
  order?: "asc" | "desc";
  page?: number;
  pageSize?: number;
}

export interface PeriodTree {
  year: number;
  count: number;
  months: { month: number; count: number; weeks: { week: number; count: number }[] }[];
}

export interface ImportReport {
  total: number;
  valid: number;
  imported: number;
  invalid: { row: number; reason: string }[];
  duplicates: { row: number; phone: string; inFile: boolean }[];
  batchId: string | null;
}

export type LeadUpdate = Partial<
  Pick<
    Lead,
    | "phone"
    | "altPhones"
    | "businessName"
    | "contactName"
    | "title"
    | "email"
    | "website"
    | "address"
    | "city"
    | "state"
    | "zip"
    | "timezone"
    | "decisionMakerName"
    | "decisionMakerTitle"
    | "decisionMakerEmail"
    | "decisionMakerPhone"
    | "stageId"
    | "assignedToId"
    | "doNotContact"
  >
> & { customFields?: Record<string, string | number | boolean | null> };

export const OUTCOME_LABELS: Record<CallOutcome, string> = {
  NO_ANSWER: "No answer",
  BUSY: "Busy",
  VOICEMAIL: "Voicemail",
  WRONG_NUMBER: "Wrong number",
  GATEKEEPER: "Gatekeeper",
  INTERESTED: "Interested",
  NOT_INTERESTED: "Not interested",
  CALLBACK_REQUESTED: "Callback requested",
  APPOINTMENT_BOOKED: "Appointment booked",
  DO_NOT_CONTACT: "Do not contact",
};

export const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];
