# Car-booking acceptance database grants

ใช้ `npm run check:car:grants` เป็น preflight แบบ read-only ก่อน deploy เพื่อยืนยันว่า migration 0091/0092 ถูก apply แล้ว และสิทธิ์ของ `permission_core_app` กับ `permission_car_booking_runtime` ครบตาม least privilege สำหรับ `car_booking_settings` และ `has_scoped_permission(...)` โดยตรวจทั้ง table/column/function grants, role posture และค่าของแถว `id=1`.

รันในเครื่องหรือ staging โดยตั้ง connection string ตามลำดับนี้: `CAR_BOOKING_GRANTS_DATABASE_URL`, `DATABASE_URL_MIGRATE`, `DATABASE_URL` (ใช้ตัวแรกที่มีค่า)

```sh
CAR_BOOKING_GRANTS_DATABASE_URL='postgres://readonly_user:***@db.example.internal:5432/permission_next' npm run check:car:grants
```

หาก environment สำหรับ CI ไม่มี app roles ให้ใช้ `--allow-missing-roles` เพื่อรายงาน `SKIP` แทนการ fail:

```sh
CAR_BOOKING_GRANTS_DATABASE_URL='postgres://readonly_user:***@127.0.0.1:5432/permission_next' npm run check:car:grants -- --allow-missing-roles
```

กติกา deploy:

- ต้องได้ `PASS` ครบทุก check ก่อน deploy; ถ้ามี `FAIL` ให้หยุด deploy และแก้สิทธิ์/สถานะ migration ก่อน
- ผู้ดำเนินการต้องมี `core.module.manage` ใน scope `ALL` หรือเป็น platform admin
- apply `0091_car_booking_acceptance.sql` ก่อน แล้วจึง apply `0092_car_booking_acceptance_grants.sql`
- สคริปต์นี้ไม่แก้ schema, data, role หรือ grant ใด ๆ และไม่ควรใช้แทน migration runner
