alter table public.car_booking_settings
  add column if not exists accept_new_bookings boolean not null default true;

drop policy if exists car_booking_settings_read on public.car_booking_settings;
create policy car_booking_settings_read on public.car_booking_settings for select using(
  public.car_booking_has_access('car_booking.module.use', public.current_platform_user_id())
  or public.car_booking_has_access('car_booking.module.admin')
  or public.has_scoped_permission('core.module.manage')
);

drop policy if exists car_booking_settings_write on public.car_booking_settings;
create policy car_booking_settings_write on public.car_booking_settings for update using(
  public.car_booking_has_access('car_booking.module.admin')
  or public.has_scoped_permission('core.module.manage')
) with check(
  public.car_booking_has_access('car_booking.module.admin')
  or public.has_scoped_permission('core.module.manage')
);