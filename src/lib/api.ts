const PASSCODE_KEY = 'minutes-field.passcode'

export class ApiError extends Error {
  constructor(
    message: string,
    /** 0 means the request never reached the server. */
    readonly status: number,
  ) {
    super(message)
  }
}

export const storage = {
  get(key: string) {
    try {
      return localStorage.getItem(key)
    } catch {
      return null
    }
  },
  set(key: string, value: string) {
    try {
      localStorage.setItem(key, value)
    } catch {
      /* private browsing: the setting just isn't remembered */
    }
  },
}

export const hasPasscode = () => Boolean(storage.get(PASSCODE_KEY))
export const setPasscode = (value: string) => storage.set(PASSCODE_KEY, value)

export async function api<T>(method: string, url: string, body?: unknown): Promise<T> {
  let response: Response
  try {
    response = await fetch(`/api${url}`, {
      method,
      headers: {
        'content-type': 'application/json',
        'x-passcode': storage.get(PASSCODE_KEY) ?? '',
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(15000),
    })
  } catch {
    throw new ApiError('No connection to the server.', 0)
  }
  const data = await response.json().catch(() => null)
  if (!response.ok) {
    throw new ApiError(data?.error ?? 'The server is not responding.', response.status)
  }
  return data as T
}
