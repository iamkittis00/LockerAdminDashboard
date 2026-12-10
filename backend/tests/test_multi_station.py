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
