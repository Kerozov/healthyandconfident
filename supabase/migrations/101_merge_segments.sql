-- 101: Merge several groups (segments) into one, everywhere at once.
--
-- A group is a key in `subscribers.tags` and in every place that targets people
-- by group: automations, email and SMS campaigns (and their saved drafts), the
-- popup, products, guides, program cards, Black Friday and form answers.
-- Moving only the people would leave a campaign or an automation pointing at a
-- group nobody is in any more, so one transaction rewrites all of it or nothing.
--
-- The target is an existing group or a new one created here. The merged groups
-- are deleted. Nothing is sent: tags change in place, and automations fire
-- only from sign-ups, purchases and form answers, never from this.
--
-- The Launchify sync settings are rewritten by the server action that calls
-- this; they need the same slug rules as the sync itself.
--
-- Service-role only; the admin server action is the sole caller.

-- Swaps every source key for the target, drops duplicates, keeps the order.
create or replace function public.merge_segment_keys(
  p_keys text[],
  p_sources text[],
  p_target text
)
returns text[]
language sql
immutable
set search_path = public
as $$
  select case
    when p_keys is null then null
    when not (p_keys && p_sources) then p_keys
    else coalesce(
      (
        select array_agg(k order by first_pos)
        from (
          select case when x = any(p_sources) then p_target else x end as k,
                 min(pos) as first_pos
          from unnest(p_keys) with ordinality as u(x, pos)
          group by 1
        ) s
      ),
      '{}'::text[]
    )
  end;
$$;

-- Same for a JSON array of keys (form settings, campaign drafts).
create or replace function public.merge_segment_keys_json(
  p_keys jsonb,
  p_sources text[],
  p_target text
)
returns jsonb
language sql
immutable
set search_path = public
as $$
  select case
    when p_keys is null or jsonb_typeof(p_keys) <> 'array' then p_keys
    else to_jsonb(public.merge_segment_keys(
      array(select jsonb_array_elements_text(p_keys)),
      p_sources,
      p_target
    ))
  end;
$$;

create or replace function public.merge_segments(
  p_sources text[],
  p_target text,
  p_target_name text default null,
  p_target_group_id uuid default null
)
returns jsonb
language plpgsql
set search_path = public
as $$
declare
  v_target text := btrim(coalesce(p_target, ''));
  v_name text := nullif(btrim(coalesce(p_target_name, '')), '');
  v_sources text[];
  v_missing text[];
  v_created boolean := false;
  v_moved jsonb := '{}'::jsonb;
  v_count integer;
