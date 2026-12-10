# พนักงานหลายสาขา: แผนลงมือทำ

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** ให้ superadmin กำหนดชุดสาขาให้พนักงาน (`admin`) ได้หลายสาขา และพนักงานใช้งานได้ครบทุกสาขาในชุด

**Architecture:** ตารางเชื่อม `user_stations` เป็นแหล่งความจริงของสิทธิ์สาขา backend เปลี่ยนด่านกลาง (`get_current_user`, `resolve_station_id`, `assert_can_access_station`) จาก "เท่ากับ" เป็น "อยู่ในชุด" `users.station_id` ยังเขียนเป็นสาขาหลักเพื่อ rollback หน้าพนักงานย้ายเลขสาขาเข้า URL (`/dashboard/:stationId`) แผงพนักงานในหน้าสาขาของ CEO แก้ชุดสาขาได้

**Tech Stack:** FastAPI + mysql-connector (autocommit=True), pytest + `backend/tests/fake_db.py`, React 19 + Vite + react-router + Tailwind, vitest + Testing Library

**Spec:** `docs/superpowers/specs/2026-12-10-admin-multi-station-design.md`

## Global Constraints

- ข้อมูลบน production ต้องถูก backup (`mysqldump`) และยืนยันไฟล์ไม่ว่าง ก่อนรัน SQL ใดๆ บน production (ผู้ใช้สั่ง 2026-12-10)
- ห้าม `git push` ระหว่างลงมือ: push ขึ้น `main` = deploy production ทันที push ทำใน Task 7 หลังผู้ใช้ยืนยันเท่านั้น
- สาขาเปิด = `stations.status = 1` เท่านั้น (NULL/ไม่พบ = ปิด) ตาม `station_is_open` เดิม
- business validation ในเส้นที่ล็อกอินแล้วใช้ `400` ห้าม `401` (401 = token ตาย หน้าเว็บจะเด้งออก)
- ทุก `get_db_connection()` มี `if not conn` guard และ `try/finally` ปิด cursor/connection
- งานเขียนหลายคำสั่งที่ต้องไม่ค้างครึ่งทางใช้ `conn.start_transaction()` ... `conn.commit()` / `conn.rollback()`
- ไม่มี comment ในโค้ดใหม่ เหตุผลไปไว้ `docs/CODE_NOTES.md` (gitignored)
- UI: โหลด skill `house-style` ก่อนเขียน UI, ไม่มี native `<select>`/`alert`/`confirm`, ไม่มีการ์ดซ้อนการ์ด, ไม่มี layout shift, ไม่มี "·", ฟอนต์/โทเคนสีตามที่โปรเจกต์ใช้อยู่ (`brand`, `brand-tint`, `brand-dark`)
- frontend ไฟล์ใหม่: 2-space, semicolon, double quotes, `export default function Name(...)` ไฟล์เดิมที่แตะ reformat ใน commit แยกก่อน (Task 4)
- commit message ภาษาไทยแบบ repo นี้ ("ส่วน: ผลที่ผู้ใช้เห็น") ห้ามมี `Co-Authored-By` หรือ attribution AI
- ข้อความ error ที่กำหนดในแผนนี้ใช้ตามตัวอักษร

## Review Focus

1. พนักงานแก้ `station_id` ใน URL/query เป็นสาขานอกชุด ต้องได้ 403 ทุก endpoint (ตู้, รายละเอียดตู้, สั่งเปิด, ประวัติ, พนักงาน) ทดสอบใน Task 2
2. CEO กดบันทึกชุดสาขาโดยไม่ส่งสาขาที่ปิดอยู่มา สิทธิ์สาขาที่ปิดต้องไม่หาย ทดสอบใน Task 3
3. พนักงานสาขาเดียวที่เปิด bundle เก่า/ใหม่ช่วง deploy (ไม่ส่ง `station_id`) ต้องใช้งานได้ ทดสอบใน Task 2
4. เพิ่มพนักงานแล้ว insert `user_stations` ล้ม ต้องไม่เหลือบัญชีที่ไม่มีสาขา (rollback) ทดสอบใน Task 3
5. พนักงานที่ถูกเอาออกจากสาขาที่กำลังเปิดดูอยู่ request ถัดไปต้องได้ 403 และหน้าเว็บพากลับหน้าเลือกสาขา ทดสอบใน Task 2 (backend) และ Task 5 (frontend)

---

### Task 1: SQL migration + DEPLOY.md

**Files:**
- Create: `backend/migrations/2026-12-10_user_stations.sql`
- Modify: `DEPLOY.md` (เพิ่มหัวข้อ "รอบ deploy พนักงานหลายสาขา (2026-12-10)")

**Interfaces:**
- Produces: ตาราง `user_stations(user_id, station_id, created_at)` PK `(user_id, station_id)`, index `idx_user_stations_station (station_id)`

