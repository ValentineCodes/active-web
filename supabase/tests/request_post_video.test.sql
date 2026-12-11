-- Post video columns and RPC validation.

begin;

create extension if not exists pgtap with schema extensions;

select no_plan();

select has_column('public', 'requests', 'video_path', 'requests.video_path exists');
select has_column('public', 'requests', 'video_duration_ms', 'requests.video_duration_ms exists');

select throws_ok(
  $$SELECT public.assert_post_video_input(
    'f1111111-1111-1111-1111-111111111111'::uuid,
  'f1111111-1111-1111-1111-111111111111/drafts/x/video.mp4',
    NULL,
    15000
  )$$,
  '22023',
  NULL,
  'rejects video duration over 10 seconds'
);

select throws_ok(
  $$SELECT public.assert_post_video_input(
    'f1111111-1111-1111-1111-111111111111'::uuid,
    NULL,
    'f1111111-1111-1111-1111-111111111111/drafts/x/poster.jpg',
    5000
  )$$,
  '22023',
  NULL,
  'rejects poster without video path'
);

select * from finish();

rollback;