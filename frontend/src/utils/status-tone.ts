import type { PrintBatchReceivingStatus, TemplateStatus } from '@/types/catalog';
import type {
  AgencyContractStatus,
  AgentTransferDirection,
  AllocationRequestStatus,
  AllocationStatus,
  HoldingStatus,
  LossReportStatus,
  RecallStatus,
  TemporaryDeclarationStatus,
} from '@/types/custody';

type UserStatus = 'ENABLED' | 'LOCKED' | 'ONBOARDED' | 'NOT_ONBOARDED' | 'EMAIL_VERIFIED' | 'EMAIL_UNVERIFIED';

export type Status =
  | AgencyContractStatus
  | AgentTransferDirection
  | AllocationStatus
  | AllocationRequestStatus
  | HoldingStatus
  | LossReportStatus
  | RecallStatus
  | TemporaryDeclarationStatus
  | TemplateStatus
  | PrintBatchReceivingStatus
  | UserStatus
  | 'OVERDUE';

const GREEN = 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300';
const TEAL = 'bg-cyan-100 text-cyan-800 dark:bg-cyan-950 dark:text-cyan-300';
const BLUE = 'bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300';
const AMBER = 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300';
const RED = 'bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300';
const GREY = 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300';
const SOLID_ORANGE = 'bg-orange-700 text-white';

const STATUS_TONES = new Map<string, string>(Object.entries({
  AVAILABLE: GREEN,
  IN_TRANSIT: BLUE,
  WITH_AGENT: AMBER,
  ISSUED: TEAL,

  TO_AGENT: AMBER,
  FROM_AGENT: GREEN,

  RECORDED: TEAL,

  LOST: RED,
  DAMAGED: SOLID_ORANGE,

  PENDING: AMBER,
  APPROVED: GREEN,

  PENDING_CONFIRMATION: AMBER,
  CONFIRMED: GREEN,

  REQUESTED: AMBER,
  ALLOCATED: GREEN,
  WITHDRAWN: GREY,
  RETURNED: BLUE,
  REJECTED: RED,
  CANCELLED: GREY,
  OVERDUE: SOLID_ORANGE,

  ACTIVE: GREEN,
  RETIRED: GREY,
  UPCOMING: BLUE,
  EXPIRED: GREY,
  TERMINATED: RED,

  NOT_RECEIVED: GREY,
  PARTIALLY_RECEIVED: AMBER,
  FULLY_RECEIVED: GREEN,

  ENABLED: GREEN,
  LOCKED: RED,
  ONBOARDED: BLUE,
  NOT_ONBOARDED: AMBER,
  EMAIL_VERIFIED: TEAL,
  EMAIL_UNVERIFIED: GREY,
} satisfies Record<Status, string>));

export function getStatusTone(status: string): string {
  return STATUS_TONES.get(status) ?? GREY;
}