- [ ] **Step 1: เขียนไฟล์ SQL**
  - หัวไฟล์เป็น SQL comment (อนุญาต เป็นไฟล์ migration ไม่ใช่ซอร์ส) บอกให้รันคำสั่งตรวจชนิดคอลัมน์ก่อน:
    `SHOW CREATE TABLE users; SHOW CREATE TABLE stations;`
  - `CREATE TABLE IF NOT EXISTS user_stations` ชนิด `user_id`/`station_id` ใส่ placeholder `<TYPE_FROM_SHOW_CREATE>` พร้อม comment ว่าต้องแทนด้วยชนิดจริง (เช่น `INT(11)` / `INT UNSIGNED`) ไม่ใส่ FK (ลบในโค้ดแทน: ไม่ต้องพึ่งว่า `users` เป็น InnoDB และชนิดตรงกันเป๊ะ)
  - `INSERT IGNORE INTO user_stations (user_id, station_id) SELECT user_id, station_id FROM users WHERE role = 'admin' AND station_id IS NOT NULL;`
  - คำสั่งตรวจผล: `SELECT u.username, us.station_id FROM users u LEFT JOIN user_stations us ON us.user_id = u.user_id WHERE u.role = 'admin';`

- [ ] **Step 2: เพิ่มหัวข้อใน DEPLOY.md** ลำดับตามนี้ คำสั่งเขียนให้วางใน Bitvise ได้ทันที (ใช้รูปแบบ `set -a && . ./.env && set +a && MYSQL_PWD=...` แบบที่ผู้ใช้ใช้อยู่)
  1. backup: `mysqldump --single-transaction --routines --triggers ... | gzip > ~/backups/locker-before-multistation-<เวลา>.sql.gz` แล้ว `ls -lh` ต้องไม่ใช่ 0 และดาวน์โหลดสำเนาผ่าน SFTP
  2. รัน `SHOW CREATE TABLE` แก้ชนิดใน SQL แล้วรันไฟล์ migration
  3. ตรวจผลด้วยคำสั่งตรวจ: admin ทุกคนที่มี `station_id` ต้องมีแถว (`noy` ที่ `station_id` เป็น NULL จะไม่มี เป็นเรื่องปกติ)
  4. push → pipeline
  5. ทดสอบหลัง deploy (บังคับ): บัญชีที่ดูแล 2 สาขาสั่งเปิดตู้ว่างในสาขาที่ไม่ใช่สาขาหลัก ตู้ต้องเปิดจริง ถ้าไม่เปิด แปลว่าโปรแกรมตู้เช็ค `users.station_id` เอง ต้องแก้ฝั่งตู้ (งานแยก)
  6. rollback: ก่อน `git revert` ให้รัน SQL คำนวณสาขาหลักใหม่ (เพราะสถานะสาขาเปลี่ยนนอกแอปได้):
     ```sql
     UPDATE users u SET station_id = COALESCE(
       (SELECT MIN(us.station_id) FROM user_stations us JOIN stations s ON s.station_id = us.station_id WHERE us.user_id = u.user_id AND s.status = 1),
       (SELECT MIN(us.station_id) FROM user_stations us WHERE us.user_id = u.user_id),
       u.station_id)
     WHERE u.role = 'admin';
     ```
     ตาราง `user_stations` ทิ้งไว้ได้ โค้ดเก่าไม่อ่าน

- [ ] **Step 3: Commit**
```bash
git add backend/migrations/2026-12-10_user_stations.sql DEPLOY.md
git commit -m "พนักงานหลายสาขา: SQL สร้างตาราง user_stations และขั้นตอน deploy/rollback"
```

---

### Task 2: Backend ด่านสิทธิ์สาขา

**Files:**
- Modify: `backend/main.py` (ROLES & STATION SCOPING บรรทัด ~133-232, `get_me` ~471, `get_stations` ~481-537, `login` ~643-675)
- Modify: `backend/tests/fake_db.py`, `backend/tests/conftest.py`
- Create: `backend/tests/test_multi_station.py`

**Interfaces:**
- Produces (ใน `main.py`):
  - `load_admin_stations(cursor, user_id: int) -> list[dict]` คืน `[{"station_id": int, "status": int|None}]` เรียงตาม `station_id` SQL: `SELECT us.station_id, s.status FROM user_stations us JOIN stations s ON s.station_id = us.station_id WHERE us.user_id=%s ORDER BY us.station_id ASC` (cursor แบบ dictionary)
  - `open_ids(stations: list[dict]) -> list[int]` สาขาที่ `status == 1`
  - `primary_station_id(stations: list[dict]) -> Optional[int]` เลขน้อยสุดที่เปิด ถ้าไม่มีใช้เลขน้อยสุด ถ้าว่างคืน `None`
  - `get_current_user` คืน dict เดิม + `"station_ids": list[int]` (เปิดเท่านั้น) + `"all_station_ids": list[int]` และ `"station_id"` = `primary_station_id(...)` สำหรับ admin ceo ได้ `[]` ทั้งคู่
  - `get_current_user` ใช้ connection เดียว (query user แล้ว `load_admin_stations` บน connection เดิม) และเลิกเรียก `station_is_open`
