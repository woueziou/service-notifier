const API_BASE = import.meta.env.VITE_API_URL || "/api"

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message)
    this.name = "ApiError"
  }
}

/**
 * Appel à l'API avec le cookie de session. Ne redirige jamais : l'expiration
 * de session est traitée en un seul endroit (voir main.tsx).
 */
export async function api<T>(path: string, options?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    credentials: "include",
    headers: { "Content-Type": "application/json", ...options?.headers },
  }).catch(() => {
    throw new ApiError(0, "network error")
  })
  if (!res.ok) {
    // Les handlers Fuego renvoient { title }, les middlewares { message }.
    // `detail` n'est jamais lu : il peut contenir des messages de base de données.
    const body = (await res.json().catch(() => ({}))) as { message?: string; title?: string }
    throw new ApiError(res.status, body.message || body.title || `HTTP ${res.status}`)
  }
  // Une page HTML en 200 signale un proxy /api absent (repli SPA de nginx).
  return res.json().catch(() => {
    throw new ApiError(res.status, "invalid response")
  })
}

// --- Auth ---

export type Role = "viewer" | "admin" | "super_admin"

export interface MeResponse {
  email: string
  role: Role
  created_at: string
}

export interface AdminUser {
  id: string
  email: string
  role: Role
  created_at: string
}

/** Répond toujours « check_your_email », que le compte existe ou non. */
export async function requestLogin(email: string): Promise<void> {
  await api("/auth/request-login", { method: "POST", body: JSON.stringify({ email }) })
}

export async function verifyLogin(email: string, code: string): Promise<void> {
  await api("/auth/verify-login", { method: "POST", body: JSON.stringify({ email, code }) })
}

export async function logout(): Promise<void> {
  await api("/auth/logout", { method: "POST" })
}

export const whoami = () => api<MeResponse>("/auth/me")

export const listAdminUsers = () => api<AdminUser[]>("/auth/admin-users")

export const addAdminUser = (email: string, role: "viewer" | "admin") =>
  api<AdminUser>("/auth/admin-users", { method: "POST", body: JSON.stringify({ email, role }) })

export async function deleteAdminUser(id: string): Promise<void> {
  await api(`/auth/admin-users/${id}`, { method: "DELETE" })
}

// --- Types ---

export interface Consumer {
  id: string
  name: string
  email_prefix: string
  sender_email: string
  active: boolean
  suspended: boolean
  suspended_reason?: string
  suspended_at?: string
  created_at: string
}

export interface CreateConsumerRequest {
  name: string
  email_prefix: string
}

export interface CreateConsumerResponse {
  id: string
  name: string
  email_prefix: string
  sender_email: string
  api_key: string
  /** Renvoyé une seule fois, à la création. */
  hmac_secret?: string
}

export type JobStatus = "pending" | "delivered" | "failed" | "bounced"

export interface Job {
  id: string
  consumer_id: string
  status: JobStatus
  /** Tableau JSON sérialisé, ex. '["a@b.c"]'. */
  to: string
  subject: string
  body?: string
  error?: string
  delivered_at?: string
  created_at: string
  updated_at: string
}

export interface JobListResponse {
  jobs: Job[]
  total: number
  limit: number
  offset: number
}

export interface DLQEntry {
  id: string
  fields: Record<string, string>
}

export interface DLQPage {
  /** Les plus récents d'abord. */
  entries: DLQEntry[]
  total: number
  next_cursor?: string
}

export type JobSortKey = "created_at" | "status" | "subject" | "to"

export interface ListJobsParams {
  consumer_id?: string
  status?: string
  limit?: number
  offset?: number
  /** Recherche sur les destinataires, l'objet et l'identifiant. */
  q?: string
  /** Bornes ISO 8601 sur la date de création (from inclus, to exclu). */
  from?: string
  to?: string
  sort?: JobSortKey
  order?: "asc" | "desc"
}

export function parseRecipients(to: string): string[] {
  try {
    const v: unknown = JSON.parse(to)
    if (Array.isArray(v)) return v.map(String)
  } catch {
    /* ancien format : chaîne simple */
  }
  return to ? [to] : []
}

