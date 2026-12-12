-- ═══════════════════════════════════════════════════════════════
-- POS — return goods to a supplier (from the warehouse), and lock down the
-- return functions. Run after pos_012. Safe to re-run.
--
-- DEPLOY ORDER: run this file FIRST, then merge the code.
--
-- • inv_return_to_supplier: warehouse only. Stock leaves the warehouse now
--   (ledger kind 'supplier_return'). The supplier, a reason, and the credit
--   the supplier owes (optional) are recorded.
-- • Also locks pos_011 / pos_012's functions to the server (same as every other
--   stock function), so they cannot be called with the public website key.
-- ═══════════════════════════════════════════════════════════════

create table if not exists inv_supplier_returns (
  id          uuid primary key default gen_random_uuid(),
  location_id uuid not null references inv_locations(id),
  supplier_id uuid references inv_suppliers(id) on delete set null,
  staff_id    uuid references pos_staff(id) on delete set null,
  reason      text not null,
  credit      numeric(12,2) not null default 0 check (credit >= 0),
  at          timestamptz not null default now()
);
create index if not exists inv_supplier_returns_at on inv_supplier_returns (location_id, at);

create table if not exists inv_supplier_return_lines (
  id            uuid primary key default gen_random_uuid(),
  return_id     uuid not null references inv_supplier_returns(id) on delete cascade,
  stock_item_id uuid not null references inv_stock_items(id),
  qty           numeric(12,2) not null check (qty > 0),
  unit_cost     numeric(12,4) not null default 0
);

alter table inv_supplier_returns      enable row level security;
alter table inv_supplier_return_lines enable row level security;
revoke all on inv_supplier_returns, inv_supplier_return_lines from anon, authenticated;

alter table inv_movements drop constraint if exists inv_movements_kind_check;
alter table inv_movements add constraint inv_movements_kind_check check (kind in (
  'receive','sale','sale_void','online_sale','online_cancel','count_adjust','waste','manual',
  'purchase','send','produce_use','produce_make','return_out','return_in','return_waste','supplier_return'));

-- p_lines: [{stock_item_id, qty}]
create or replace function inv_return_to_supplier(p_location uuid, p_supplier uuid, p_lines jsonb, p_staff uuid, p_reason text, p_credit numeric default 0)
returns uuid language plpgsql as $$
declare v_id uuid; l record; v_have numeric;
begin
  if not exists (select 1 from inv_locations where id = p_location and kind = 'warehouse') then raise exception 'NOT_A_WAREHOUSE'; end if;
  if nullif(trim(coalesce(p_reason, '')), '') is null then raise exception 'REASON_REQUIRED'; end if;
  if not exists (select 1 from jsonb_array_elements(coalesce(p_lines, '[]')) x where (x->>'qty')::numeric > 0) then
    raise exception 'NOTHING_TO_SEND';
  end if;

  insert into inv_supplier_returns (location_id, supplier_id, staff_id, reason, credit)
  values (p_location, p_supplier, p_staff, trim(p_reason), greatest(coalesce(p_credit, 0), 0)) returning id into v_id;
  insert into inv_supplier_return_lines (return_id, stock_item_id, qty, unit_cost)
  select v_id, (x->>'stock_item_id')::uuid, sum((x->>'qty')::numeric),
         coalesce((select unit_cost from inv_stock_items where id = (x->>'stock_item_id')::uuid), 0)
  from jsonb_array_elements(p_lines) x where (x->>'qty')::numeric > 0 group by 2, 4;

  for l in select * from inv_supplier_return_lines where return_id = v_id loop
    select coalesce((select on_hand from inv_balances where location_id = p_location and stock_item_id = l.stock_item_id), 0) into v_have;
    if l.qty > v_have then raise exception 'NOT_ENOUGH_STOCK'; end if;
    perform inv_move(p_location, l.stock_item_id, -l.qty, 'supplier_return', 'supplier_return', v_id::text, p_staff, trim(p_reason));
  end loop;
  return v_id;
end $$;

-- Server only, like every other stock function.
revoke execute on function
  inv_return(uuid, uuid, jsonb, uuid, text, text), inv_return_branch(uuid, jsonb, uuid, text, text),
  inv_return_to_supplier(uuid, uuid, jsonb, uuid, text, numeric)
  from public, anon, authenticated;
grant execute on function
  inv_return(uuid, uuid, jsonb, uuid, text, text), inv_return_branch(uuid, jsonb, uuid, text, text),
  inv_return_to_supplier(uuid, uuid, jsonb, uuid, text, numeric)
  to service_role;

insert into pos_applied (key) values ('pos_013_supplier_returns') on conflict do nothing;