begin
  if v_target = '' or v_target = 'all' then
    raise exception 'invalid_target' using errcode = '22023';
  end if;

  select coalesce(array_agg(distinct k), '{}')
  into v_sources
  from (select btrim(s) as k from unnest(coalesce(p_sources, '{}')) as s) x
  where k <> '' and k <> v_target;

  if cardinality(v_sources) = 0 then
    raise exception 'no_sources' using errcode = '22023';
  end if;
  if v_sources && array['all', 'en'] then
    raise exception 'protected_source' using errcode = '22023';
  end if;

  -- Locks the groups so a second merge of the same ones waits for this one.
  perform 1 from segments where key = any(v_sources) or key = v_target for update;

  select coalesce(array_agg(k), '{}')
  into v_missing
  from unnest(v_sources) as k
  where not exists (select 1 from segments s where s.key = k);
  if cardinality(v_missing) > 0 then
    raise exception 'source_not_found: %', array_to_string(v_missing, ', ')
      using errcode = 'P0002';
  end if;

  if exists (select 1 from segments where key = v_target) then
    if v_name is not null then
      update segments set name = v_name where key = v_target;
    end if;
  else
    if v_name is null then
      raise exception 'target_name_required' using errcode = '22023';
    end if;
    insert into segments (key, name, description, group_id)
    values (
      v_target,
      v_name,
      'Обединени: ' || (
        select string_agg(name, ', ' order by name)
        from segments where key = any(v_sources)
      ),
      coalesce(
        p_target_group_id,
        (select group_id from segments
         where key = any(v_sources) and group_id is not null
         order by created_at limit 1)
      )
    );
    v_created := true;
  end if;

  update subscribers
  set tags = merge_segment_keys(tags, v_sources, v_target)
  where tags && v_sources;
  get diagnostics v_count = row_count;
  v_moved := v_moved || jsonb_build_object('subscribers', v_count);

  update automations
  set segment_keys = merge_segment_keys(segment_keys, v_sources, v_target),
      exclude_segment_keys = merge_segment_keys(exclude_segment_keys, v_sources, v_target)
  where segment_keys && v_sources or exclude_segment_keys && v_sources;
  get diagnostics v_count = row_count;
  v_moved := v_moved || jsonb_build_object('automations', v_count);

  update email_campaigns
  set target_tags = merge_segment_keys(target_tags, v_sources, v_target),
      segment_tag = case when segment_tag = any(v_sources) then v_target else segment_tag end,
      draft_state = case
        when jsonb_typeof(draft_state -> 'audience') = 'object' then
          -- Only the fields that are there and hold keys are replaced.
          jsonb_set(draft_state, '{audience}',
            (draft_state -> 'audience')
            || jsonb_strip_nulls(jsonb_build_object(
                 'segment_key',
                 case when draft_state -> 'audience' ->> 'segment_key' = any(v_sources)
                      then to_jsonb(v_target) end,
                 'tags', merge_segment_keys_json(draft_state -> 'audience' -> 'tags', v_sources, v_target),
                 'segment_keys', merge_segment_keys_json(draft_state -> 'audience' -> 'segment_keys', v_sources, v_target),
                 'exclude_segment_keys', merge_segment_keys_json(draft_state -> 'audience' -> 'exclude_segment_keys', v_sources, v_target)
               )))
        else draft_state
      end
  where target_tags && v_sources
     or segment_tag = any(v_sources)
     or (
       jsonb_typeof(draft_state -> 'audience') = 'object'
       and (
         draft_state -> 'audience' ->> 'segment_key' = any(v_sources)
         or exists (
           select 1
           from jsonb_array_elements_text(
             case when jsonb_typeof(draft_state -> 'audience' -> 'tags') = 'array'
                  then draft_state -> 'audience' -> 'tags' else '[]'::jsonb end
             || case when jsonb_typeof(draft_state -> 'audience' -> 'segment_keys') = 'array'
                     then draft_state -> 'audience' -> 'segment_keys' else '[]'::jsonb end
             || case when jsonb_typeof(draft_state -> 'audience' -> 'exclude_segment_keys') = 'array'
                     then draft_state -> 'audience' -> 'exclude_segment_keys' else '[]'::jsonb end
           ) as k
           where k = any(v_sources)
         )
       )
     );
  get diagnostics v_count = row_count;
  v_moved := v_moved || jsonb_build_object('email_campaigns', v_count);

  update sms_campaigns
  set target_tags = merge_segment_keys(target_tags, v_sources, v_target),
      segment_tag = case when segment_tag = any(v_sources) then v_target else segment_tag end
  where target_tags && v_sources or segment_tag = any(v_sources);
  get diagnostics v_count = row_count;
  v_moved := v_moved || jsonb_build_object('sms_campaigns', v_count);

  update popup_config
  set segment_tag = v_target
  where segment_tag = any(v_sources);

  update site_black_friday
  set purchase_segment_key = v_target
  where purchase_segment_key = any(v_sources);

  update site_guides
  set purchase_tags = merge_segment_keys(purchase_tags, v_sources, v_target)
  where purchase_tags && v_sources;

  update site_products
  set purchase_tags = merge_segment_keys(purchase_tags, v_sources, v_target),
      audience_tags = merge_segment_keys(audience_tags, v_sources, v_target)
  where purchase_tags && v_sources or audience_tags && v_sources;
  get diagnostics v_count = row_count;
  v_moved := v_moved || jsonb_build_object('products', v_count);

  update site_program_cards
  set purchase_tags = merge_segment_keys(purchase_tags, v_sources, v_target)
  where purchase_tags && v_sources;

  -- Forms: the group each answer adds, and the groups every submission gets.
  update form_templates t
  set fields = (
        select coalesce(jsonb_agg(
          case
            when jsonb_typeof(f -> 'options') = 'array' then
              jsonb_set(f, '{options}', (
                select coalesce(jsonb_agg(
                  case when o ->> 'segment_key' = any(v_sources)
                       then jsonb_set(o, '{segment_key}', to_jsonb(v_target))
                       else o end
                  order by oi
                ), '[]'::jsonb)
                from jsonb_array_elements(f -> 'options') with ordinality as oo(o, oi)
              ))
            else f
          end
          order by fi
        ), '[]'::jsonb)
        from jsonb_array_elements(t.fields) with ordinality as ff(f, fi)
      ),
      settings = case
        when t.settings ->> 'tag_on_submit' = any(v_sources)
          then jsonb_set(t.settings, '{tag_on_submit}', to_jsonb(v_target))
        else t.settings
      end
      || case
        when jsonb_typeof(t.settings -> 'tags_on_submit') = 'array'
          then jsonb_build_object(
            'tags_on_submit',
            merge_segment_keys_json(t.settings -> 'tags_on_submit', v_sources, v_target)
          )
        else '{}'::jsonb
      end
  where jsonb_typeof(t.fields) = 'array'
    and (
      exists (
        select 1
        from jsonb_array_elements(t.fields) as f,
             jsonb_array_elements(
               case when jsonb_typeof(f -> 'options') = 'array' then f -> 'options' else '[]'::jsonb end
             ) as o
        where o ->> 'segment_key' = any(v_sources)
      )
      or t.settings ->> 'tag_on_submit' = any(v_sources)
      or exists (
        select 1
        from jsonb_array_elements_text(
          case when jsonb_typeof(t.settings -> 'tags_on_submit') = 'array'
               then t.settings -> 'tags_on_submit' else '[]'::jsonb end
        ) as k
        where k = any(v_sources)
      )
    );
  get diagnostics v_count = row_count;
  v_moved := v_moved || jsonb_build_object('forms', v_count);

  delete from segments where key = any(v_sources);

  return jsonb_build_object(
    'target', v_target,
    'created', v_created,
    'merged', to_jsonb(v_sources),
    'moved', v_moved
  );
end;
$$;

-- Supabase grants new functions to anon/authenticated by default.
revoke all on function public.merge_segment_keys(text[], text[], text) from public, anon, authenticated;
revoke all on function public.merge_segment_keys_json(jsonb, text[], text) from public, anon, authenticated;
revoke all on function public.merge_segments(text[], text, text, uuid) from public, anon, authenticated;
grant execute on function public.merge_segment_keys(text[], text[], text) to service_role;
grant execute on function public.merge_segment_keys_json(jsonb, text[], text) to service_role;
grant execute on function public.merge_segments(text[], text, text, uuid) to service_role;

notify pgrst, 'reload schema';
