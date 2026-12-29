-- Pin the schema these functions look in
alter function public.get_scholarship_progress(uuid) set search_path = public, pg_temp;
alter function public.update_donor_impact(text) set search_path = public, pg_temp;
alter function public.update_updated_at_column() set search_path = '';
