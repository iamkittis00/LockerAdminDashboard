import json

import pytest

import main
from conftest import ADMIN_HASH, ADMIN_PASSWORD, auth


@pytest.fixture(autouse=True)
def multi(db):
    db.add_station(3, "โรงแรม 3")
    db.add_station(4, "โรงแรม 4", status=0)
    db.add_locker(locker_id=73, station_id=3, box_number=1)
    db.add_user(username="multi", role="admin", station_id=1, stations=[1, 2], password=ADMIN_HASH)
    db.add_user(username="partial", role="admin", station_id=2, stations=[2, 4], password=ADMIN_HASH)
    db.add_user(username="allclosed", role="admin", station_id=4, stations=[4], password=ADMIN_HASH)
    db.add_user(username="nostation", role="admin", station_id=None, password=ADMIN_HASH)
    return db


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
    assert client.post("/api/lockers/73/unlock?station_id=3", headers=h).status_code == 403
    assert db.published == []


def test_multi_admin_must_choose_station(client, db):
    r = client.get("/api/lockers", headers=auth(db, "multi"))
    assert r.status_code == 400
    assert r.json()["detail"] == "กรุณาระบุสาขาที่ต้องการดู"


def test_multi_admin_unlocks_locker_in_second_station(client, db):
    r = client.post("/api/lockers/37/unlock?station_id=2", headers=auth(db, "multi"))
    assert r.status_code == 200
    topic, payload = db.published[0]
    assert topic == "locker/2/web/unlock"
    assert json.loads(payload)["staff_id"] == db.find_user(username="multi")["user_id"]
    assert db.find_locker(37)["status"] == 0


def test_single_admin_without_station_param_still_works(client, db):
    assert client.get("/api/lockers", headers=auth(db, "admin1")).status_code == 200


def test_partial_closed_admin_uses_open_station(client, db):
    h = auth(db, "partial")
    assert client.get("/api/lockers", headers=h).status_code == 200
    r = client.get("/api/lockers?station_id=4", headers=h)
    assert r.status_code == 403 and r.json()["detail"] == "สาขานี้ปิดให้บริการ"


def test_all_closed_admin_cannot_login_or_use_token(client, db):
    r = client.post("/api/login", json={"username": "allclosed", "password": ADMIN_PASSWORD})
    assert r.status_code == 403
    assert r.json()["detail"] == "สาขานี้ปิดให้บริการ"
    assert "access_token" not in r.json()
    r = client.get("/api/me", headers=auth(db, "allclosed"))
    assert r.status_code == 401
    assert r.json()["detail"] == "สาขานี้ปิดให้บริการ"


def test_admin_without_any_station_gets_403(client, db):
    r = client.get("/api/me", headers=auth(db, "nostation"))
    assert r.status_code == 403
    assert r.json()["detail"] == "บัญชีนี้ยังไม่ได้ผูกกับสาขา กรุณาติดต่อผู้ดูแลระบบ"


def test_admin_without_any_station_cannot_login(client, db):
    r = client.post("/api/login", json={"username": "nostation", "password": ADMIN_PASSWORD})
    assert r.status_code == 403
    assert r.json()["detail"] == "บัญชีนี้ยังไม่ได้ผูกกับสาขา กรุณาติดต่อผู้ดูแลระบบ"


def test_membership_not_users_station_id_decides_access(client, db):
    db.find_user(username="multi")["station_id"] = 3
    h = auth(db, "multi")
    assert client.get("/api/lockers?station_id=3", headers=h).status_code == 403
    assert client.get("/api/lockers?station_id=2", headers=h).status_code == 200


def test_me_lists_open_stations(client, db):
    body = client.get("/api/me", headers=auth(db, "partial")).json()
    assert body["station_ids"] == [2] and body["station_id"] == 2


def test_me_for_multi_and_ceo(client, db):
    body = client.get("/api/me", headers=auth(db, "multi")).json()
    assert body["station_ids"] == [1, 2] and body["station_id"] == 1
    body = client.get("/api/me", headers=auth(db, "superadmin")).json()
    assert body["station_ids"] == [] and body["station_id"] is None


def test_login_returns_primary_open_station(client, db):
    r = client.post("/api/login", json={"username": "partial", "password": ADMIN_PASSWORD})
    assert r.status_code == 200
    assert r.json()["station_id"] == 2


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
    assert data[3]["staff_count"] == 0 and data[4]["staff_count"] == 2


