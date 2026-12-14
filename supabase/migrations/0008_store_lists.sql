-- Store-specific shopping lists.
-- preferred_store: the grocery chain the user shops at (see src/lib/stores/profiles.ts); null = any store.
-- store_matches: AI product matches per chain for a week's list, reused until the list changes:
--   { "<store>": { "hash": "...", "items": [...], "at": "..." } }
alter table user_preferences add column preferred_store text;
alter table grocery_lists add column store_matches jsonb not null default '{}';
