-- ═══════════════════════════════════════════════════════════════
-- POS — stock categories the owner can add and remove, and where each stock
-- item is kept. Run after pos_013. Safe to re-run.
--
-- DEPLOY ORDER: run this file FIRST, then merge the code.
--
-- • inv_categories: replaces the fixed "What is it?" list. Each category still
--   has one of the three kinds (raw / prepared / cooked), which decides how it
--   is grouped. Removing a category archives it.
-- • inv_stock_items.places: which kinds of place keep the item. An item also
--   still shows anywhere that holds some of it.
-- ═══════════════════════════════════════════════════════════════

create table if not exists inv_categories (
  id        uuid primary key default gen_random_uuid(),
  name      text not null,
  kind      text not null check (kind in ('raw', 'prepared', 'cooked')),
  builtin   boolean not null default false,
  is_active boolean not null default true,
  sort      int not null default 100
);
create unique index if not exists inv_categories_name on inv_categories (lower(name));
alter table inv_categories enable row level security;
revoke all on inv_categories from anon, authenticated;

insert into inv_categories (name, kind, builtin, sort)
select v.name, v.kind, true, v.sort
from (values ('Raw ingredient', 'raw', 10), ('Prepared item', 'prepared', 20), ('Cooked food', 'cooked', 30)) as v(name, kind, sort)
where not exists (select 1 from inv_categories c where c.builtin and c.kind = v.kind);

alter table inv_stock_items add column if not exists category_id uuid references inv_categories(id) on delete set null;
update inv_stock_items i set category_id = c.id
from inv_categories c where i.category_id is null and c.builtin and c.kind = i.kind;

-- The first run only (so a re-run never overwrites what the owner has chosen):
-- cooked food stays at satellite kitchens and branches; other items stay out of
-- the branches unless a dish uses them or a branch has had them.
do $$
begin
  if not exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'inv_stock_items' and column_name = 'places') then
    alter table inv_stock_items add column places text[] not null
      default array['warehouse', 'central', 'satellite', 'branch']
      check (cardinality(places) >= 1 and places <@ array['warehouse', 'central', 'satellite', 'branch']);

    update inv_stock_items set places = array['satellite', 'branch'] where kind = 'cooked';

    update inv_stock_items i set places = array['warehouse', 'central', 'satellite']
    where i.kind <> 'cooked'
      and not exists (select 1 from inv_menu_usage u where u.stock_item_id = i.id)
      and not exists (select 1 from inv_movements m join inv_locations l on l.id = m.location_id
                      where m.stock_item_id = i.id and l.kind = 'branch');
  end if;
end $$;
