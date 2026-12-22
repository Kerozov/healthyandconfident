-- Старите промени през конектора бяха записани с actor_id на главния админ и
-- етикет „Claude (MCP)“. Конекторът се одобрява само от профил zefir, затова
-- тези редове минават изцяло на него: и връзката към профила, и името.
-- Редовете остават; ако профилът липсва, нищо не се променя.

update public.admin_audit_log l
set actor_id = u.id,
    actor_username = u.username,
    actor_name = u.display_name
from public.admin_users u
where u.username = 'zefir'
  and l.actor_name = 'Claude (MCP)';

update public.subscriber_history h
set actor_id = u.id,
    actor_name = u.display_name
from public.admin_users u
where u.username = 'zefir'
  and h.actor_name = 'Claude (MCP)';

update public.subscribers s
set crm_status_changed_by = u.display_name
from public.admin_users u
where u.username = 'zefir'
  and s.crm_status_changed_by = 'Claude (MCP)';
