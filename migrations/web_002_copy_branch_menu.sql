-- Copy one branch's menu (categories + dishes: text, prices, photos, order,
-- availability, prep time) to another branch.
--
-- 1. Run this whole file once in the Supabase SQL Editor.
-- 2. Find the branch ids:   select id, name from branches order by sort_order;
-- 3. Copy (FROM first, TO second):
--      select * from copy_branch_menu('FROM-BRANCH-ID', 'TO-BRANCH-ID');
--
-- Safe to run again: categories and dishes the target already has (same name)
-- are left as they are; only missing ones are added. Nothing is deleted.
--
-- Stock links are NOT copied unless you add `true` as a third value. A linked
-- dish with no stock received at the branch shows as sold out, so only do that
-- if the new branch is ready to receive stock:
--      select * from copy_branch_menu('FROM-BRANCH-ID', 'TO-BRANCH-ID', true);

create or replace function copy_branch_menu(p_from uuid, p_to uuid, p_stock_links boolean default false)
returns table (categories_added int, dishes_added int, stock_links_added int)
language plpgsql as $$
declare
  c record; m record;
  v_cat uuid; v_item uuid;
  n_cats int := 0; n_items int := 0; n_links int := 0; n int;
begin
  if p_from = p_to then raise exception 'FROM and TO are the same branch'; end if;
  if not exists (select 1 from branches where id = p_from) then raise exception 'FROM branch not found'; end if;
  if not exists (select 1 from branches where id = p_to)   then raise exception 'TO branch not found';   end if;

  -- Categories (every column is carried over).
  for c in select * from categories where branch_id = p_from order by sort_order loop
    if not exists (select 1 from categories t
                   where t.branch_id = p_to and lower(trim(t.name)) = lower(trim(c.name))) then
      insert into categories
      select * from jsonb_populate_record(null::categories,
        to_jsonb(c) || jsonb_build_object('id', gen_random_uuid(), 'branch_id', p_to, 'created_at', now()));
      n_cats := n_cats + 1;
    end if;
  end loop;

  -- Dishes, each placed in the target's category of the same name.
  for m in select mi.*, cat.name as category_name
           from menu_items mi left join categories cat on cat.id = mi.category_id
           where mi.branch_id = p_from order by mi.sort_order loop
    v_cat := null;
    if m.category_name is not null then
      select id into v_cat from categories
      where branch_id = p_to and lower(trim(name)) = lower(trim(m.category_name))
      order by sort_order limit 1;
    end if;

    select id into v_item from menu_items
    where branch_id = p_to and lower(trim(name)) = lower(trim(m.name))
      and category_id is not distinct from v_cat
    limit 1;

    if v_item is null then
      v_item := gen_random_uuid();
      insert into menu_items
      select * from jsonb_populate_record(null::menu_items,
        (to_jsonb(m) - 'category_name')
        || jsonb_build_object('id', v_item, 'branch_id', p_to, 'category_id', v_cat, 'created_at', now()));
      n_items := n_items + 1;
    end if;

    -- Only for dishes with no stock link yet.
    if p_stock_links and to_regclass('inv_menu_usage') is not null
       and not exists (select 1 from inv_menu_usage where menu_item_id = v_item) then
      insert into inv_menu_usage (menu_item_id, stock_item_id, qty)
      select v_item, u.stock_item_id, u.qty from inv_menu_usage u where u.menu_item_id = m.id;
      get diagnostics n = row_count;
      n_links := n_links + n;
    end if;
  end loop;

  return query select n_cats, n_items, n_links;
end $$;

-- Never callable from the website; SQL Editor and server only.
revoke execute on function copy_branch_menu(uuid, uuid, boolean) from public, anon, authenticated;
grant  execute on function copy_branch_menu(uuid, uuid, boolean) to service_role;
