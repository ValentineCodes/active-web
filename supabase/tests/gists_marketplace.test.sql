BEGIN;
SELECT plan(2);

SELECT has_function('public', 'create_gist', ARRAY[
  'text',
  'jsonb',
  'text',
  'public.gist_post_feel',
  'double precision',
  'double precision',
  'text',
  'text',
  'text',
  'text',
  'integer'
]);

SELECT has_function('public', 'browse_open_gists', ARRAY['integer', 'integer']);

SELECT * FROM finish();
ROLLBACK;