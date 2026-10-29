import { toQuery } from '../lib/query.ts'
import { request } from './http.ts'
import type { Paginated } from './types.ts'

/** What a visitor can browse (TECHNICAL_DESIGN.md §7.2). None of these calls needs an account. */

export interface ServiceSummary {
  id: string
  slug: string
  name: string
  tagline: string
  /** The cheapest package in rupiah, or null while the service has none. */
  startingPrice: number | null
  packageCount: number
}

export interface PackageInfo {
  id: string
  code: string
  label: string
  durationHours: number
  price: number
  isTopTier: boolean
}

export interface PackageResult extends PackageInfo {
  service: { slug: string; name: string }
}

export interface AddonOffer {
  code: string
  label: string
  /** For one unit. */
  price: number
  unit: string
  /** The most units one order may take; null means no fixed cap. */
  maxQty: number | null
  /** The units cannot exceed the package's hours. */
  capByDuration: boolean
  requiresTopTier: boolean
}

export interface ServiceDetail {
  id: string
  slug: string
  name: string
  tagline: string
  description: string
  packages: PackageInfo[]
  addons: AddonOffer[]
}

export type PackageSort = 'price' | '-price' | 'newest' | 'name'

export const PACKAGE_SORTS: readonly PackageSort[] = ['price', '-price', 'newest', 'name']

/** The filters of the catalogue page. A value left out is not filtered on. */
export interface PackageQuery {
  q?: string
  service?: string
  priceMin?: number
  priceMax?: number
  hours?: number
  sort?: PackageSort
  page?: number
}

export function listServices(limit: number, signal?: AbortSignal): Promise<Paginated<ServiceSummary>> {
  return request(`/services${toQuery({ limit })}`, { auth: false, signal })
}

export function getService(slug: string, signal?: AbortSignal): Promise<ServiceDetail> {
  return request(`/services/${encodeURIComponent(slug)}`, { auth: false, signal })
}

export function searchPackages(query: PackageQuery, signal?: AbortSignal): Promise<Paginated<PackageResult>> {
  return request(`/packages${toQuery({ ...query })}`, { auth: false, signal })
}
