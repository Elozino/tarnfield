/** How long to wait before giving up, so a weak connection never leaves someone waiting forever. */
const READ_TIMEOUT_MS = 15_000;
/** Longer, because an email can carry files. */
const WRITE_TIMEOUT_MS = 60_000;

export const FAILURE = {
  unreachable: 'The server cannot be reached. Check your connection and try again.',
  offline: 'You are offline, so nothing was sent. Try again when you are back online.',
  /** The answer was lost, which does not tell us whether the request was. */
  unconfirmed:
    'The connection dropped before the server answered, so this may or may not have been saved. Check this page before you try again.',
  unavailable: 'The server is starting or busy. Try again in a minute.',
  unknown: 'Something went wrong. Try again.',
} as const;

const Method = { get: 'GET', post: 'POST', put: 'PUT', delete: 'DELETE' } as const;
type Method = (typeof Method)[keyof typeof Method];

const UNAVAILABLE = [502, 503, 504];

export class ApiError extends Error {
  constructor(
    message: string,
    /** 0 when no answer arrived. */
    readonly status: number,
  ) {
    super(message);
  }
  /** The request itself was refused, so sending it again changes nothing. */
  get isRefusal() {
    return this.status >= 400 && this.status < 500;
  }
}

async function request<T>(method: Method, path: string, body?: unknown): Promise<T> {
  const isRead = method === Method.get;
  if (!isRead && !navigator.onLine) throw new ApiError(FAILURE.offline, 0);
  const lost = () => {
    throw new ApiError(isRead ? FAILURE.unreachable : FAILURE.unconfirmed, 0);
  };

  const response = await fetch(`/api/${path}`, {
    method,
    signal: AbortSignal.timeout(isRead ? READ_TIMEOUT_MS : WRITE_TIMEOUT_MS),
    ...(body !== undefined && {
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    }),
  }).catch(lost);
  const isJson = response.headers.get('content-type')?.includes('json');
  // The connection can also drop halfway through the answer.
  const data = isJson ? await response.json().catch(lost) : null;
  if (!response.ok) {
    const fallback = UNAVAILABLE.includes(response.status) ? FAILURE.unavailable : FAILURE.unknown;
    throw new ApiError(data?.message ?? fallback, response.status);
  }
  // A page where data should be: a Wi-Fi sign-in screen, for example.
  if (isRead && !isJson) lost();
  return data;
}

export const api = {
  get: <T>(path: string) => request<T>(Method.get, path),
  post: <T = void>(path: string, body?: unknown) => request<T>(Method.post, path, body),
  put: (path: string, body: unknown) => request<void>(Method.put, path, body),
  delete: (path: string) => request<void>(Method.delete, path),
};