- Consumes: `fake_db.FakeDB.add_user(..., stations=[...])`, `FakeDB.user_stations: list[dict]`

- [ ] **Step 1: ขยาย FakeDB**
  - `self.user_stations = []`
  - `add_user`: ถ้า `role == "admin"` เพิ่มแถว membership ตาม kw `stations` (ถ้าไม่ส่งใช้ `[station_id]` เมื่อ `station_id` ไม่ใช่ None) เทสต์เดิมจึงไม่ต้องแก้ fixture
  - ตอบ query ใหม่ทุกตัวที่ Task 2-3 ใช้ (`FROM user_stations us JOIN stations s`, staff count แบบ JOIN, `INSERT IGNORE INTO user_stations`, `DELETE FROM user_stations WHERE user_id=%s AND station_id NOT IN`, `DELETE FROM user_stations WHERE user_id=%s AND station_id=%s`, `DELETE FROM user_stations WHERE user_id=%s`, staff list แบบ JOIN, `SELECT user_id, station_id FROM user_stations WHERE user_id IN`, `FROM stations WHERE station_id IN`) เขียนตาม SQL จริงที่ Task 2-3 เขียน ลบ branch ของ query เดิมที่ไม่มีใครใช้แล้ว
  - `FakeConnection.start_transaction()` เก็บ flag, `fail_next_insert_user_stations: bool` บน `FakeDB` ให้ raise เพื่อเทสต์ rollback (Task 3) rollback จริงใน fake: snapshot `users`/`user_stations` ตอน `start_transaction` แล้วคืนค่าตอน `rollback`

- [ ] **Step 2: เขียนเทสต์ที่ fail** ใน `backend/tests/test_multi_station.py` (fixture เพิ่ม: สาขา 3 เปิด, สาขา 4 ปิด; `multi` ดูแล `[1, 2]`; `partial` ดูแล `[2, 4]`; `allclosed` ดูแล `[4]`; `nostation` role admin `station_id=None` ไม่มี membership)
```python
def test_multi_admin_sees_each_station(client, db):
    h = auth(db, "multi")
    assert client.get("/api/lockers?station_id=1", headers=h).status_code == 200
    assert client.get("/api/lockers?station_id=2", headers=h).status_code == 200

def test_multi_admin_blocked_outside_set(client, db):
    h = auth(db, "multi")
    for path in ["/api/lockers?station_id=3", "/api/lockers/1?station_id=3",
                 "/api/transactions?station_id=3", "/api/staff?station_id=3"]:
        r = client.get(path, headers=h)
        assert r.status_code == 403
        assert r.json()["detail"] == "ไม่มีสิทธิ์เข้าถึงข้อมูลของสาขาอื่น"
    assert client.post("/api/lockers/2/unlock?station_id=3", headers=h).status_code == 403
    assert db.published == []

def test_multi_admin_must_choose_station(client, db):
    r = client.get("/api/lockers", headers=auth(db, "multi"))
    assert r.status_code == 400
    assert r.json()["detail"] == "กรุณาระบุสาขาที่ต้องการดู"

def test_single_admin_without_station_param_still_works(client, db):
    assert client.get("/api/lockers", headers=auth(db, "admin1")).status_code == 200

def test_partial_closed_admin_uses_open_station(client, db):
    h = auth(db, "partial")
    assert client.get("/api/lockers", headers=h).status_code == 200
    r = client.get("/api/lockers?station_id=4", headers=h)
    assert r.status_code == 403 and r.json()["detail"] == "สาขานี้ปิดให้บริการ"

def test_all_closed_admin_cannot_login_or_use_token(client, db):
    assert client.post("/api/login", json={"username": "allclosed", "password": ADMIN_PASSWORD}).status_code == 401
    assert client.get("/api/me", headers=auth(db, "allclosed")).status_code == 401

def test_admin_without_any_station_gets_403(client, db):
    r = client.get("/api/me", headers=auth(db, "nostation"))
    assert r.status_code == 403
    assert r.json()["detail"] == "บัญชีนี้ยังไม่ได้ผูกกับสาขา กรุณาติดต่อผู้ดูแลระบบ"

def test_me_lists_open_stations(client, db):
    body = client.get("/api/me", headers=auth(db, "partial")).json()
    assert body["station_ids"] == [2] and body["station_id"] == 2

def test_stations_list_for_admin_includes_closed_in_set(client, db):
    ids = [s["station_id"] for s in client.get("/api/stations", headers=auth(db, "partial")).json()["data"]]
    assert ids == [2, 4]

def test_removed_membership_takes_effect_next_request(client, db):
    h = auth(db, "multi")
    db.user_stations = [m for m in db.user_stations if not (m["user_id"] == db.find_user(username="multi")["user_id"] and m["station_id"] == 2)]
    assert client.get("/api/lockers?station_id=2", headers=h).status_code == 403

def test_staff_count_counts_multi_station_staff_in_each(client, db):
    data = {s["station_id"]: s for s in client.get("/api/stations", headers=auth(db, "superadmin")).json()["data"]}
    assert data[1]["staff_count"] == 2 and data[2]["staff_count"] == 3
```
(ค่า `staff_count` คำนวณจาก fixture: สาขา 1 = admin1, multi; สาขา 2 = admin2, multi, partial ปรับตาม fixture ที่เขียนจริงให้ตรง)

