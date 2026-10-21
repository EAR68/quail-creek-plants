-- Follow-up for a database that already ran the Phase 1 migration.
-- Safe to run more than once.
--
-- Supabase's auto-RLS feature may have created public.rls_auto_enable().
-- When that function is missing, the revoke is skipped.
-- Public readers also lose select on the plant row's created and updated times,
-- the same as a spot. A table-level select grant still covers those columns,
-- so this replaces that grant with the columns the public role may read.

do $$
begin
  if to_regprocedure('public.rls_auto_enable()') is not null then
    revoke execute on function public.rls_auto_enable() from anon, authenticated, public;
  end if;
end
$$;

revoke select on plants from anon, authenticated;
grant select (
  id, common_name, other_names, scientific_name, family, native_status,
  id_confidence, id_notes, bloom_season, wildlife_value, care_notes,
  safety_notes, fun_facts, daily_facts, description, invasive_notes,
  edibility_people, toxicity_people, toxicity_dogs, seasonal_calendar,
  life_cycle, uses_human, uses_wildlife, history, sources, category,
  life_cycle_type, summary, caution, look_closer
) on plants to anon, authenticated;
revoke select (created_at, updated_at) on plants from anon, authenticated;
