# rid-geojson-bot

## Dashboard

หน้า `index.html` แสดงสถานการณ์ระดับน้ำ (สถานีวัดน้ำ) และเขื่อน/อ่างเก็บน้ำ

- `data/history.json` สร้างโดย `build_dashboard_data.py` จากไฟล์ `history/*.csv` (รันอัตโนมัติใน workflow ทุก 15 นาที)
- `data/dams.json`, `data/dam_history.json` สร้างโดย `build_dam_data.py` จาก repo [Dam_Daily](https://github.com/nawakonnakhonchai-wq/Dam_Daily) (เก็บค่าล่าสุดที่ใช้ได้ ไม่ทับด้วยค่า 0 ช่วงเช้า)
- `data/rain_latest.geojson`, `data/rain_basin.json`, `data/rain_history.json` สร้างโดย `build_rain.py` จาก API ฝน 24 ชม. ของคลังข้อมูลน้ำแห่งชาติ (ThaiWater) — ดูหัวข้อ "ฝน" ด้านล่าง
- เปิดใช้งาน: Settings → Pages → Source: *Deploy from a branch* → Branch `main` / `(root)`
- ทดสอบในเครื่อง: `python -m http.server` แล้วเปิด http://localhost:8000

## คอลัมน์ใน `rid_realtime.geojson`

คอลัมน์เดิม 15 ช่องคงไว้ครบตามชื่อและลำดับเดิม คอลัมน์ใหม่ต่อท้ายเสมอ:

| คอลัมน์ | ที่มา (API) | หมายเหตุ |
|---|---|---|
| `ลุ่มน้ำ` | `basin_name` | ตัดคำนำหน้า "ลุ่มน้ำ" ให้เป็นแบบเดียวกัน เช่น "มูล" |
| `แม่น้ำ/ลำน้ำ` | `river` | |
| `อำเภอ` | `amphoe` | |
| `ภาค` | `region` | |
| `สำนักชลประทาน` | `rid_name` | |

`ระดับตลิ่ง (ม.รทก.)` อ่านจาก `brae_level` (API ไม่มี `bank_values` แล้ว)

## ชั้นพื้นที่น้ำท่วม (`data/flood_2569.topojson`)

ปุ่ม **น้ำท่วมปี 2569** บนแผนที่สถานีวัดน้ำ ไฟล์ (และไลบรารี topojson-client) จะโหลดเมื่อผู้ใช้กดเปิดเท่านั้น ชั้นนี้ปิดไว้เสมอเมื่อเข้าเว็บ (ไม่จำค่าจากครั้งก่อน)

- ต้นฉบับ: `พื้นที่น้ำท่วมปี_2569.geojson` (107 MB, ข้อมูล ณ 4 ต.ค. 2569, ~4,164,262 ไร่)
- ลดรายละเอียดด้วย [mapshaper](https://github.com/mbloch/mapshaper) (พื้นที่คงเหลือ ~98%) แล้วบันทึกเป็น TopoJSON
  ได้ไฟล์ 2.9 MB (ดาวน์โหลดจริงหลังบีบอัด ~0.8 MB):

```
mapshaper-xl 4gb -i flood.geojson name=flood -simplify 10% keep-shapes planar -filter-islands min-area=20000 -clean \
  -each 'date="2026-10-04", detail="...", rai=4164262, delete FID, delete Id, delete Date, delete Detail' \
  -o data/flood_2569.topojson format=topojson quantization=100000
```

ถ้ามีข้อมูลน้ำท่วมชุดใหม่ ให้ทำขั้นตอนเดียวกัน (ชื่อชั้นต้องเป็น `flood`) แล้วแก้ `FLD.file` ใน `dashboard/app.js`

## ฝน 24 ชม. (`build_rain.py`)

ที่มา: `https://api-v3.thaiwater.net/api/v1/thaiwater30/public/rain_24h` (สสน.) รันทุก 15 นาทีใน `realtime_tracker.yml`
ตัดสถานีที่เวลาวัดเก่ากว่าสถานีล่าสุดเกิน 6 ชม. · เกณฑ์ฝนตามกรมอุตุฯ: 0.1–10 เล็กน้อย · 10.1–35 ปานกลาง · 35.1–90 หนัก · >90 หนักมาก (มม./24 ชม.)

| ไฟล์ | เนื้อหา |
|---|---|
| `data/rain_latest.geojson` | สถานีที่มีฝน (> 0) ล่าสุด: `n` ชื่อ, `p` จังหวัด, `a` อำเภอ, `b` รหัสลุ่มน้ำ, `ag` หน่วยงาน, `r` ฝน 24 ชม., `h` ฝน 1 ชม., `t` เวลาวัด |
| `data/rain_basin.json` | สรุปรายลุ่มน้ำ (นับทุกสถานีที่รายงาน รวมที่ฝนเป็น 0) |
| `rain_history/YYYY-MM-DD.csv` | ค่าฝนทุกสถานีวันละครั้ง (รอบแรกหลัง 08:00 น. = ฝน 24 ชม. ถึงเช้าวันนั้น) |
| `data/rain_stations.csv` | ทะเบียนสถานี (ชื่อ จังหวัด ลุ่มน้ำ พิกัด) ใช้คู่กับ `rain_history/` |
| `data/rain_history.json` | สรุปย้อนหลังสำหรับกราฟ: ทั้งประเทศ / รายลุ่มน้ำ / ฝนสูงสุดในรัศมี 20 กม. รอบแต่ละนิคม |
| `data/rain_alert_state.json` | นิคมที่แจ้งเตือนแล้วในวันนี้ (กันแจ้งซ้ำ) |

**แจ้งเตือน LINE:** เมื่อมีสถานีฝนหนัก (≥ 35.1 มม.) ในรัศมี 20 กม. รอบนิคม ส่งแบบ broadcast ถึงเพื่อนทุกคนของ LINE OA
นิคมละครั้งต่อวัน และแจ้งอีกครั้งถ้าขึ้นเป็นฝนหนักมาก เปิดใช้โดยเพิ่ม secret `LINE_CHANNEL_ACCESS_TOKEN`
(ไม่มี secret = ไม่ส่ง) · เปลี่ยนเป็นแจ้งเฉพาะฝนหนักมาก: ตั้ง env `RAIN_ALERT_LEVEL=vheavy` ใน workflow

ทดสอบในเครื่องด้วยไฟล์ที่บันทึกไว้: `RAIN_SRC=rain.json python build_rain.py`