- [ ] **Step 3: รันให้ fail**
Run: `cd backend && python -m pytest tests/test_multi_station.py -q`
Expected: FAIL (ไม่มี `station_ids`, ยังเช็คแบบเท่ากับ)

- [ ] **Step 4: Implement**
  - helper 3 ตัวตาม Interfaces
  - `get_current_user`: admin ไม่มีแถวเลย → 403 ข้อความเดิม "บัญชีนี้ยังไม่ได้ผูกกับสาขา กรุณาติดต่อผู้ดูแลระบบ"; มีแถวแต่ไม่มีสาขาเปิด → 401 `STATION_CLOSED_DETAIL`
  - `login`: กติกาเดียวกัน (ใช้ cursor เดิมของ login เรียก `load_admin_stations`)
  - `resolve_station_id(user, requested) -> int`: ceo เหมือนเดิม; admin: `requested is None` → สาขาเปิดเดียวคืนตัวนั้น หลายสาขา → 400 "กรุณาระบุสาขาที่ต้องการดู"; `requested` อยู่ใน `all_station_ids` แต่ไม่อยู่ใน `station_ids` → 403 `STATION_CLOSED_DETAIL`; ไม่อยู่ใน `all_station_ids` → 403 "ไม่มีสิทธิ์เข้าถึงข้อมูลของสาขาอื่น"
  - `assert_can_access_station(user, station_id)`: ceo ผ่าน; admin ผ่านเมื่ออยู่ใน `station_ids`
  - `get_me`: เพิ่ม `"station_ids": user["station_ids"]`
  - `get_stations`: admin → `WHERE station_id IN (...)` ด้วย `all_station_ids`; staff count → `SELECT us.station_id, COUNT(*) AS staff_count FROM user_stations us JOIN users u ON u.user_id = us.user_id WHERE us.station_id IN (...) AND u.role = %s AND u.is_active = 1 GROUP BY us.station_id`
  - อัปเดต comment หัว section ROLES ให้ตรงความจริงใหม่ (comment เดิมแก้ได้ แต่ไม่เพิ่มใหม่)

- [ ] **Step 5: รันเทสต์ทั้งชุด**
Run: `cd backend && python -m pytest -q`
Expected: PASS ทั้งหมด (เทสต์เดิมต้องผ่านโดยไม่แก้ ยกเว้นที่ assert ข้อความ/รูปแบบที่ spec เปลี่ยน ให้แก้พร้อมเหตุผลใน commit)

- [ ] **Step 6: Commit**
```bash
git add backend/main.py backend/tests/
git commit -m "พนักงานหลายสาขา: backend ให้พนักงานเข้าถึงได้ทุกสาขาในชุดของตัวเอง"
```

---

### Task 3: Backend จัดการชุดสาขาของพนักงาน

**Files:**
- Modify: `backend/main.py` (`StaffCreate`/`StaffUpdate` ~447-462, `_fetch_staff_row` ~895, `list_staff`, `create_staff`, `update_staff`, `reset_staff_password`, `delete_staff`)
- Modify: `backend/tests/fake_db.py`, `backend/tests/test_closed_station.py` (บรรทัด 66 ส่ง `station_ids`)
- Test: `backend/tests/test_multi_station.py`

**Interfaces:**
- Consumes: `load_admin_stations`, `open_ids`, `primary_station_id` (Task 2)
- Produces:
  - `StaffCreate.station_ids: list[int] = Field(min_length=1)` (ลบ `station_id`)
  - `StaffUpdate.station_ids: Optional[list[int]] = None` (ลบ `station_id`)
  - `GET /api/staff?station_id=X` แต่ละแถวมี `station_ids: list[int]` (ทั้งชุด รวมสาขาปิด) ไม่มี `station_id`
  - `PUT /api/staff/{id}` body `{"station_ids": [...]}`
  - `DELETE /api/staff/{user_id}/stations/{station_id}` → `{"status": "success", "message": "เอาพนักงานออกจากสาขานี้แล้ว"}`
  - `set_user_stations(cursor, user_id: int, station_ids: list[int]) -> None` INSERT IGNORE ที่ขาด, DELETE ที่หลุดชุด, UPDATE `users.station_id` = สาขาหลัก (เรียกภายใน transaction ของผู้เรียก)
  - `require_staff_manageable(cursor, user_id) -> list[dict]` คืน stations ของเป้าหมาย; ถ้ามีแถวและไม่มีสาขาเปิดเลย → 403 `STATION_CLOSED_DETAIL`

