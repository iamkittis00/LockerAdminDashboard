import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import StationSwitcher from "./StationSwitcher";

const ONE = { station_id: 1, station_name: "โรงแรม 1", status: 1 };
const TWO = { station_id: 2, station_name: "โรงแรม 2", status: 1 };

describe("StationSwitcher", () => {
  it("มีสาขาเดียว ไม่แสดงตัวสลับ", () => {
    const { container } = render(
      <StationSwitcher stations={[ONE]} currentId="1" onSelect={vi.fn()} />,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it("ปุ่มแสดงชื่อสาขาปัจจุบัน และยังไม่เปิดรายการ", () => {
    render(<StationSwitcher stations={[ONE, TWO]} currentId="2" onSelect={vi.fn()} />);
    expect(screen.getByRole("button", { name: /โรงแรม 2/ })).toBeInTheDocument();
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
  });

  it("กดปุ่มแล้วเห็นรายการสาขา เลือกแล้วส่งเลขสาขากลับและปิดรายการ", async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn();
    render(<StationSwitcher stations={[ONE, TWO]} currentId="1" onSelect={onSelect} />);

    await user.click(screen.getByRole("button", { name: /โรงแรม 1/ }));
    expect(screen.getByRole("listbox")).toBeInTheDocument();
    expect(screen.getAllByRole("option")).toHaveLength(2);

    await user.click(screen.getByRole("option", { name: /โรงแรม 2/ }));
    expect(onSelect).toHaveBeenCalledWith(2);
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
  });

  it("เลือกสาขาเดิมซ้ำ ไม่เรียก onSelect", async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn();
    render(<StationSwitcher stations={[ONE, TWO]} currentId="1" onSelect={onSelect} />);

    await user.click(screen.getByRole("button", { name: /โรงแรม 1/ }));
    await user.click(screen.getByRole("option", { name: /โรงแรม 1/ }));
    expect(onSelect).not.toHaveBeenCalled();
  });

  it("กด Esc แล้วปิดรายการ", async () => {
    const user = userEvent.setup();
    render(<StationSwitcher stations={[ONE, TWO]} currentId="1" onSelect={vi.fn()} />);

    await user.click(screen.getByRole("button", { name: /โรงแรม 1/ }));
    expect(screen.getByRole("listbox")).toBeInTheDocument();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
  });

  it("คลิกนอกเมนูแล้วปิดรายการ", async () => {
    const user = userEvent.setup();
    render(
      <div>
        <p>ข้างนอก</p>
        <StationSwitcher stations={[ONE, TWO]} currentId="1" onSelect={vi.fn()} />
      </div>,
    );

    await user.click(screen.getByRole("button", { name: /โรงแรม 1/ }));
    await user.click(screen.getByText("ข้างนอก"));
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
  });
});
