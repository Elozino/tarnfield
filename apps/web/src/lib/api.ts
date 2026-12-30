const UNREACHABLE = 'The server cannot be reached. Check your connection and try again.';
const UNKNOWN = 'Something went wrong. Try again.';

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
  /** The request itself was refused, so sending it again changes nothing. */
  get isRefusal() {
    return this.status >= 400 && this.status < 500;
  }
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const response = await fetch(`/api/${path}`, {
    method,
    ...(body !== undefined && {
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    }),
  }).catch(() => {
    throw new ApiError(UNREACHABLE, 0);
  });
  const isJson = response.headers.get('content-type')?.includes('json');
  const data = isJson ? await response.json() : null;
  if (!response.ok) throw new ApiError(data?.message ?? UNKNOWN, response.status);
  return data;
}

export const api = {
  get: <T>(path: string) => request<T>('GET', path),
  post: <T = void>(path: string, body?: unknown) => request<T>('POST', path, body),
  put: (path: string, body: unknown) => request<void>('PUT', path, body),
  delete: (path: string) => request<void>('DELETE', path),
};