- [ ] **Step 1: เขียนเทสต์ที่ fail** (ต่อท้าย `test_multi_station.py`)
```python
def test_create_staff_with_two_stations(client, db):
    r = client.post("/api/staff", headers=auth(db, "superadmin"), json={
        "username": "newbie", "fullname": "ใหม่", "phone": "0800000001", "station_ids": [1, 3]})
    assert r.status_code == 200
    uid = r.json()["data"]["user_id"]
    assert sorted(m["station_id"] for m in db.user_stations if m["user_id"] == uid) == [1, 3]
    assert db.find_user(user_id=uid)["station_id"] == 1

def test_create_staff_rejects_closed_or_missing_station(client, db):
    h = auth(db, "superadmin")
    base = {"username": "x1", "fullname": "x", "phone": "0800000001"}
    assert client.post("/api/staff", headers=h, json={**base, "station_ids": [4]}).status_code == 403
    assert client.post("/api/staff", headers=h, json={**base, "station_ids": [99]}).status_code == 400
    assert client.post("/api/staff", headers=h, json={**base, "station_ids": []}).status_code == 422

def test_create_staff_rolls_back_when_membership_insert_fails(client, db):
    db.fail_next_insert_user_stations = True
    r = client.post("/api/staff", headers=auth(db, "superadmin"), json={
        "username": "ghost", "fullname": "g", "phone": "0800000001", "station_ids": [1]})
    assert r.status_code == 400
    assert db.find_user(username="ghost") is None

def test_list_staff_returns_station_sets_without_duplicates(client, db):
    rows = client.get("/api/staff?station_id=2", headers=auth(db, "superadmin")).json()["data"]
    names = [r["username"] for r in rows]
    assert len(names) == len(set(names))
    multi = next(r for r in rows if r["username"] == "multi")
    assert multi["station_ids"] == [1, 2]

def test_update_keeps_closed_memberships(client, db):
    uid = db.find_user(username="partial")["user_id"]
    r = client.put(f"/api/staff/{uid}", headers=auth(db, "superadmin"), json={"station_ids": [3]})
    assert r.status_code == 200
    assert sorted(m["station_id"] for m in db.user_stations if m["user_id"] == uid) == [3, 4]
    assert db.find_user(user_id=uid)["station_id"] == 3

def test_update_requires_one_open_station(client, db):
    uid = db.find_user(username="partial")["user_id"]
    r = client.put(f"/api/staff/{uid}", headers=auth(db, "superadmin"), json={"station_ids": []})
    assert r.status_code == 400
    assert r.json()["detail"] == "ต้องเลือกสาขาที่เปิดอยู่อย่างน้อย 1 สาขา"

def test_remove_from_one_station(client, db):
    uid = db.find_user(username="multi")["user_id"]
    r = client.delete(f"/api/staff/{uid}/stations/2", headers=auth(db, "superadmin"))
    assert r.status_code == 200
    assert [m["station_id"] for m in db.user_stations if m["user_id"] == uid] == [1]

def test_remove_last_open_station_is_refused(client, db):
    uid = db.find_user(username="partial")["user_id"]
    r = client.delete(f"/api/staff/{uid}/stations/2", headers=auth(db, "superadmin"))
    assert r.status_code == 400
    assert r.json()["detail"] == "พนักงานเหลือสาขาเดียว ให้ลบบัญชีแทน"

def test_remove_station_not_in_set_is_404(client, db):
    uid = db.find_user(username="admin1")["user_id"]
    assert client.delete(f"/api/staff/{uid}/stations/2", headers=auth(db, "superadmin")).status_code == 404

def test_admin_cannot_change_stations(client, db):
    uid = db.find_user(username="multi")["user_id"]
    assert client.delete(f"/api/staff/{uid}/stations/2", headers=auth(db, "multi")).status_code == 403

def test_delete_account_removes_memberships(client, db):
    uid = db.find_user(username="multi")["user_id"]
    assert client.delete(f"/api/staff/{uid}", headers=auth(db, "superadmin")).status_code == 200
    assert not any(m["user_id"] == uid for m in db.user_stations)

def test_staff_with_all_stations_closed_is_not_manageable(client, db):
    uid = db.find_user(username="allclosed")["user_id"]
    r = client.post(f"/api/staff/{uid}/reset-password", headers=auth(db, "superadmin"))
    assert r.status_code == 403 and r.json()["detail"] == "สาขานี้ปิดให้บริการ"
```

- [ ] **Step 2: รันให้ fail**
Run: `cd backend && python -m pytest tests/test_multi_station.py -q`
Expected: FAIL

