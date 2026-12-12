import { handleLocalApi } from './localBackend.ts';

export function setMemoryToken(_token: string | null): void {
  // Frontend-only mode persists broker session in localStorage via localBackend.
}

export class ApiError extends Error {
  status: number;
  data?: Record<string, unknown>;

  constructor(message: string, status: number, data?: Record<string, unknown>) {
    super(message);
    this.status = status;
    this.data = data;
  }
}

export async function apiRequest<T>(url: string, options: RequestInit = {}): Promise<T> {
  try {
    const result = await handleLocalApi(url, options);
    return result as T;
  } catch (err) {
    const status =
      typeof (err as { status?: unknown })?.status === 'number'
        ? (err as { status: number }).status
        : 500;
    const message =
      err instanceof Error && err.message ? err.message : 'Request failed. Please try again.';
    throw new ApiError(message, status);
  }
}
