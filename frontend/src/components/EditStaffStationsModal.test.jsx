import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import toast from "react-hot-toast";
import EditStaffStationsModal from "./EditStaffStationsModal";
import { updateStaffStations } from "../api/staff";

vi.mock("../api/staff", () => ({
  updateStaffStations: vi.fn(),
}));

vi.mock("react-hot-toast", () => ({
  default: { success: vi.fn(), error: vi.fn() },
}));

const STATIONS = [
  { station_id: 1, station_name: "โรงแรม 1", status: 1 },
  { station_id: 2, station_name: "โรงแรม 2", status: 1 },
  { station_id: 3, station_name: "โรงแรม 3", status: 0 },
  { station_id: 4, station_name: "โรงแรม 4", status: null },
];

const STAFF = {
  user_id: 21,
  username: "wichai",
  fullname: "วิชัย ขยัน",
  station_ids: [1, 3],
};

function renderModal(props = {}) {
  const onClose = vi.fn();
  const onSaved = vi.fn();
  render(
    <EditStaffStationsModal
      staff={STAFF}
      stations={STATIONS}
      onClose={onClose}
      onSaved={onSaved}
      {...props}
    />
  );
  return { onClose, onSaved };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("EditStaffStationsModal", () => {
  it("ติ๊กสาขาไว้ตาม station_ids ของพนักงาน", () => {
    renderModal();
    expect(screen.getByRole("checkbox", { name: /โรงแรม 1/ })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: /โรงแรม 2/ })).not.toBeChecked();
  });

  it("สาขาที่ปิดแสดงป้ายปิดให้บริการและเลือกไม่ได้ ถ้าอยู่ในชุดเดิมติ๊กแบบล็อก", () => {
    renderModal();
    const closedInSet = screen.getByRole("checkbox", { name: /โรงแรม 3/ });
    const closedOutside = screen.getByRole("checkbox", { name: /โรงแรม 4/ });
    expect(closedInSet).toBeChecked();
    expect(closedInSet).toBeDisabled();
    expect(closedOutside).not.toBeChecked();
    expect(closedOutside).toBeDisabled();
    expect(screen.getAllByText("ปิดให้บริการ")).toHaveLength(2);
  });

  it("เหลือแต่สาขาที่ปิด ปุ่มบันทึกกดไม่ได้และบอกเหตุผล", async () => {
    const user = userEvent.setup();
    renderModal();
    expect(screen.queryByText("เลือกสาขาที่เปิดอยู่อย่างน้อย 1 สาขา")).not.toBeInTheDocument();

    await user.click(screen.getByRole("checkbox", { name: /โรงแรม 1/ }));

    expect(screen.getByRole("button", { name: "บันทึกสาขาที่ดูแล" })).toBeDisabled();
    expect(screen.getByText("เลือกสาขาที่เปิดอยู่อย่างน้อย 1 สาขา")).toBeInTheDocument();
  });

  it("บันทึกส่งชุดสาขาที่เลือก แล้วแจ้ง onSaved ด้วยชุดใหม่", async () => {
    const user = userEvent.setup();
    updateStaffStations.mockResolvedValue({ status: "success" });
    const { onSaved } = renderModal();

    await user.click(screen.getByRole("checkbox", { name: /โรงแรม 2/ }));
    await user.click(screen.getByRole("button", { name: "บันทึกสาขาที่ดูแล" }));

    await waitFor(() => expect(updateStaffStations).toHaveBeenCalledWith(21, [1, 2, 3]));
    await waitFor(() => expect(onSaved).toHaveBeenCalledWith([1, 2, 3]));
    expect(toast.success).toHaveBeenCalled();
  });

  it("กดบันทึกซ้ำระหว่างรอ ยิง API ครั้งเดียว", async () => {
    const user = userEvent.setup();
    let resolve;
    updateStaffStations.mockReturnValue(new Promise((r) => (resolve = r)));
    renderModal();

    const save = screen.getByRole("button", { name: "บันทึกสาขาที่ดูแล" });
    await user.click(save);
    expect(save).toBeDisabled();
    await user.click(save);
    expect(updateStaffStations).toHaveBeenCalledTimes(1);
    resolve({ status: "success" });
  });

  it("API ตอบ error แสดงข้อความ detail ใน toast และ modal ไม่ปิด", async () => {
    const user = userEvent.setup();
    updateStaffStations.mockRejectedValue(new Error("ต้องเลือกสาขาที่เปิดอยู่อย่างน้อย 1 สาขา"));
    const { onClose, onSaved } = renderModal();

    await user.click(screen.getByRole("button", { name: "บันทึกสาขาที่ดูแล" }));

    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith("ต้องเลือกสาขาที่เปิดอยู่อย่างน้อย 1 สาขา")
    );
    expect(onClose).not.toHaveBeenCalled();
    expect(onSaved).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog", { name: "แก้ไขสาขาที่ดูแล" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "บันทึกสาขาที่ดูแล" })).toBeEnabled();
  });
});
