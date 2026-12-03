-- 100: Saved drafts of email campaigns.
--
-- A draft is an `email_campaigns` row with status 'draft' (already allowed by
-- the status check). Subject, body, buttons and attachment live in the usual
-- columns; the audience and send time picked in the editor have no column of
-- their own, so they are kept here until the campaign goes out. Sent campaigns
-- leave it null.

alter table public.email_campaigns
  add column if not exists draft_state jsonb;

notify pgrst, 'reload schema';
