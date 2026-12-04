"""
ฝนสะสม 24 ชม. จากคลังข้อมูลน้ำแห่งชาติ (ThaiWater, สสน.)
API: https://api-v3.thaiwater.net/api/v1/thaiwater30/public/rain_24h

สร้างไฟล์
- data/rain_latest.geojson   : สถานีที่มีฝน (> 0 มม.) ล่าสุด สำหรับแผนที่ฝน
- data/rain_basin.json       : สรุปฝนรายลุ่มน้ำ (ใช้ทุกสถานีที่รายงาน รวมสถานีที่ฝนเป็น 0)
- data/rain_stations.csv     : ทะเบียนสถานีฝน (ชื่อ จังหวัด ลุ่มน้ำ พิกัด) ใช้คู่กับ rain_history/
- rain_history/YYYY-MM-DD.csv: ค่าฝนทุกสถานี วันละครั้ง (รอบแรกหลัง 08:00 น. = ฝน 24 ชม. ถึงเช้าวันนั้น)
- data/rain_history.json     : สรุปย้อนหลังรายวัน (ทั้งประเทศ / รายลุ่มน้ำ / รอบนิคม) สำหรับกราฟ
- data/rain_alert_state.json : นิคมที่แจ้งเตือนไปแล้วในวันนี้ (กันแจ้งซ้ำ)

แจ้งเตือน LINE: เมื่อมีสถานีฝนหนักในรัศมี ALERT_KM กม. รอบนิคม
ส่งแบบ broadcast เฉพาะเมื่อตั้ง secret LINE_CHANNEL_ACCESS_TOKEN ไว้ (ไม่ตั้ง = บันทึกอย่างเดียว ไม่ส่ง)
ทดสอบในเครื่อง: RAIN_SRC=ไฟล์.json python build_rain.py
"""
import csv
import datetime as dt
import glob
import json
import math
import os
import pathlib
import time

TH = dt.timezone(dt.timedelta(hours=7))
API = "https://api-v3.thaiwater.net/api/v1/thaiwater30/public/rain_24h"
PAGE = "https://nawakonnakhonchai-wq.github.io/rid-geojson-bot/#rain"

DATA = pathlib.Path("data")
HIST = pathlib.Path("rain_history")
STALE_H = 6          # ตัดสถานีที่เวลาวัดเก่ากว่าสถานีล่าสุดเกินกี่ชั่วโมง
SNAP_HOUR = 8        # เก็บประวัติรอบแรกหลังเวลานี้ (เวลาไทย)
ALERT_KM = 20        # รัศมีรอบนิคมสำหรับแจ้งเตือน/ประวัติ
# เกณฑ์ฝน 24 ชม. ของกรมอุตุนิยมวิทยา (มม.)
LEVELS = [(90.1, "vheavy", "ฝนหนักมาก"), (35.1, "heavy", "ฝนหนัก"), (10.1, "moderate", "ฝนปานกลาง"), (0.1, "light", "ฝนเล็กน้อย")]
ALERT_MIN = os.environ.get("RAIN_ALERT_LEVEL", "heavy")  # heavy = แจ้งตั้งแต่ฝนหนัก, vheavy = เฉพาะฝนหนักมาก
RANK = {"none": 0, "light": 1, "moderate": 2, "heavy": 3, "vheavy": 4}


def level(mm):
    for lo, key, label in LEVELS:
        if mm is not None and mm >= lo:
            return key, label
    return "none", "ไม่มีฝน"


def km(lat1, lon1, lat2, lon2):
    r = math.radians
    a = math.sin(r(lat2 - lat1) / 2) ** 2 + math.cos(r(lat1)) * math.cos(r(lat2)) * math.sin(r(lon2 - lon1) / 2) ** 2
    return 12742 * math.asin(math.sqrt(a))


def basin_short(name):
    name = (name or "").strip()
    return name[len("ลุ่มน้ำ"):].strip() if name.startswith("ลุ่มน้ำ") else name


def fetch():
    src = os.environ.get("RAIN_SRC")
    if src:
        return json.loads(pathlib.Path(src).read_text(encoding="utf-8"))
    import requests
    last = None
    for attempt in range(3):
        try:
            r = requests.get(API, timeout=90, headers={"User-Agent": "rid-geojson-bot (github actions)"})
            r.raise_for_status()
            return r.json()
        except Exception as e:  # noqa: BLE001
            last = e
            time.sleep(10 * (attempt + 1))
    raise SystemExit(f"ดึงข้อมูลฝนไม่สำเร็จ: {last}")