def test_admin_request_uses_one_db_connection(client, db, monkeypatch):
    opened = []

    def counting_connect():
        conn = db.connect()
        opened.append(conn)
        return conn

    monkeypatch.setattr(main, "get_db_connection", counting_connect)
    assert client.get("/api/me", headers=auth(db, "multi")).status_code == 200
    assert len(opened) == 1 and opened[0].closed


def test_station_helpers():
    stations = [{"station_id": 2, "status": 1}, {"station_id": 4, "status": 0},
                {"station_id": 5, "status": None}, {"station_id": 7, "status": 1}]
    assert main.open_ids(stations) == [2, 7]
    assert main.primary_station_id(stations) == 2
    assert main.primary_station_id([{"station_id": 4, "status": 0}, {"station_id": 6, "status": None}]) == 4
    assert main.primary_station_id([]) is None


def test_fake_rollback_restores_users_and_memberships(db):
    conn = db.connect()
    conn.start_transaction()
    db.user_stations.clear()
    db.find_user(username="multi")["fullname"] = "changed"
    conn.rollback()
    assert {m["station_id"] for m in db.user_stations if m["user_id"] == db.find_user(username="multi")["user_id"]} == {1, 2}
    assert db.find_user(username="multi")["fullname"] == "multi"


def test_create_staff_with_two_stations(client, db):
    r = client.post("/api/staff", headers=auth(db, "superadmin"), json={
        "username": "newbie", "fullname": "ใหม่", "phone": "0800000001", "station_ids": [1, 3]})
    assert r.status_code == 200
    uid = r.json()["data"]["user_id"]
    assert sorted(m["station_id"] for m in db.user_stations if m["user_id"] == uid) == [1, 3]
    assert db.find_user(user_id=uid)["station_id"] == 1


def test_create_staff_rejects_closed_or_missing_station(client, db):
    h = auth(db, "superadmin")
    base = {"username": "xx1", "fullname": "x", "phone": "0800000001"}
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


def test_remove_station_updates_primary_and_message(client, db):
    uid = db.find_user(username="multi")["user_id"]
    r = client.delete(f"/api/staff/{uid}/stations/1", headers=auth(db, "superadmin"))
    assert r.json() == {"status": "success", "message": "เอาพนักงานออกจากสาขานี้แล้ว"}
    assert db.find_user(user_id=uid)["station_id"] == 2


def test_remove_closed_station_keeps_open_one(client, db):
    uid = db.find_user(username="partial")["user_id"]
    assert client.delete(f"/api/staff/{uid}/stations/4", headers=auth(db, "superadmin")).status_code == 200
    assert [m["station_id"] for m in db.user_stations if m["user_id"] == uid] == [2]


def test_remove_station_unknown_user_or_ceo(client, db):
    h = auth(db, "superadmin")
    assert client.delete("/api/staff/9999/stations/1", headers=h).status_code == 404
    assert client.delete("/api/staff/9/stations/1", headers=h).status_code == 403


def test_update_rejects_missing_or_new_closed_station(client, db):
    h = auth(db, "superadmin")
    uid = db.find_user(username="multi")["user_id"]
    r = client.put(f"/api/staff/{uid}", headers=h, json={"station_ids": [1, 99]})
    assert r.status_code == 400 and r.json()["detail"] == "ไม่พบสาขาที่ระบุ"
    r = client.put(f"/api/staff/{uid}", headers=h, json={"station_ids": [1, 4]})
    assert r.status_code == 403 and r.json()["detail"] == "สาขานี้ปิดให้บริการ"
    assert sorted(m["station_id"] for m in db.user_stations if m["user_id"] == uid) == [1, 2]


def test_update_dedupes_and_sets_primary(client, db):
    uid = db.find_user(username="admin1")["user_id"]
    r = client.put(f"/api/staff/{uid}", headers=auth(db, "superadmin"), json={"station_ids": [3, 2, 3]})
    assert r.status_code == 200
    assert sorted(m["station_id"] for m in db.user_stations if m["user_id"] == uid) == [2, 3]
    assert db.find_user(user_id=uid)["station_id"] == 2


