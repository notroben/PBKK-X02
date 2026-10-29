import { toQuery } from '../lib/query.ts'
import { request } from './http.ts'
import type { Paginated } from './types.ts'

/** The admin's side of the catalogue (TECHNICAL_DESIGN.md §7.2). The API refuses anyone who is not an admin. */

export interface AdminPackage {
  id: string
  serviceId: string
  code: string
  label: string
  durationHours: number
  price: number
  isTopTier: boolean
  isActive: boolean
  sortOrder: number
}

export interface AdminAddon {
  id: string
  code: string
  label: string
  price: number
  unit: string
  maxQty: number | null
  capByDuration: boolean
  isActive: boolean
}

export interface AdminServiceSummary {
  id: string
  slug: string
  name: string
  tagline: string
  sortOrder: number
  isActive: boolean
  packageCount: number
}

/** One add-on as one service treats it. Every add-on there is appears, offered or not. */
export interface AddonRule {
  addonId: string
  code: string
  label: string
  price: number
  unit: string
  /** Whether the add-on itself is switched on. */
  isActive: boolean
  /** Whether this service offers it. */
  isEnabled: boolean
  requiresTopTier: boolean
}

export interface AdminService {
  id: string
  slug: string
  name: string
  tagline: string
  description: string
  sortOrder: number
  isActive: boolean
  packages: AdminPackage[]
  addonRules: AddonRule[]
}

/** What the service form sends. */
export interface ServiceValues {
  slug: string
  name: string
  tagline: string
  description: string
  sortOrder: number
  isActive: boolean
}

export interface PackageValues {
  code: string
  label: string
  durationHours: number
  price: number
  isTopTier: boolean
  isActive: boolean
  sortOrder: number
}

export interface AddonValues {
  code: string
  label: string
  price: number
  unit: string
  /** null means no fixed cap. */
  maxQty: number | null
  capByDuration: boolean
  isActive: boolean
}

export interface RuleValues {
  addonId: string
  isEnabled: boolean
  requiresTopTier: boolean
}

export function adminListServices(page: number, signal?: AbortSignal): Promise<Paginated<AdminServiceSummary>> {
  return request(`/admin/services${toQuery({ page })}`, { signal })
}

export function adminGetService(id: string, signal?: AbortSignal): Promise<AdminService> {
  return request(`/admin/services/${id}`, { signal })
}

export function adminCreateService(values: ServiceValues): Promise<AdminService> {
  return request('/admin/services', { method: 'POST', body: values })
}

export function adminUpdateService(id: string, values: ServiceValues): Promise<AdminService> {
  return request(`/admin/services/${id}`, { method: 'PATCH', body: values })
}

export function adminDeleteService(id: string): Promise<void> {
  return request(`/admin/services/${id}`, { method: 'DELETE' })
}

export function adminReplaceAddonRules(id: string, rules: RuleValues[]): Promise<AdminService> {
  return request(`/admin/services/${id}/addons`, { method: 'PUT', body: { rules } })
}

export function adminCreatePackage(serviceId: string, values: PackageValues): Promise<AdminPackage> {
  return request('/admin/packages', { method: 'POST', body: { serviceId, ...values } })
}

export function adminUpdatePackage(id: string, values: PackageValues): Promise<AdminPackage> {
  return request(`/admin/packages/${id}`, { method: 'PATCH', body: values })
}

export function adminDeletePackage(id: string): Promise<void> {
  return request(`/admin/packages/${id}`, { method: 'DELETE' })
}

export function adminListAddons(page: number, signal?: AbortSignal): Promise<Paginated<AdminAddon>> {
  return request(`/admin/addons${toQuery({ page })}`, { signal })
}

export function adminCreateAddon(values: AddonValues): Promise<AdminAddon> {
  return request('/admin/addons', { method: 'POST', body: values })
}

export function adminUpdateAddon(id: string, values: AddonValues): Promise<AdminAddon> {
  return request(`/admin/addons/${id}`, { method: 'PATCH', body: values })
}

export function adminDeleteAddon(id: string): Promise<void> {
  return request(`/admin/addons/${id}`, { method: 'DELETE' })
}
