-- 0091 policies call has_scoped_permission; core role writes only the booking
-- acceptance switch. UPDATE is column-level for least privilege. updated_at is
-- included because the server action writes the timestamp itself and this table
-- has no trigger to maintain it. The table-level UPDATE revoke cleans up the
-- broader grant from an earlier 0092 version.
grant execute on function public.has_scoped_permission(text, uuid, uuid)
  to permission_car_booking_runtime, permission_core_app;

grant select on table public.car_booking_settings
  to permission_core_app;

revoke update on table public.car_booking_settings
  from permission_core_app;

grant update (accept_new_bookings, updated_at) on table public.car_booking_settings
  to permission_core_app;