def test_update_fullname_only_keeps_memberships(client, db):
    uid = db.find_user(username="multi")["user_id"]
    r = client.put(f"/api/staff/{uid}", headers=auth(db, "superadmin"), json={"fullname": "ชื่อใหม่"})
    assert r.status_code == 200
    assert db.find_user(user_id=uid)["fullname"] == "ชื่อใหม่"
    assert sorted(m["station_id"] for m in db.user_stations if m["user_id"] == uid) == [1, 2]


def test_update_rolls_back_when_membership_insert_fails(client, db):
    db.fail_next_insert_user_stations = True
    uid = db.find_user(username="multi")["user_id"]
    r = client.put(f"/api/staff/{uid}", headers=auth(db, "superadmin"),
                   json={"fullname": "ไม่ควรเปลี่ยน", "station_ids": [3]})
    assert r.status_code == 400
    assert db.find_user(user_id=uid)["fullname"] == "multi"
    assert sorted(m["station_id"] for m in db.user_stations if m["user_id"] == uid) == [1, 2]


def test_partial_closed_staff_still_manageable(client, db):
    uid = db.find_user(username="partial")["user_id"]
    assert client.post(f"/api/staff/{uid}/reset-password", headers=auth(db, "superadmin")).status_code == 200


def test_create_staff_still_accepts_single_station_id(client, db):
    r = client.post("/api/staff", headers=auth(db, "superadmin"), json={
        "username": "legacy", "fullname": "เดิม", "phone": "0800000001", "station_id": 2})
    assert r.status_code == 200
    uid = r.json()["data"]["user_id"]
    assert [m["station_id"] for m in db.user_stations if m["user_id"] == uid] == [2]


def test_list_staff_uses_two_queries_and_hides_station_id(client, db, monkeypatch):
    executed = []
    real_connect = db.connect

    def tracking_connect():
        conn = real_connect()
        real_cursor = conn.cursor

        def cursor(dictionary=False):
            c = real_cursor(dictionary)
            real_execute = c.execute

            def execute(sql, params=()):
                executed.append(" ".join(sql.split()))
                return real_execute(sql, params)

            c.execute = execute
            return c

        conn.cursor = cursor
        return conn

    monkeypatch.setattr(main, "get_db_connection", tracking_connect)
    h = auth(db, "superadmin")
    executed.clear()
    rows = client.get("/api/staff?station_id=2", headers=h).json()["data"]
    staff_queries = [q for q in executed if "user_stations" in q and "us.user_id=%s" not in q]
    assert len(staff_queries) == 2
    assert {r["username"] for r in rows} == {"admin2", "multi", "partial"}
    assert all("station_id" not in r and "password" not in r for r in rows)


def test_update_accepts_single_station_id_like_old_clients(client, db):
    h = auth(db, "superadmin")
    uid = db.find_user(username="partial")["user_id"]
    r = client.put(f"/api/staff/{uid}", headers=h, json={"fullname": "ย้าย", "station_id": 3})
    assert r.status_code == 200
    assert sorted(m["station_id"] for m in db.user_stations if m["user_id"] == uid) == [3, 4]
    assert db.find_user(user_id=uid)["station_id"] == 3
    assert db.find_user(user_id=uid)["fullname"] == "ย้าย"


def test_update_single_station_id_missing_station_is_400(client, db):
    r = client.put("/api/staff/1", headers=auth(db, "superadmin"), json={"station_id": 999})
    assert r.status_code == 400 and r.json()["detail"] == "ไม่พบสาขาที่ระบุ"
    assert [m["station_id"] for m in db.user_stations if m["user_id"] == 1] == [1]


def test_station_ids_wins_over_station_id(client, db):
    h = auth(db, "superadmin")
    r = client.put("/api/staff/1", headers=h, json={"station_id": 999, "station_ids": [2]})
    assert r.status_code == 200
    assert [m["station_id"] for m in db.user_stations if m["user_id"] == 1] == [2]
    r = client.post("/api/staff", headers=h, json={
        "username": "both", "fullname": "b", "phone": "0800000001", "station_id": 999, "station_ids": [3]})
    assert r.status_code == 200
    uid = r.json()["data"]["user_id"]
    assert [m["station_id"] for m in db.user_stations if m["user_id"] == uid] == [3]
