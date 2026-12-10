import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import AdminHomePage from "./AdminHomePage";
import { fetchStations } from "../api/stations";

vi.mock("../api/stations", () => ({
  fetchStations: vi.fn(),
}));

vi.mock("react-hot-toast", () => ({
  default: { success: vi.fn(), error: vi.fn() },
  Toaster: () => null,
}));

const mockNavigate = vi.fn();
vi.mock("react-router-dom", async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, useNavigate: () => mockNavigate };
});

const ONE = {
  station_id: 1,
  station_name: "โรงแรม 1",
  location: "สุขุมวิท",
  status: 1,
  occupied_count: 8,
  overdue_count: 0,
  staff_count: 4,
};

const TWO = {
  station_id: 2,
  station_name: "โรงแรม 2",
  location: "สีลม",
  status: 1,
  occupied_count: 3,
  overdue_count: 1,
  staff_count: 2,
};

const CLOSED = {
  station_id: 4,
  station_name: "โรงแรม 4",
  location: "อโศก",
  status: 0,
  occupied_count: 0,
  overdue_count: 0,
  staff_count: 1,
};

function cardOf(name) {
  return screen.getByText(name).closest("button");
}

function renderHome() {
  return render(
    <MemoryRouter initialEntries={["/dashboard"]}>
      <AdminHomePage />
    </MemoryRouter>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  sessionStorage.clear();
});

describe("AdminHomePage", () => {
  it("มีสาขาเปิดสาขาเดียว พาเข้าหน้าสาขานั้นทันทีแบบ replace", async () => {
    fetchStations.mockResolvedValue({ data: [ONE] });
    renderHome();
    await waitFor(() =>
      expect(mockNavigate).toHaveBeenCalledWith("/dashboard/1", { replace: true }),
    );
    expect(screen.queryByText("เลือกสาขา")).not.toBeInTheDocument();
  });

  it("มีสาขาเปิดสาขาเดียวกับสาขาปิด ก็พาเข้าสาขาที่เปิดอยู่ทันที", async () => {
    fetchStations.mockResolvedValue({ data: [ONE, CLOSED] });
    renderHome();
    await waitFor(() =>
      expect(mockNavigate).toHaveBeenCalledWith("/dashboard/1", { replace: true }),
    );
  });

  it("มีหลายสาขาเปิด แสดงหน้าเลือกสาขาพร้อมการ์ดทุกสาขา", async () => {
    fetchStations.mockResolvedValue({ data: [ONE, TWO] });
    renderHome();
    expect(await screen.findByRole("heading", { name: "เลือกสาขา" })).toBeInTheDocument();
    expect(screen.getByText("เลือกสาขาที่ต้องการดูตู้ล็อกเกอร์")).toBeInTheDocument();
    expect(cardOf("โรงแรม 1")).toBeInTheDocument();
    expect(cardOf("โรงแรม 2")).toBeInTheDocument();
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it("การ์ดของพนักงานไม่แสดงจำนวนพนักงาน", async () => {
    fetchStations.mockResolvedValue({ data: [ONE, TWO] });
    renderHome();
    const card = await waitFor(() => cardOf("โรงแรม 1"));
    expect(within(card).getByText("มีของฝาก 8")).toBeInTheDocument();
    expect(within(card).queryByText(/พนักงาน/)).not.toBeInTheDocument();
  });

  it("คลิกการ์ดสาขา 2 แล้วเข้าหน้าสาขา 2", async () => {
    const user = userEvent.setup();
    fetchStations.mockResolvedValue({ data: [ONE, TWO] });
    renderHome();
    const card = await waitFor(() => cardOf("โรงแรม 2"));
    await user.click(card);
    expect(mockNavigate).toHaveBeenCalledWith("/dashboard/2");
  });

  it("สาขาที่ปิดให้บริการ ขึ้นป้ายและกดเข้าไม่ได้", async () => {
    const user = userEvent.setup();
    fetchStations.mockResolvedValue({ data: [ONE, TWO, CLOSED] });
    renderHome();
    const card = await waitFor(() => cardOf("โรงแรม 4"));
    expect(within(card).getByText("ปิดให้บริการ")).toBeInTheDocument();
    expect(card).toBeDisabled();
    await user.click(card);
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it("ไม่มีสาขาเปิดเลย บอกเหตุผลและมีปุ่มออกจากระบบ", async () => {
    const user = userEvent.setup();
    sessionStorage.setItem("token", "t");
    fetchStations.mockResolvedValue({ data: [CLOSED] });
    renderHome();
    expect(
      await screen.findByText("สาขาที่คุณดูแลปิดให้บริการทั้งหมด"),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "ออกจากระบบ" }));
    expect(sessionStorage.getItem("token")).toBeNull();
    expect(mockNavigate).toHaveBeenCalledWith("/");
  });

  it("โหลดรายชื่อสาขาไม่สำเร็จ แสดงข้อความภาษาไทยและลองใหม่ได้", async () => {
    const user = userEvent.setup();
    fetchStations.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    fetchStations.mockResolvedValueOnce({ data: [ONE, TWO] });
    renderHome();
    expect(await screen.findByText(/โหลดรายชื่อสาขาไม่สำเร็จ/)).toBeInTheDocument();
    expect(screen.queryByText("Failed to fetch")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "ลองอีกครั้ง" }));
    expect(await screen.findByText("โรงแรม 2")).toBeInTheDocument();
    expect(fetchStations).toHaveBeenCalledTimes(2);
  });

  it("ระหว่างโหลดแสดง skeleton แทนการ์ด", () => {
    fetchStations.mockReturnValue(new Promise(() => {}));
    renderHome();
    expect(screen.getByTestId("station-skeleton")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "เลือกสาขา" })).not.toBeInTheDocument();
  });
});
