-- Season of the discount campaign: the same offers, bundles, checkout, top bar
-- and popup, dressed as Black Friday or Christmas (lib/site/campaign-theme.ts).
-- The row that exists is the Black Friday one, so that is the default.
alter table public.site_black_friday
  add column if not exists theme text not null default 'black_friday';

alter table public.site_black_friday
  drop constraint if exists site_black_friday_theme_check;
alter table public.site_black_friday
  add constraint site_black_friday_theme_check
  check (theme in ('black_friday', 'christmas'));

notify pgrst, 'reload schema';
