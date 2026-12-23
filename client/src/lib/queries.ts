import { keepPreviousData, queryOptions } from "@tanstack/react-query"
import * as api from "@/lib/api"

/** Une seule définition par ressource : clés et fonctions de requête partagées. */
export const qk = {
  me: ["whoami"] as const,
  consumers: ["consumers"] as const,
  consumer: (id: string) => ["consumers", id] as const,
  jobs: ["jobs"] as const,
  job: (id: string) => ["jobs", "detail", id] as const,
  dlq: ["dlq"] as const,
  stats: ["stats"] as const,
  admins: ["admin-users"] as const,
  health: ["health"] as const,
  activity: ["activity"] as const,
  audit: ["audit"] as const,
  config: ["config"] as const,
}

export const meQuery = queryOptions({ queryKey: qk.me, queryFn: api.whoami, staleTime: 60_000, retry: false })

export const consumersQuery = queryOptions({ queryKey: qk.consumers, queryFn: api.listConsumers })

export const consumerQuery = (id: string) =>
  queryOptions({ queryKey: qk.consumer(id), queryFn: () => api.getConsumer(id), retry: false })

export const jobsQuery = (params: api.ListJobsParams) =>
  queryOptions({
    queryKey: [...qk.jobs, "list", params] as const,
    queryFn: () => api.listJobs(params),
    placeholderData: keepPreviousData,
  })

export const jobQuery = (id: string) =>
  queryOptions({ queryKey: qk.job(id), queryFn: () => api.getJob(id), retry: false })

/** Le total seul, pour le menu et la vue d'ensemble. */
export const dlqCountQuery = queryOptions({
  queryKey: [...qk.dlq, "count"] as const,
  queryFn: () => api.listDLQ({ count: 1 }),
  refetchInterval: 10_000,
})

/** Messages chargés au plus ; le total réel accompagne la réponse. */
export const DLQ_FETCH_COUNT = 1000
export const dlqQuery = queryOptions({
  queryKey: qk.dlq,
  queryFn: () => api.listDLQ({ count: DLQ_FETCH_COUNT }),
  refetchInterval: 10_000,
})

export const statsQuery = queryOptions({ queryKey: qk.stats, queryFn: api.getStats, refetchInterval: 15_000 })

export const adminsQuery = queryOptions({ queryKey: qk.admins, queryFn: api.listAdminUsers, retry: false })

export const healthQuery = queryOptions({ queryKey: qk.health, queryFn: api.getHealth, refetchInterval: 30_000 })

export const activityQuery = (params: { days: number; consumer_id?: string }) =>
  queryOptions({ queryKey: [...qk.activity, params] as const, queryFn: () => api.getActivity(params) })

export const auditQuery = (params: { consumer_id: string; limit: number; offset: number }) =>
  queryOptions({
    queryKey: [...qk.audit, params] as const,
    queryFn: () => api.listAuditLogs(params),
    placeholderData: keepPreviousData,
  })

export const configQuery = queryOptions({ queryKey: qk.config, queryFn: api.getConfig, staleTime: Infinity })
