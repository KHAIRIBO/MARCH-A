import { ApiError, createApi } from "./client";

function response(status: number, body: unknown) {
  return { ok: status >= 200 && status < 300, status, json: async () => body } as Response;
}

function setup(responses: Response[], refreshResult = true) {
  const calls: { url: string; init: RequestInit }[] = [];
  let access = "old-token";
  const refresh = jest.fn(async () => { access = "new-token"; return refreshResult; });
  const onLoggedOut = jest.fn();
  const api = createApi({
    baseUrl: "https://marcha.tn",
    getAccess: () => access,
    refresh,
    onLoggedOut,
    fetch: (async (url: string, init: RequestInit) => { calls.push({ url, init }); return responses.shift()!; }) as unknown as typeof fetch,
  });
  return { api, calls, refresh, onLoggedOut };
}

describe("createApi", () => {
  it("sends the bearer token and JSON body", async () => {
    const { api, calls } = setup([response(200, { ok: true })]);
    await api.post("/api/transfers", { a: 1 });
    expect(calls[0].url).toBe("https://marcha.tn/api/transfers");
    expect((calls[0].init.headers as Record<string, string>).Authorization).toBe("Bearer old-token");
    expect(calls[0].init.body).toBe(JSON.stringify({ a: 1 }));
  });

  it("refreshes once on 401 and replays the request with the new token", async () => {
    const { api, calls, refresh } = setup([response(401, { error: "INVALID_SESSION" }), response(200, { balanceTnd: 5 })]);
    await expect(api.get("/api/customer/wallet")).resolves.toEqual({ balanceTnd: 5 });
    expect(refresh).toHaveBeenCalledTimes(1);
    expect((calls[1].init.headers as Record<string, string>).Authorization).toBe("Bearer new-token");
  });

  it("keeps the session when the refresh cannot reach the server (network, 429, 5xx)", async () => {
    const { api, refresh, onLoggedOut } = setup([response(401, { error: "INVALID_SESSION" })]);
    refresh.mockImplementationOnce(async () => { throw new ApiError(503, "SESSION_REFRESH_UNAVAILABLE", "down"); });
    await expect(api.get("/api/customer/wallet")).rejects.toMatchObject({ code: "NETWORK" });
    expect(onLoggedOut).not.toHaveBeenCalled();
  });

  it("logs out when the refresh fails", async () => {
    const { api, onLoggedOut } = setup([response(401, { error: "INVALID_SESSION" })], false);
    await expect(api.get("/api/customer/wallet")).rejects.toMatchObject({ status: 401 });
    expect(onLoggedOut).toHaveBeenCalledTimes(1);
  });

  it("logs out when the replayed request is still 401", async () => {
    const { api, onLoggedOut, refresh } = setup([response(401, {}), response(401, {})]);
    await expect(api.get("/x")).rejects.toBeInstanceOf(ApiError);
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(onLoggedOut).toHaveBeenCalledTimes(1);
  });

  it("exposes the server error code", async () => {
    const { api } = setup([response(409, { error: "DAILY_LIMIT", message: "This send is above your daily limit." })]);
    await expect(api.post("/api/transfers", {})).rejects.toMatchObject({ code: "DAILY_LIMIT", status: 409 });
  });

  it("maps a network failure to NETWORK", async () => {
    const api = createApi({
      baseUrl: "https://marcha.tn", getAccess: () => null, refresh: async () => false, onLoggedOut: () => undefined,
      fetch: (async () => { throw new TypeError("Network request failed"); }) as unknown as typeof fetch,
    });
    await expect(api.get("/x")).rejects.toMatchObject({ code: "NETWORK", status: 0 });
  });

  it("maps 429 to RATE_LIMITED when the body has no code", async () => {
    const { api } = setup([response(429, {})]);
    await expect(api.get("/x")).rejects.toMatchObject({ code: "RATE_LIMITED" });
  });
});
