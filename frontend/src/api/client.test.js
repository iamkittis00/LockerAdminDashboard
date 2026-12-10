import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { extractErrorMessage } from "./client";

describe("extractErrorMessage", () => {
  it("returns a string detail as-is", () => {
    expect(extractErrorMessage({ detail: "รหัสผ่านไม่ถูกต้อง" })).toBe("รหัสผ่านไม่ถูกต้อง");
  });

  it("joins FastAPI validation-error arrays into one message", () => {
    const detail = [{ msg: "field required" }, { msg: "too short" }];
    expect(extractErrorMessage({ detail })).toBe("field required, too short");
  });

  it("stringifies an object detail", () => {
    expect(extractErrorMessage({ detail: { code: 1 } })).toBe('{"code":1}');
  });

  it("falls back to message, then the given fallback", () => {
    expect(extractErrorMessage({ message: "boom" })).toBe("boom");
    expect(extractErrorMessage({})).toBe("เกิดข้อผิดพลาด");
    expect(extractErrorMessage(null)).toBe("เกิดข้อผิดพลาด");
    expect(extractErrorMessage(null, "custom fallback")).toBe("custom fallback");
  });
});

// session ที่ใช้ได้จริงต้องมีวันหมดอายุด้วย ไม่งั้นถือว่าหมดอายุ (fail closed)
function setSession(token, msFromNow = 60 * 60 * 1000) {
  sessionStorage.setItem("token", token);
  sessionStorage.setItem("expiresAt", String(Date.now() + msFromNow));
}

describe("api client requests", () => {
  const ORIGINAL_LOCATION = window.location;

  beforeEach(() => {
    vi.resetModules();
    sessionStorage.clear();
    delete window.location;
    window.location = { ...ORIGINAL_LOCATION, href: "" };
  });

  afterEach(() => {
    window.location = ORIGINAL_LOCATION;
    vi.unstubAllGlobals();
  });

  it("attaches the Authorization header from sessionStorage", async () => {
    setSession("abc123");
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ status: "success" }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const { apiGet } = await import("./client");
    await apiGet("/lockers");

    const [, options] = fetchMock.mock.calls[0];
    expect(options.headers.Authorization).toBe("Bearer abc123");
  });

  it("clears the session and redirects to / on 401", async () => {
    setSession("expired-token");
    sessionStorage.setItem("username", "admin");
    const fetchMock = vi.fn().mockResolvedValue({ ok: false, status: 401, json: async () => ({}) });
    vi.stubGlobal("fetch", fetchMock);

    const { apiGet, ApiError } = await import("./client");
    await expect(apiGet("/users")).rejects.toBeInstanceOf(ApiError);

    expect(sessionStorage.getItem("token")).toBeNull();
    expect(sessionStorage.getItem("username")).toBeNull();
    expect(window.location.href).toBe("/");
  });

  it("does not redirect on 401 for unauthenticated requests (e.g. login)", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      status: 401,
      json: async () => ({ detail: "wrong password" }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const { apiPost } = await import("./client");
    await expect(apiPost("/login", { username: "a", password: "b" }, { auth: false }))
      .rejects.toThrow("wrong password");

    // ต้องไม่ redirect เพราะ 401 ตรงนี้คือ "รหัสผ่านผิด" ไม่ใช่ session หมดอายุ
    expect(window.location.href).toBe("");
  });

  it("does NOT clear the session on a 400 from an authenticated request (regression: wrong current password used to force-logout)", async () => {
    // สถานการณ์จริงที่เคยพัง: PUT /api/admin/password คืน 400 เมื่อพิมพ์รหัสผ่านปัจจุบันผิด
    // แต่ backend เคยตอบ 401 ทำให้โดน handleUnauthorized() เตะออกจากระบบทันที
    // ทั้งที่ token ยังใช้ได้อยู่ดี — ตอนนี้ backend ตอบ 400 แล้ว ต้องไม่โดนเตะออก
    setSession("still-valid-token");
    sessionStorage.setItem("username", "admin");
    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      status: 400,
      json: async () => ({ detail: "รหัสผ่านปัจจุบันไม่ถูกต้อง" }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const { apiPut } = await import("./client");
    await expect(apiPut("/admin/password", { current_password: "wrong", new_password: "newpass123" }))
      .rejects.toThrow("รหัสผ่านปัจจุบันไม่ถูกต้อง");

    expect(sessionStorage.getItem("token")).toBe("still-valid-token");
    expect(sessionStorage.getItem("username")).toBe("admin");
    expect(window.location.href).toBe("");
  });

  it("throws ApiError with the parsed message on non-2xx", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      status: 400,
      json: async () => ({ detail: "ข้อมูลไม่ถูกต้อง" }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const { apiPost, ApiError } = await import("./client");
    try {
      await apiPost("/lockers/1/unlock");
      expect.unreachable("should have thrown");
    } catch (err) {
      expect(err).toBeInstanceOf(ApiError);
      expect(err.status).toBe(400);
      expect(err.message).toBe("ข้อมูลไม่ถูกต้อง");
    }
  });

  it("announces a 403 from an authenticated request, keeps the session, and still throws ApiError", async () => {
    setSession("still-valid-token");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({
      ok: false,
      status: 403,
      json: async () => ({ detail: "ไม่มีสิทธิ์เข้าถึงข้อมูลของสาขาอื่น" }),
    }));

    const { apiGet, ApiError, STATION_FORBIDDEN_EVENT } = await import("./client");
    const listener = vi.fn();
    window.addEventListener(STATION_FORBIDDEN_EVENT, listener);
    try {
      await expect(apiGet("/lockers?station_id=9")).rejects.toBeInstanceOf(ApiError);
    } finally {
      window.removeEventListener(STATION_FORBIDDEN_EVENT, listener);
    }

    expect(listener).toHaveBeenCalledTimes(1);
    expect(sessionStorage.getItem("token")).toBe("still-valid-token");
    expect(window.location.href).toBe("");
  });

  it("does not announce 403 for a 400 or for an unauthenticated request", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce({ ok: false, status: 400, json: async () => ({ detail: "x" }) })
      .mockResolvedValueOnce({ ok: false, status: 403, json: async () => ({ detail: "y" }) });
    vi.stubGlobal("fetch", fetchMock);
    setSession("t");

    const { apiGet, apiPost, STATION_FORBIDDEN_EVENT } = await import("./client");
    const listener = vi.fn();
    window.addEventListener(STATION_FORBIDDEN_EVENT, listener);
    try {
      await expect(apiGet("/lockers")).rejects.toThrow("x");
      await expect(apiPost("/login", {}, { auth: false })).rejects.toThrow("y");
    } finally {
      window.removeEventListener(STATION_FORBIDDEN_EVENT, listener);
    }

    expect(listener).not.toHaveBeenCalled();
  });
});
