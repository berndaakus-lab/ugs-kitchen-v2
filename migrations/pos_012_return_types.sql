-- ═══════════════════════════════════════════════════════════════
-- POS — return types. Run after pos_011. Safe to re-run.
--
--   good   the stock is fine: it is ADDED to the receiver's stock when they confirm.
--   spoilt spoilt / waste: it leaves the sender and is RECORDED (on the return,
--          and as waste in the sender's history and reports), but is NOT added
--          to the receiver's stock.
--
-- DEPLOY ORDER: run this file FIRST, then merge the code.
-- ═══════════════════════════════════════════════════════════════

alter table inv_dispatches add column if not exists return_type text;
alter table inv_dispatches drop constraint if exists inv_dispatches_return_type_check;
alter table inv_dispatches add constraint inv_dispatches_return_type_check check (return_type is null or return_type in ('good', 'spoilt'));

alter table inv_movements drop constraint if exists inv_movements_kind_check;
alter table inv_movements add constraint inv_movements_kind_check check (kind in (
  'receive','sale','sale_void','online_sale','online_cancel','count_adjust','waste','manual',
  'purchase','send','produce_use','produce_make','return_out','return_in','return_waste'));

drop function if exists inv_return_branch(uuid, jsonb, uuid, text);
drop function if exists inv_return(uuid, uuid, jsonb, uuid, text);

create or replace function inv_return(p_from uuid, p_to uuid, p_lines jsonb, p_staff uuid, p_reason text, p_type text default 'good')
returns uuid language plpgsql as $$
declare v_id uuid; l record; v_have numeric; v_type text := case when p_type = 'spoilt' then 'spoilt' else 'good' end;
begin
  if nullif(trim(coalesce(p_reason, '')), '') is null then raise exception 'REASON_REQUIRED'; end if;
  if not inv_step_allowed(p_to, p_from) then raise exception 'RETURN_NOT_ALLOWED'; end if;
  if not exists (select 1 from jsonb_array_elements(coalesce(p_lines, '[]')) x where (x->>'qty')::numeric > 0) then
    raise exception 'NOTHING_TO_SEND';
  end if;

  insert into inv_dispatches (from_location, to_location, sent_by, note, kind, reason, return_type)
  values (p_from, p_to, p_staff, trim(p_reason), 'return', trim(p_reason), v_type) returning id into v_id;
  insert into inv_dispatch_lines (dispatch_id, stock_item_id, qty_sent)
  select v_id, (x->>'stock_item_id')::uuid, sum((x->>'qty')::numeric)
  from jsonb_array_elements(p_lines) x where (x->>'qty')::numeric > 0 group by 2;

  for l in select * from inv_dispatch_lines where dispatch_id = v_id loop
    select coalesce((select on_hand from inv_balances where location_id = p_from and stock_item_id = l.stock_item_id), 0) into v_have;
    if l.qty_sent > v_have then raise exception 'NOT_ENOUGH_STOCK'; end if;
    perform inv_move(p_from, l.stock_item_id, -l.qty_sent,
                     case when v_type = 'spoilt' then 'return_waste' else 'return_out' end,
                     'dispatch', v_id::text, p_staff, trim(p_reason));
  end loop;
  return v_id;
end $$;

create or replace function inv_return_branch(p_branch uuid, p_lines jsonb, p_staff uuid, p_reason text, p_type text default 'good')
returns uuid language plpgsql as $$
declare v_from uuid := inv_branch_location(p_branch); v_to uuid;
begin
  select supplied_by into v_to from inv_locations where id = v_from;
  if v_to is null then raise exception 'RETURN_NOT_ALLOWED'; end if;
  return inv_return(v_from, v_to, p_lines, p_staff, p_reason, p_type);
end $$;

-- Confirming: a good return adds stock at the receiver; a spoilt one is only
-- recorded (quantities received are kept on the return, stock is not changed).
create or replace function inv_receive_at(p_dispatch uuid, p_location uuid, p_lines jsonb, p_staff uuid)
returns text language plpgsql as $$
declare v_status text; v_kind text; v_rtype text; v_short boolean; l record; v_got numeric;
begin
  select status, kind, return_type into v_status, v_kind, v_rtype
  from inv_dispatches where id = p_dispatch and to_location = p_location for update;
  if not found then raise exception 'DISPATCH_NOT_FOUND'; end if;
  if v_status <> 'sent' then raise exception 'ALREADY_RECEIVED'; end if;

  for l in select * from inv_dispatch_lines where dispatch_id = p_dispatch loop
    select coalesce(max((x->>'qty_received')::numeric), l.qty_sent) into v_got
    from jsonb_array_elements(coalesce(p_lines, '[]')) x where (x->>'line_id')::uuid = l.id;
    if v_got < 0 then raise exception 'Invalid quantity'; end if;
    update inv_dispatch_lines set qty_received = v_got where id = l.id;
    if not (v_kind = 'return' and v_rtype = 'spoilt') then
      perform inv_move(p_location, l.stock_item_id, v_got,
                       case when v_kind = 'return' then 'return_in' else 'receive' end,
                       'dispatch', p_dispatch::text, p_staff);
    end if;
  end loop;

  select bool_or(qty_received < qty_sent) into v_short from inv_dispatch_lines where dispatch_id = p_dispatch;
  update inv_dispatches
  set status = case when v_short then 'received_short' else 'received' end, received_by = p_staff, received_at = now()
  where id = p_dispatch
  returning status into v_status;
  return v_status;
end $$;

insert into pos_applied (key) values ('pos_012_return_types') on conflict do nothing;