// --- API functions ---

export const listConsumers = () => api<Consumer[]>("/admin/consumers")

export const getConsumer = (id: string) => api<Consumer>(`/admin/consumers/${id}`)

export const createConsumer = (data: CreateConsumerRequest) =>
  api<CreateConsumerResponse>("/admin/consumers", { method: "POST", body: JSON.stringify(data) })

const query = (params: object) => {
  const search = new URLSearchParams()
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== "" && v !== 0) search.set(k, String(v))
  const qs = search.toString()
  return qs ? `?${qs}` : ""
}

export const listJobs = (params: ListJobsParams = {}) => api<JobListResponse>(`/admin/jobs${query(params)}`)

export async function getJob(id: string): Promise<Job> {
  return api<Job>(`/admin/jobs/${id}`)
}

export async function suspendConsumer(id: string): Promise<void> {
  await api(`/admin/consumers/${id}/suspend`, { method: "POST" })
}

export async function reactivateConsumer(id: string): Promise<void> {
  await api(`/admin/consumers/${id}/reactivate`, { method: "POST" })
}

export const listDLQ = (params: { count?: number; cursor?: string } = {}) => api<DLQPage>(`/admin/dlq${query(params)}`)

export async function replayDLQ(id: string): Promise<void> {
  await api(`/admin/dlq/${id}/replay`, { method: "POST" })
}

export interface ReplayResult {
  id: string
  ok: boolean
  error?: string
}

export const replayManyDLQ = (ids: string[]) =>
  api<{ results: ReplayResult[] }>("/admin/dlq/replay", { method: "POST", body: JSON.stringify({ ids }) })

export const resendJob = (id: string) => api<{ job_id: string }>(`/admin/jobs/${id}/resend`, { method: "POST" })

export interface Credentials {
  api_key: string
  hmac_secret: string
}

export const rotateKey = (id: string) => api<Credentials>(`/admin/consumers/${id}/rotate-key`, { method: "POST" })

export async function deleteConsumer(id: string): Promise<void> {
  await api(`/admin/consumers/${id}`, { method: "DELETE" })
}

export interface ActivityDay {
  /** Jour local au format AAAA-MM-JJ. */
  date: string
  delivered: number
  failed: number
  bounced: number
  pending: number
}

export const getActivity = (params: { days: number; consumer_id?: string }) =>
  api<ActivityDay[]>(`/admin/stats/activity${query({ ...params, tz: Intl.DateTimeFormat().resolvedOptions().timeZone })}`)

export interface AuditLog {
  id: string
  consumer_id: string
  ip: string
  endpoint: string
  method: string
  status_code: number
  job_id: string
  created_at: string
}

export const listAuditLogs = (params: { consumer_id: string; limit?: number; offset?: number }) =>
  api<{ logs: AuditLog[]; total: number }>(`/admin/audit-logs${query(params)}`)

export interface ServerConfig {
  sender_domain: string
  rate_limit_per_consumer: number
  rate_limit_per_ip: number
  max_retries: number
  max_bounce_rate: number
  min_jobs_for_bounce: number
}

export const getConfig = () => api<ServerConfig>("/admin/config")

// --- Stats ---

export interface ConsumerStats {
  id: string
  name: string
  active: boolean
  suspended: boolean
  sender_email: string
  total_jobs: number
  bounce_rate: number
  rate_limit_current: number
  rate_limit_max: number
}

export interface StatsSummary {
  total_consumers: number
  active_consumers: number
  suspended_consumers: number
  total_jobs: number
}

export interface StatsResponse {
  summary: StatsSummary
  consumers: ConsumerStats[]
}

export async function getStats(): Promise<StatsResponse> {
  return api<StatsResponse>("/admin/stats")
}

// --- Santé du serveur ---

export interface HealthResponse {
  status: string
  db: boolean
  redis: boolean
}

export const getHealth = () => api<HealthResponse>("/health")