- [ ] **Step 3: Implement**
  - ตรวจ `station_ids` ของ create/update: dedupe; สาขาที่ไม่มีอยู่ → 400 "ไม่พบสาขาที่ระบุ"; สาขาที่ปิด (ที่ไม่ได้อยู่ในชุดเดิม) → 403 `STATION_CLOSED_DETAIL` ดึงสถานะทุกสาขาใน query เดียว `SELECT station_id, status FROM stations WHERE station_id IN (...)`
  - update: ชุดใหม่ = สาขาเปิดที่ส่งมา ∪ สาขาปิดในชุดเดิม; ถ้าสาขาเปิดในชุดใหม่ว่าง → 400 "ต้องเลือกสาขาที่เปิดอยู่อย่างน้อย 1 สาขา"
  - `list_staff`: `SELECT u.user_id, u.username, u.fullname, u.phone, u.role, u.is_active, u.last_login, u.created_at FROM users u JOIN user_stations us ON us.user_id = u.user_id WHERE us.station_id=%s AND u.role=%s ORDER BY u.created_at DESC` แล้ว query เดียว `SELECT user_id, station_id FROM user_stations WHERE user_id IN (...) ORDER BY station_id ASC` มาแนบ
  - create/update/remove/delete: `conn.start_transaction()` ครอบคำสั่งเขียนทั้งหมด, `rollback()` ใน except
  - remove: เป้าหมายต้องเป็น admin (403 เดิม); สาขาไม่อยู่ในชุด → 404 "พนักงานคนนี้ไม่ได้อยู่ในสาขานี้"; หลังเอาออกไม่เหลือสาขาเปิด → 400 "พนักงานเหลือสาขาเดียว ให้ลบบัญชีแทน"
  - delete: ลบ `users` แล้วลบ `user_stations WHERE user_id=%s` ใน transaction เดียว
  - reset-password/update/delete/remove ใช้ `require_staff_manageable` แทน `require_open_station(target["station_id"])`
  - `scripts/create_admin.py`: เพิ่ม INSERT `user_stations` เมื่อมี `--station-id` (กันเคสแบบ `noy` ในอนาคต)

- [ ] **Step 4: รันเทสต์ทั้งชุด**
Run: `cd backend && python -m pytest -q`
Expected: PASS ทั้งหมด

- [ ] **Step 5: Commit**
```bash
git add backend/
git commit -m "พนักงานหลายสาขา: superadmin กำหนด/เอาออกสาขาของพนักงานได้"
```

---

### Task 4: Reformat ไฟล์ frontend เดิมที่จะแตะ (commit แยก ไม่มีการเปลี่ยนพฤติกรรม)

**Files:** `frontend/src/App.jsx`, `pages/DashboardPage.jsx`, `pages/LockerPage.jsx`, `pages/CeoStationPickerPage.jsx`, `pages/CeoStationPage.jsx`, `components/StaffManagementPanel.jsx`, `api/staff.js`

- [ ] **Step 1:** `cd frontend && npx --yes prettier@3.3.3 --no-config --tab-width 2 --print-width 100 --write <ไฟล์ข้างบน>` (prettier default = double quotes + semicolons)
- [ ] **Step 2:** `npm test` Expected: PASS จำนวนเทสต์เท่าเดิม
- [ ] **Step 3:** `git diff --stat` ต้องมีแค่ 7 ไฟล์ข้างบน แล้ว commit `"frontend: จัดรูปแบบไฟล์ที่จะแก้ในงานพนักงานหลายสาขา (ไม่เปลี่ยนพฤติกรรม)"`

---

### Task 5: Frontend หน้าพนักงานแบบมีสาขาใน URL

**Files:**
- Create: `frontend/src/hooks/useMyStations.js`, `frontend/src/components/StationCard.jsx`, `frontend/src/components/StationSwitcher.jsx`, `frontend/src/pages/AdminHomePage.jsx`, `frontend/src/pages/AdminLockerPage.jsx`
- Modify: `App.jsx`, `pages/DashboardPage.jsx`, `pages/CeoStationPickerPage.jsx` (ใช้ `StationCard` ที่ย้ายออกมา)
- Test: `pages/AdminHomePage.test.jsx`, `pages/DashboardPage.test.jsx`, `components/StationSwitcher.test.jsx`

**Interfaces:**
- Consumes: `GET /api/stations` (admin ได้ชุดของตัวเองรวมสาขาปิด แต่ละตัวมี `status`)
- Produces:
  - `useMyStations(): { stations: Station[], openStations: Station[], isLoading: boolean, error: string | null }` เรียก `fetchStations()` ครั้งเดียวต่อ mount ไม่ poll
  - `StationCard({ station, onOpen, showStaffCount = true })` ย้ายจาก `CeoStationPickerPage` ตัด "·" ออก (ใช้ `gap` แทน) admin ใช้ `showStaffCount={false}`
  - `StationSwitcher({ stations, currentId, onSelect })` dropdown ที่สร้างเอง ปุ่มกว้างคงที่ (`w-56`) เมนูเป็น overlay (`absolute`) ปิดเมื่อคลิกนอก/กด Esc, render `null` เมื่อ `stations.length < 2`
  - routes: `/dashboard` → `AdminHomePage`; `/dashboard/:stationId` → `DashboardPage`; `/dashboard/:stationId/locker` → `AdminLockerPage`; `/locker` → `<Navigate to="/dashboard" replace />` ทั้งหมดอยู่ใต้ `RequireRole role="admin"`

