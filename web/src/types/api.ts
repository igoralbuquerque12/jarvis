/** Mirrors SubscriptionPlanFeatures (server/src/subscription/constants). */
export interface PlanFeatures {
  messageLimit: boolean;
  eventsManagement: boolean;
  fullFinanceManagement: boolean;
}

export interface Plan {
  id: string;
  name: string;
  price: number;
  plan: number;
  features: PlanFeatures;
}

export type ProfileSubscription = Plan;

export interface ProfileMe {
  name: string;
  about: string;
  timezone: string;
  token: string;
  whatsappLinked: boolean;
  whatsappNumber: string | null;
  subscription: ProfileSubscription;
  createdAt: string;
}

export type EventSeriesType = 'UNIQUE' | 'RECURRENCE';

export type RecurrenceMode = 'HOUR' | 'DAY' | 'WEEK' | 'MONTH';

export type EventExecutionStatus =
  | 'PENDING'
  | 'PROCESSING'
  | 'COMPLETED'
  | 'FAILED'
  | 'CANCELLED';

export interface UpcomingEvent {
  id: string;
  content: string;
  scheduledAt: string;
  status: EventExecutionStatus;
  /** Failure reason; only set when `status` is `FAILED`. */
  observabilitys: string | null;
  series: {
    id: string;
    type: EventSeriesType;
    recurrenceInterval: number | null;
    recurrenceMode: RecurrenceMode | null;
  };
}

export type EventListTab = 'upcoming' | 'past';

export interface EventPage {
  items: UpcomingEvent[];
  total: number;
  page: number;
  limit: number;
  counts: { upcoming: number; past: number };
}

export interface CreateEventPayload {
  type: EventSeriesType;
  /** Local date-time without offset (`2026-10-23T09:00`), read in the profile timezone. */
  startAt: string;
  content: string;
  recurrenceInterval?: number;
  recurrenceMode?: RecurrenceMode;
}

export interface UpdateEventPayload {
  content?: string;
  startAt?: string;
}

// ── Finance ──────────────────────────────────────────────────────────────────

export interface FinanceAccount {
  id: string;
  name: string;
  type: string;
  currency: string;
  /** Current balance (opening balance plus every transaction). */
  balance: number;
  institution?: string;
  icon?: string;
  isDefault: boolean;
}

export type TransactionType = 'debit' | 'credit';

export interface FinanceCategory {
  id: string;
  name: string;
  icon?: string;
  color?: string;
  isDefault: boolean;
}

export interface Transaction {
  id: string;
  description: string;
  amount: number;
  type: TransactionType;
  date: string;
  notes?: string;
  currency: string;
  accountId?: string;
  categoryId?: string;
  category?: FinanceCategory;
}

export interface TransactionSummary {
  income: number;
  expense: number;
  net: number;
}

export interface TransactionPage {
  items: Transaction[];
  total: number;
  page: number;
  limit: number;
  summary: TransactionSummary;
}

export interface Rule {
  id: string;
  name: string;
  priority: number;
  conditionsOp: string;
  conditions: RuleCondition[];
  actions: RuleAction[];
  isActive: boolean;
}

export interface RuleCondition {
  field: string;
  operator: string;
  value: string;
}

export interface RuleAction {
  type: string;
  categoryId?: string;
  value?: string;
}

export interface Goal {
  id: string;
  name: string;
  targetAmount: number;
  currentAmount: number;
  currency: string;
  targetDate?: string;
  icon?: string;
  color?: string;
  status: string;
  percentage: number;
  createdAt: string;
}

export type RecurringFrequency = 'daily' | 'weekly' | 'monthly' | 'yearly';

export interface RecurringTransaction {
  id: string;
  description: string;
  amount: number;
  type: TransactionType;
  frequency: RecurringFrequency;
  dayOfMonth?: number;
  currency: string;
  startDate: string;
  endDate?: string;
  nextDueDate: string;
  isActive: boolean;
  accountId?: string;
  categoryId?: string;
}

export type AssetType = 'stock' | 'crypto' | 'real_estate' | 'fixed_income' | 'other';

export interface Asset {
  id: string;
  name: string;
  type: AssetType;
  currency: string;
  currentValue?: number;
  purchaseDate?: string;
  purchasePrice?: number;
  ticker?: string;
  units?: number;
  averagePrice?: number;
  totalCost?: number;
  realizedGain?: number;
}

export type AssetTradeKind = 'buy' | 'sell';

export interface AssetTrade {
  id: string;
  assetId: string;
  kind: AssetTradeKind;
  quantity: number;
  price: number;
  fee: number;
  date: string;
  notes?: string;
}

// ── API keys ─────────────────────────────────────────────────────────────────

export interface ApiKey {
  id: string;
  name: string;
  prefix: string;
  active: boolean;
  lastUsedAt: string | null;
  createdAt: string;
}

/** Returned only once, right after creation. */
export interface CreatedApiKey extends ApiKey {
  secret: string;
}

// ── Health check ─────────────────────────────────────────────────────────────

export type HealthCheckHttpMethod = 'GET' | 'POST';

export interface HealthCheckConfig {
  id: string;
  name: string;
  url: string;
  httpMethod: HealthCheckHttpMethod;
  endpoint: string;
  authKey: string | null;
  hasAuthValue: boolean;
  alertMessage: string;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CreateHealthCheckConfigPayload {
  name: string;
  url: string;
  httpMethod: HealthCheckHttpMethod;
  endpoint?: string;
  authKey?: string;
  authValue?: string;
  alertMessage: string;
}

export interface UpdateHealthCheckConfigPayload {
  name?: string;
  url?: string;
  httpMethod?: HealthCheckHttpMethod;
  endpoint?: string;
  authKey?: string | null;
  authValue?: string | null;
  alertMessage?: string;
  active?: boolean;
}

// ── Database information (knowledge) ─────────────────────────────────────────

/** RAG indexing of a base: searchable by the assistant only when READY. */
export type KnowledgeIndexStatus = 'PENDING' | 'PROCESSING' | 'READY' | 'FAILED';

export interface DatabaseInformation {
  id: string;
  name: string;
  content: string;
  indexStatus: KnowledgeIndexStatus;
  indexedAt: string | null;
  chunkCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface DatabaseInformationPayload {
  content: string;
}

/** Tool group an MCP client may use. Mirrors `MCP_PERMISSIONS` on the server. */
export type McpPermission = 'events' | 'finance' | 'knowledge' | 'whatsapp';

/** An AI app (Claude, ChatGPT, Gemini…) connected to Jarvis over MCP. */
export interface McpConnection {
  id: string;
  /** Name the app gave itself when it registered (not verified). */
  clientName: string;
  /** Where the app receives its codes, e.g. "claude.ai". */
  redirectHosts: string[];
  permissions: McpPermission[];
  createdAt: string;
  lastUsedAt: string | null;
}

/** What the consent screen shows for a pending authorization. */
export interface McpConsentRequest {
  clientName: string;
  redirectHost: string;
  permissions: McpPermission[];
  reconnecting: boolean;
}

/** Where the browser goes after the user decides on the consent screen. */
export interface McpConsentDecision {
  redirectUri: string;
}
