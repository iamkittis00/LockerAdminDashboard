import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter, Routes, Route, useLocation } from "react-router-dom";
import LegacyLockerRedirect from "./LegacyLockerRedirect";
import { fetchStations } from "../api/stations";

vi.mock("../api/stations", () => ({
  fetchStations: vi.fn(),
}));

function Where() {
  const location = useLocation();
  return <p data-testid="where">{location.pathname}</p>;
}

function renderAt() {
  return render(
    <MemoryRouter initialEntries={["/locker"]}>
      <Routes>
        <Route path="/locker" element={<LegacyLockerRedirect />} />
        <Route path="*" element={<Where />} />
      </Routes>
    </MemoryRouter>,
  );
}

const station = (id, status = 1) => ({ station_id: id, station_name: `สาขา ${id}`, status });

beforeEach(() => {
  vi.clearAllMocks();
});

describe("LegacyLockerRedirect", () => {
  it("ระหว่างโหลดแสดง skeleton", () => {
    fetchStations.mockReturnValue(new Promise(() => {}));
    renderAt();
    expect(screen.getByTestId("station-skeleton")).toBeInTheDocument();
  });

  it("bookmark /locker เดิม มีสาขาเปิดสาขาเดียว เข้าหน้าตู้ของสาขานั้นเลยเหมือนเดิม", async () => {
    fetchStations.mockResolvedValue({ data: [station(3)] });
    renderAt();
    expect(await screen.findByTestId("where")).toHaveTextContent("/dashboard/3/locker");
  });

  it("สาขาเปิดสาขาเดียวกับสาขาปิด ก็เข้าหน้าตู้ของสาขาที่เปิด", async () => {
    fetchStations.mockResolvedValue({ data: [station(2, 0), station(5)] });
    renderAt();
    expect(await screen.findByTestId("where")).toHaveTextContent("/dashboard/5/locker");
  });

  it("มีสาขาเปิดหลายสาขา ไปหน้าเลือกสาขา", async () => {
    fetchStations.mockResolvedValue({ data: [station(1), station(2)] });
    renderAt();
    expect(await screen.findByTestId("where")).toHaveTextContent(/^\/dashboard$/);
  });

  it("โหลดสาขาไม่สำเร็จ ไปหน้าเลือกสาขาที่มีปุ่มลองอีกครั้ง", async () => {
    fetchStations.mockRejectedValue(new Error("network"));
    renderAt();
    expect(await screen.findByTestId("where")).toHaveTextContent(/^\/dashboard$/);
  });
});
