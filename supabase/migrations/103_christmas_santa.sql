-- "Santa gift" of the Christmas campaign: one item at a special price that is
-- valid a few minutes per visitor from the moment it is claimed. The timer
-- lives in a signed cookie (lib/black-friday/santa-token.ts); these columns
-- are only the admin settings.
alter table public.site_black_friday
  add column if not exists santa_enabled boolean not null default false,
  add column if not exists santa_item_key text,
  add column if not exists santa_price numeric(10,2),
  add column if not exists santa_minutes integer not null default 5,
  add column if not exists santa_delay_seconds integer not null default 10;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'site_black_friday_santa_minutes_check') then
    alter table public.site_black_friday
      add constraint site_black_friday_santa_minutes_check
      check (santa_minutes between 1 and 1440);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'site_black_friday_santa_delay_check') then
    alter table public.site_black_friday
      add constraint site_black_friday_santa_delay_check
      check (santa_delay_seconds between 0 and 120);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'site_black_friday_santa_price_check') then
    alter table public.site_black_friday
      add constraint site_black_friday_santa_price_check
      check (santa_price is null or santa_price > 0);
  end if;
end $$;

notify pgrst, 'reload schema';
