-- Rating and bio with each person in project decisions, so tapping a name can open their
-- profile sheet. These are already on the public profile.
create or replace function public._project_person(p_user_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'user_id', p.id,
    'name', coalesce(nullif(btrim(p.display_name), ''), 'Someone'),
    'avatar_path', p.avatar_path,
    'bio', p.bio,
    'rating_average', p.rating_average,
    'rating_count', p.rating_count)
  from public.profiles p where p.id = p_user_id;
$$;