def write_json(path, obj):
    path.parent.mkdir(exist_ok=True)
    path.write_text(json.dumps(obj, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")


def parse(raw):
    """แปลงข้อมูล API เป็นรายการสถานีแบบแบน ตัดค่าที่ใช้ไม่ได้"""
    names = {}  # basin_code -> ชื่อ (บางแถวไม่มี basin ให้ใช้รหัสจาก sub_basin_id 2 หลักแรก)
    for x in raw.get("data") or []:
        b = x.get("basin") or {}
        if b.get("basin_code") is not None and (b.get("basin_name") or {}).get("th"):
            names[int(b["basin_code"])] = basin_short(b["basin_name"]["th"])
    rows = []
    for x in raw.get("data") or []:
        st, geo = x.get("station") or {}, x.get("geocode") or {}
        lat, lon, r24 = st.get("tele_station_lat"), st.get("tele_station_long"), x.get("rain_24h")
        try:
            lat, lon, r24 = float(lat), float(lon), float(r24)
        except (TypeError, ValueError):
            continue
        if not (4 < lat < 22 and 96 < lon < 107) or r24 < 0 or r24 > 1000:
            continue
        try:
            t = dt.datetime.strptime(x.get("rainfall_datetime") or "", "%Y-%m-%d %H:%M").replace(tzinfo=TH)
        except ValueError:
            continue
        b = x.get("basin") or {}
        code = b.get("basin_code")
        if code is None:
            sb = str(st.get("sub_basin_id") or "")
            code = int(sb[:2]) if sb[:2].isdigit() else 99
        code = int(code)
        nm = st.get("tele_station_name") or {}
        ag = (x.get("agency") or {}).get("agency_shortname") or {}
        r1 = x.get("rain_1h")
        try:
            r1 = round(float(r1), 1) if r1 is not None else None
        except (TypeError, ValueError):
            r1 = None
        rows.append({
            "id": st.get("id") or x.get("id"),
            "name": (nm.get("th") or nm.get("en") or "").strip(),
            "prov": ((geo.get("province_name") or {}).get("th") or "").strip(),
            "amphoe": ((geo.get("amphoe_name") or {}).get("th") or "").strip(),
            "basin": code,
            "agency": (ag.get("th") or ag.get("en") or "").strip(),
            "lat": round(lat, 5), "lon": round(lon, 5),
            "r24": round(r24, 1), "r1": r1, "t": t,
        })
    if not rows:
        raise SystemExit("API ไม่มีข้อมูลสถานีฝน")
    newest = max(r["t"] for r in rows)
    fresh = [r for r in rows if r["t"] >= newest - dt.timedelta(hours=STALE_H)]
    names.setdefault(99, "ไม่ระบุ")
    return fresh, len(rows), newest, names


def basin_summary(rows, names):
    out = {}
    for r in rows:
        b = out.setdefault(r["basin"], {"code": r["basin"], "name": names.get(r["basin"], f"ลุ่มน้ำ {r['basin']}"),
                                        "n": 0, "wet": 0, "sum": 0.0, "max": 0.0, "maxName": "", "maxProv": "",
                                        "moderate": 0, "heavy": 0, "vheavy": 0})
        b["n"] += 1
        b["sum"] += r["r24"]
        if r["r24"] >= 0.1:
            b["wet"] += 1
        k = level(r["r24"])[0]
        if k in ("moderate", "heavy", "vheavy"):
            b[k] += 1
        if r["r24"] > b["max"]:
            b["max"], b["maxName"], b["maxProv"] = r["r24"], r["name"], r["prov"]
    res = []
    for b in out.values():
        b["mean"] = round(b.pop("sum") / b["n"], 1) if b["n"] else 0
        res.append(b)
    return sorted(res, key=lambda b: (-b["mean"], b["code"]))


def estates():
    p = DATA / "ieat_estates.geojson"
    if not p.exists():
        return []
    gj = json.loads(p.read_text(encoding="utf-8"))
    return [{"name": f["properties"]["name"], "lon": f["geometry"]["coordinates"][0], "lat": f["geometry"]["coordinates"][1]}
            for f in gj["features"]]


def estate_rain(rows, ests, radius=ALERT_KM):
    """ฝนสูงสุดของสถานีในรัศมีรอบแต่ละนิคม"""
    wet = [r for r in rows if r["r24"] >= 0.1]
    res = {}
    for e in ests:
        best = None
        for r in wet:
            if abs(r["lat"] - e["lat"]) > radius / 100 or abs(r["lon"] - e["lon"]) > radius / 100:
                continue
            d = km(e["lat"], e["lon"], r["lat"], r["lon"])
            if d <= radius and (best is None or r["r24"] > best[0]["r24"]):
                best = (r, d)
        res[e["name"]] = best
    return res


# ---------- ประวัติรายวัน ----------
def update_registry(rows):
    path = DATA / "rain_stations.csv"
    reg = {}
    if path.exists():
        with path.open(encoding="utf-8-sig") as f:
            reg = {row["id"]: row for row in csv.DictReader(f)}
    for r in rows:
        reg[str(r["id"])] = {"id": str(r["id"]), "name": r["name"], "province": r["prov"], "amphoe": r["amphoe"],
                             "basin_code": r["basin"], "lat": r["lat"], "lon": r["lon"], "agency": r["agency"]}
    with path.open("w", encoding="utf-8-sig", newline="") as f:
        w = csv.DictWriter(f, fieldnames=["id", "name", "province", "amphoe", "basin_code", "lat", "lon", "agency"])
        w.writeheader()
        w.writerows(sorted(reg.values(), key=lambda x: x["id"]))
    return reg


def snapshot(rows, now):
    """บันทึกค่าฝนวันละครั้ง คืน True เมื่อเขียนไฟล์ใหม่"""
    out = HIST / f"{now.date()}.csv"
    if now.hour < SNAP_HOUR or out.exists():
        return False
    HIST.mkdir(exist_ok=True)
    with out.open("w", encoding="utf-8-sig", newline="") as f:
        w = csv.writer(f)
        w.writerow(["id", "rain_24h", "rain_1h", "datetime"])
        for r in sorted(rows, key=lambda r: str(r["id"])):
            w.writerow([r["id"], r["r24"], "" if r["r1"] is None else r["r1"], r["t"].strftime("%Y-%m-%d %H:%M")])
    print(f"บันทึก {out} จำนวน {len(rows)} สถานี")
    return True


def build_history(reg, names, ests):
    files = sorted(glob.glob(str(HIST / "*.csv")))
    dates = [pathlib.Path(f).stem for f in files]
    nat = {k: [] for k in ("n", "wet", "mean", "max", "heavy")}
    basins, est = {}, {e["name"]: [] for e in ests}
    for i, f in enumerate(files):
        rows = []
        with open(f, encoding="utf-8-sig") as fh:
            for row in csv.DictReader(fh):
                s = reg.get(row["id"])
                if not s:
                    continue
                try:
                    rows.append({"basin": int(s["basin_code"]), "lat": float(s["lat"]), "lon": float(s["lon"]),
                                 "r24": float(row["rain_24h"]), "name": s["name"], "prov": s["province"]})
                except (TypeError, ValueError):
                    continue
        vals = [r["r24"] for r in rows]
        nat["n"].append(len(vals))
        nat["wet"].append(sum(v >= 0.1 for v in vals))
        nat["mean"].append(round(sum(vals) / len(vals), 1) if vals else None)
        nat["max"].append(max(vals) if vals else None)
        nat["heavy"].append(sum(v >= 35.1 for v in vals))
        for b in basin_summary(rows, names) if rows else []:
            h = basins.setdefault(str(b["code"]), {"name": b["name"], "mean": [None] * len(files), "max": [None] * len(files), "wet": [None] * len(files)})
            h["mean"][i], h["max"][i], h["wet"][i] = b["mean"], b["max"], round(100 * b["wet"] / b["n"])
        er = estate_rain(rows, ests)
        for e in ests:
            best = er.get(e["name"])
            est[e["name"]].append(best[0]["r24"] if best else (0 if rows else None))
    write_json(DATA / "rain_history.json", {"dates": dates, "radius_km": ALERT_KM, "national": nat, "basins": basins, "estates": est})
    print(f"สร้าง data/rain_history.json : {len(dates)} วัน")


# ---------- แจ้งเตือน LINE ----------
def alerts(er, now):
    path = DATA / "rain_alert_state.json"
    state = json.loads(path.read_text(encoding="utf-8")) if path.exists() else {}
    today = now.date().isoformat()
    if state.get("date") != today:
        state = {"date": today, "sent": {}}
    new = []
    for name, best in er.items():
        if not best:
            continue
        r, d = best
        key, label = level(r["r24"])
        if RANK[key] < RANK[ALERT_MIN] or RANK[key] <= RANK.get(state["sent"].get(name, "none"), 0):
            continue
        new.append((name, r, d, key, label))
    if not new:
        return
    new.sort(key=lambda x: -x[1]["r24"])
    lines = [f"🌧️ เตือนฝนหนักใกล้นิคมอุตสาหกรรม ({now:%d/%m/%Y %H:%M} น.)", ""]
    for name, r, d, key, label in new[:15]:
        icon = "🔴" if key == "vheavy" else "🟠"
        lines.append(f"{icon} นิคมฯ {name}: {label} {r['r24']:.1f} มม./24 ชม.")
        st = r["name"] if r["name"].startswith("สถานี") else "สถานี" + r["name"]
        lines.append(f"   {st} จ.{r['prov']} ห่าง {d:.1f} กม.")
    if len(new) > 15:
        lines.append(f"และอีก {len(new) - 15} นิคม")
    lines += ["", f"เกณฑ์: สถานีฝนในรัศมี {ALERT_KM} กม. · ข้อมูล: คลังข้อมูลน้ำแห่งชาติ (ThaiWater)", PAGE]
    text = "\n".join(lines)
    print(text)
    token = os.environ.get("LINE_CHANNEL_ACCESS_TOKEN")
    if not token:
        print("ไม่ได้ตั้ง LINE_CHANNEL_ACCESS_TOKEN จึงไม่ส่ง LINE (บันทึกสถานะไว้เท่านั้น)")
    else:
        import requests
        resp = requests.post("https://api.line.me/v2/bot/message/broadcast", timeout=30,
                             headers={"Authorization": f"Bearer {token}", "Content-Type": "application/json"},
                             json={"messages": [{"type": "text", "text": text[:4900]}]})
        if resp.status_code >= 300:
            print(f"ส่ง LINE ไม่สำเร็จ {resp.status_code}: {resp.text[:200]}")
            return  # ไม่บันทึกสถานะ จะลองส่งใหม่รอบถัดไป
        print("ส่ง LINE แล้ว")
    for name, r, d, key, label in new:
        state["sent"][name] = key
    write_json(path, state)


def main():
    now = dt.datetime.now(TH)
    rows, total, newest, names = parse(fetch())
    ests = estates()

    wet = sorted((r for r in rows if r["r24"] >= 0.1), key=lambda r: -r["r24"])
    write_json(DATA / "rain_latest.geojson", {
        "type": "FeatureCollection",
        "attribution": "ข้อมูลฝน: คลังข้อมูลน้ำแห่งชาติ (ThaiWater) สถาบันสารสนเทศทรัพยากรน้ำ (สสน.)",
        "updated": now.strftime("%Y-%m-%d %H:%M"),
        "observed": newest.strftime("%Y-%m-%d %H:%M"),
        "stations": len(rows), "stations_all": total, "wet": len(wet),
        "basins": {str(k): v for k, v in sorted(names.items())},
        "features": [{
            "type": "Feature",
            "geometry": {"type": "Point", "coordinates": [r["lon"], r["lat"]]},
            "properties": {"id": r["id"], "n": r["name"], "p": r["prov"], "a": r["amphoe"], "b": r["basin"],
                           "ag": r["agency"], "r": r["r24"], "h": r["r1"], "t": r["t"].strftime("%Y-%m-%d %H:%M")},
        } for r in wet],
    })
    write_json(DATA / "rain_basin.json", {"updated": now.strftime("%Y-%m-%d %H:%M"), "observed": newest.strftime("%Y-%m-%d %H:%M"),
                                          "basins": basin_summary(rows, names)})
    print(f"ฝน: {len(rows)}/{total} สถานีที่ใช้ได้, มีฝน {len(wet)}, สูงสุด {wet[0]['r24'] if wet else 0} มม.")

    reg = update_registry(rows)
    if snapshot(rows, now) or not (DATA / "rain_history.json").exists():
        build_history(reg, names, ests)

    if ests:
        alerts(estate_rain(rows, ests), now)


if __name__ == "__main__":
    main()
