import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { createStaff } from "./staff";

const fetchMock = vi.fn();

function sentBody() {
  return JSON.parse(fetchMock.mock.calls[0][1].body);
}

beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockReset();
  fetchMock.mockResolvedValue({ ok: true, status: 200, json: async () => ({ data: {} }) });
  sessionStorage.clear();
  sessionStorage.setItem("token", "tok-1");
  sessionStorage.setItem("expiresAt", String(Date.now() + 3600_000));
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("createStaff", () => {
  it("ส่ง station_ids ครบ และส่ง station_id เดี่ยวเป็นสาขาเลขน้อยสุด ให้ API เก่าช่วง deploy ยังสร้างได้", async () => {
    await createStaff({ fullname: "ทดสอบ", phone: "0800000000", station_ids: [3, 1, 2] });
    expect(String(fetchMock.mock.calls[0][0])).toBe("/api/staff");
    expect(fetchMock.mock.calls[0][1].method).toBe("POST");
    expect(sentBody()).toEqual({
      fullname: "ทดสอบ",
      phone: "0800000000",
      station_ids: [3, 1, 2],
      station_id: 1,
    });
  });

  it("ไม่มี station_ids ก็ส่ง payload ตามเดิม ไม่เติม station_id", async () => {
    await createStaff({ fullname: "ทดสอบ", phone: "0800000000", station_ids: [] });
    expect(sentBody()).toEqual({ fullname: "ทดสอบ", phone: "0800000000", station_ids: [] });
  });
});
