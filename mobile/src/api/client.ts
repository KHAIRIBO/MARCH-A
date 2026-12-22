// HTTP client for the MARCHA API. Sends the access token as a bearer token;
// on 401 it refreshes the session once and replays the request.

export class ApiError extends Error {
  constructor(public status: number, public code: string | undefined, message: string) {
    super(message);
    this.name = "ApiError";
  }
}

type Deps = {
  baseUrl: string;
  getAccess(): string | null;
  /** Gets new tokens; false when the session cannot be renewed. */
  refresh(): Promise<boolean>;
  onLoggedOut(): void;
  fetch?: typeof fetch;
};

export type Api = {
  get<T>(path: string): Promise<T>;
  post<T>(path: string, body?: unknown): Promise<T>;
};

export function createApi(deps: Deps): Api {
  const doFetch = deps.fetch ?? fetch;

  async function send(method: string, path: string, body: unknown): Promise<Response> {
    const headers: Record<string, string> = { Accept: "application/json" };
    const access = deps.getAccess();
    if (access) headers.Authorization = `Bearer ${access}`;
    if (body !== undefined) headers["Content-Type"] = "application/json";
    try {
      return await doFetch(`${deps.baseUrl}${path}`, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    } catch {
      throw new ApiError(0, "NETWORK", "Network request failed");
    }
  }

  async function parse<T>(response: Response): Promise<T> {
    const data = await response.json().catch(() => null) as { error?: string; message?: string } | null;
    if (response.ok) return data as T;
    const code = data?.error ?? (response.status === 429 ? "RATE_LIMITED" : undefined);
    throw new ApiError(response.status, code, data?.message ?? `HTTP ${response.status}`);
  }

  async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
    let response = await send(method, path, body);
    if (response.status === 401) {
      // refresh() resolves false when the session cannot be renewed (log out), and throws when the server
      // could not be reached (network, 429, 5xx): then the session is kept and the user can retry.
      let renewed: boolean;
      try {
        renewed = await deps.refresh();
      } catch {
        throw new ApiError(0, "NETWORK", "Could not renew the session");
      }
      if (!renewed) {
        deps.onLoggedOut();
        return parse<T>(response);
      }
      response = await send(method, path, body);
      if (response.status === 401) deps.onLoggedOut();
    }
    return parse<T>(response);
  }

  return {
    get: (path) => request("GET", path),
    post: (path, body) => request("POST", path, body ?? {}),
  };
}