- [ ] **Step 1: เขียนเทสต์ที่ fail** (mock `fetchStations` แบบเทสต์เดิมใน `CeoStationPickerPage.test.jsx`)
  - `AdminHomePage`: สาขาเปิดเดียว `[1]` → navigate ไป `/dashboard/1` (replace); สาขาเปิด `[1, 2]` → เห็นการ์ด 2 ใบ หัวข้อ "เลือกสาขา" คลิกการ์ดสาขา 2 → `/dashboard/2`; สาขาปิดแสดง "ปิดให้บริการ" กดไม่ได้; ไม่มีสาขาเปิดเลย → ข้อความ "สาขาที่คุณดูแลปิดให้บริการทั้งหมด" + ปุ่ม "ออกจากระบบ"; โหลดล้ม → ข้อความ error ภาษาไทย + ปุ่ม "ลองอีกครั้ง"; ระหว่างโหลดแสดง skeleton
  - `DashboardPage` ที่ `/dashboard/2`: `fetchLockers` ถูกเรียกด้วย `"2"`; ปุ่มประวัติเปิด `HistoryModal` ที่เรียก `fetchTransactions(…, "2")`; หัวหน้าจอแสดงชื่อสาขา 2
  - `DashboardPage` ที่ `/dashboard/9` (นอกชุด) หรือ `/dashboard/4` (ปิด) หรือ `/dashboard/abc` → navigate `/dashboard` + toast "ไม่มีสิทธิ์เข้าสาขานี้ หรือสาขาปิดให้บริการ"
  - API ตอบ 403 ระหว่างใช้งาน (ถูกเอาออกจากสาขา) → navigate `/dashboard` ด้วย toast เดียวกัน
  - `StationSwitcher`: 1 สาขา → ไม่ render; 2 สาขา → คลิกปุ่มเห็นรายการ เลือกแล้ว `onSelect(2)`; Esc ปิดเมนู
- [ ] **Step 2:** `cd frontend && npm test` Expected: FAIL เฉพาะเทสต์ใหม่
- [ ] **Step 3: Implement**
  - `DashboardPage` อ่าน `stationId` จาก `useParams`, ตรวจด้วย `useMyStations().openStations`, ส่ง `stationId` ให้ `LockerOverview` (`lockerPath={`/dashboard/${stationId}/locker`}`), `HistoryModal`, `HistoryList`; ชื่อสาขาเอาจาก `useMyStations` แทน `(result.data || [])[0]`; `StationSwitcher` อยู่ในแถวหัวข้อ (desktop) และหัวหน้าจอมือถือ
  - `AdminLockerPage` = `CeoLockerPage` แบบ admin: `backPath={`/dashboard/${stationId}`}`
  - หน้า `AdminHomePage` ดีไซน์ตาม `CeoStationPickerPage` (หัวข้อ "เลือกสาขา", คำอธิบาย "เลือกสาขาที่ต้องการดูตู้ล็อกเกอร์") ใช้ `StationCard`
  - `LoginPage` ไม่ต้องแก้ (admin ไป `/dashboard` อยู่แล้ว)
- [ ] **Step 4:** `npm test` Expected: PASS ทั้งหมด; `npm run build` สำเร็จ และ `ls dist/assets/*.map` ไม่มีไฟล์
- [ ] **Step 5:** ตรวจ UI ในเบราว์เซอร์ (skill `run`) กับ backend จริงในเครื่องไม่ได้ เพราะไม่มี DB ในเครื่อง ให้ตรวจด้วยเทสต์ + เปิด `npm run dev` ดูหน้าเลือกสาขาด้วย mock ถ้าทำได้ ปิด dev server เมื่อเสร็จ
- [ ] **Step 6: Commit** `"หน้าพนักงาน: ดูแลหลายสาขาได้ เลือก/สลับสาขาได้ และเลขสาขาอยู่ใน URL"`

---

### Task 6: Frontend แผงพนักงานของ superadmin

**Files:**
- Modify: `frontend/src/api/staff.js`, `components/StaffManagementPanel.jsx`, `pages/CeoStationPage.jsx` (ส่งรายการสาขาทั้งหมดลงแผง)
- Create: `frontend/src/components/StationChecklist.jsx`, `frontend/src/components/EditStaffStationsModal.jsx`
- Test: `components/StaffManagementPanel.test.jsx`, `components/EditStaffStationsModal.test.jsx`

