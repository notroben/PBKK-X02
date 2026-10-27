/** Base URL of the backend API. The default matches `pnpm start:dev` in backend/. */
export const API_URL =
  import.meta.env.VITE_API_URL ?? 'http://localhost:3000/api/v1'

export interface HealthResponse {
  status: 'ok'
  database: 'up'
}

/** Asks the API whether it, and its database, are up. Rejects when it is not. */
export async function getHealth(signal?: AbortSignal): Promise<HealthResponse> {
  const response = await fetch(`${API_URL}/health`, { signal })
  if (!response.ok) {
    throw new Error(`Health check failed with HTTP ${response.status}`)
  }
  return (await response.json()) as HealthResponse
}