**Interfaces:**
- Consumes: API จาก Task 3
- Produces:
  - `api/staff.js`: `createStaff({ username, fullname, phone, station_ids })`, `updateStaffStations(userId: number, stationIds: number[])` → `PUT /staff/{id}` `{ station_ids }`, `removeStaffFromStation(userId: number, stationId: number)` → `DELETE /staff/{id}/stations/{stationId}`
  - `StationChecklist({ stations, selected: number[], onChange: (ids: number[]) => void })` สาขาปิดแสดงพร้อมป้าย "ปิดให้บริการ" และ disabled; ถ้าอยู่ใน `selected` แสดงติ๊กแบบล็อก
  - `EditStaffStationsModal({ staff, stations, onClose, onSaved })` ปุ่ม "บันทึกสาขาที่ดูแล" disabled เมื่อไม่มีสาขาเปิดที่ติ๊ก พร้อมข้อความใต้รายการ (พื้นที่จองไว้) "เลือกสาขาที่เปิดอยู่อย่างน้อย 1 สาขา"; ล็อกปุ่มทันทีที่กด (กันกดซ้ำ) ความกว้างปุ่มคงที่
  - `StaffManagementPanel({ stationId, stationName, stations, onCountChange })` (prop `stations` ใหม่)

- [ ] **Step 1: เขียนเทสต์ที่ fail**
  - แถวพนักงานแสดง "ดูแล: โรงแรม 1, โรงแรม 2" ตาม `station_ids`
  - พนักงาน `station_ids.length > 1` มีปุ่ม "เอาออกจากสาขานี้" → modal ยืนยัน "เอา {ชื่อ} ออกจาก {ชื่อสาขา}?" อธิบายว่า "บัญชียังอยู่และยังดูแลสาขาอื่นได้ตามเดิม" ปุ่ม "เอาออกจากสาขานี้" → เรียก `removeStaffFromStation(id, stationId)` แล้วแถวหายจากรายการโดยไม่โหลดใหม่ทั้งรายการ
  - พนักงานสาขาเดียวมีปุ่ม "ลบบัญชี" ตาม flow เดิม
  - "แก้ไขสาขา" เปิด modal ติ๊กไว้ตาม `station_ids`; ยกเลิกติ๊กจนไม่เหลือสาขาเปิด → ปุ่มบันทึก disabled; บันทึก → `updateStaffStations(id, [...])` แล้ว patch แถวนั้น; ถ้าชุดใหม่ไม่มีสาขาปัจจุบัน แถวหายจากรายการ
  - ฟอร์มเพิ่มพนักงาน: สาขาปัจจุบันติ๊กไว้ก่อน; ส่ง `station_ids`
  - error จาก API แสดงข้อความ `detail` ภาษาไทยใน toast และ modal ไม่ปิด
- [ ] **Step 2:** `npm test` Expected: FAIL เฉพาะเทสต์ใหม่
- [ ] **Step 3: Implement** ตาม Interfaces ปุ่ม "เอาออกจากสาขานี้"/"ลบบัญชี" ใช้ความกว้างคงที่เท่ากัน; modal ใช้รูปแบบ modal เดิมในไฟล์ (`fixed inset-0 ... bg-white rounded-2xl`) และรายการสาขาข้างในไม่มีกรอบซ้อน (ใช้เส้นคั่นบาง)
- [ ] **Step 4:** `npm test` และ `npm run build` Expected: PASS
- [ ] **Step 5: Commit** `"หน้าสาขา (ผู้บริหาร): กำหนดสาขาที่พนักงานดูแล และเอาพนักงานออกจากสาขาได้"`

---

### Task 7: ตรวจทั้งงานและ deploy (ทุกขั้นที่แตะ production ต้องให้ผู้ใช้ยืนยันก่อน)

- [ ] **Step 1:** `cd backend && python -m pytest -q` และ `cd frontend && npm test && npm run build` ทั้งหมดผ่าน แสดงผลจริง
- [ ] **Step 2:** code review ทั้ง branch (skill `requesting-code-review`) แก้สิ่งที่เจอ
- [ ] **Step 3:** สรุปให้ผู้ใช้: ขั้น backup + SQL ตาม `DEPLOY.md` แล้ว **ถามก่อน push** (push = deploy)
- [ ] **Step 4:** หลังผู้ใช้ยืนยันว่า backup และ SQL เสร็จ: `git push origin main` แล้วดู `gh run watch` จนจบ
- [ ] **Step 5:** ตรวจ production: `curl -s -o /dev/null -w "%{http_code}" https://locker-admin.donaus-dev.net/api/me` ต้องได้ `401` (API ขึ้นและ DB layer ทำงาน) และ bundle ไม่มี `sourceMappingURL`
- [ ] **Step 6:** แจ้งผู้ใช้ทำทดสอบ MQTT ตาม `DEPLOY.md` ข้อ 5 และกำหนดสาขาให้ `noy`
