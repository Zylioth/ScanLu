-- -----------------------------------------------------------------------------
-- 0004: the per-person drink allowance restarts each day
--
-- Run once in the Supabase SQL editor, after 0001. Safe to run twice.
--
-- max_cups_per_person used to count every order a browser had ever placed for
-- the event, so a guest who used their allowance on Saturday was still told
-- "maximum reached" on Sunday. It now counts only today's orders (Brunei
-- calendar day, the same day the hourly and daily caps use).
--
-- Only two functions change, and only the per-person cup count in each:
--   place_order        enforces the limit
--   get_public_status  tells the guest how many drinks they have left
-- Both are copied from 0001 apart from that query. Grants carry over because
-- the signatures are the same.
-- -----------------------------------------------------------------------------

create or replace function public.place_order(payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $fn$
declare
  v_now          timestamptz := clock_timestamp();
  v_uid          uuid := auth.uid();
  v_event_id     uuid;
  v_event        public.events%rowtype;
  v_item         public.menu_items%rowtype;
  v_ing          public.ingredients%rowtype;
  v_mod          record;
  v_recipe       record;
  v_stock        record;
  v_line         jsonb;
  v_opt          jsonb;
  v_items        jsonb;
  v_lines        jsonb := '[]'::jsonb;
  v_mods         jsonb;
  v_needs        jsonb := '{}'::jsonb;
  v_source       public.order_source;
  v_override     boolean;
  v_name         text;
  v_day          date;
  v_cups         int := 0;
  v_qty          int;
  v_option_id    uuid;
  v_unit_price   numeric(10,2);
  v_line_total   numeric(10,2);
  v_total        numeric(10,2) := 0;
  v_need         numeric(12,3);
  v_short        text[] := '{}';
  v_order_number int;
  v_display      text;
  v_status       public.order_status;
  v_pay_method   public.payment_method;
  v_pay_status   public.payment_status;
  v_order_id     uuid;
  v_queue        int := 0;
  v_used_hour    int := 0;
  v_used_day     int := 0;
  v_used_item    int;
  v_my_cups      int := 0;
  v_my_active    int := 0;
  v_overflow     int;
  v_retry        int;
  v_last         timestamptz;
  v_cart_prep    int := 0;
  v_prep         int;
  v_ready_at     timestamptz;
begin
  -- 1. Resolve the active event, then lock the event before reading anything
  --    that depends on it. Reading the row after the lock means a concurrent
  --    "close orders" cannot slip in between the check and the insert.
  v_event_id := public.active_event_id();
  if v_event_id is null then
    raise exception 'ORDERS_CLOSED';
  end if;

  perform pg_advisory_xact_lock(hashtext(v_event_id::text)::bigint);

  select * into v_event from public.events e where e.id = v_event_id;
  if not found then
    raise exception 'ORDERS_CLOSED';
  end if;
  if not v_event.orders_open then
    raise exception 'ORDERS_CLOSED';
  end if;

  -- 2. Who is ordering. source='admin' and override=true skip per-person limits,
  --    which is exactly why they may only be used by a real admin.
  v_source := case
    when lower(coalesce(payload ->> 'source', 'customer')) = 'admin'
      then 'admin'::public.order_source
    else 'customer'::public.order_source
  end;
  v_override := coalesce((payload ->> 'override')::boolean, false);

  if (v_source = 'admin' or v_override) and not public.is_admin() then
    raise exception 'NOT_ALLOWED';
  end if;
  -- A guest order without a session cannot be counted against a person, so the
  -- per-person limits would silently disappear. Anonymous sign-in (what the
  -- adapter does on first use) always provides one.
  if v_source = 'customer' and v_uid is null then
    raise exception 'NOT_ALLOWED';
  end if;

  -- 3. Name. Matches the demo: trimmed, capped at 20 characters, and a walk-in
  --    default when the host turned the name requirement off.
  v_name := left(btrim(coalesce(payload ->> 'customer_name', '')), 20);
  if v_event.require_name and v_name = '' then
    raise exception 'NAME_REQUIRED';
  end if;
  if v_name = '' then
    v_name := 'Walk-in';
  end if;

  -- 4. Cart shape and the per-order cup cap.
  v_items := payload -> 'items';
  if v_items is null
     or jsonb_typeof(v_items) <> 'array'
     or jsonb_array_length(v_items) = 0 then
    raise exception 'CART_EMPTY';
  end if;

  for v_line in select value from jsonb_array_elements(v_items) loop
    v_qty := coalesce((v_line ->> 'qty')::int, 0);
    if v_qty < 1 then
      raise exception 'CART_EMPTY';
    end if;
    v_cups := v_cups + v_qty;
  end loop;

  if v_event.max_cups_per_order is not null and v_cups > v_event.max_cups_per_order then
    raise exception 'MAX_CUPS_PER_ORDER';
  end if;

  v_day := public.event_day(v_now);

  -- Cups sitting in the queue right now (placed, preparing or ready). Needed by
  -- the queue limit and by the wait estimate, so it is read once, before insert.
  select coalesce(sum(oi.qty), 0) into v_queue
  from public.orders o
  join public.order_items oi on oi.order_id = o.id
  where o.event_id = v_event.id
    and o.status in ('placed', 'preparing', 'ready');

  -- 5. Event wide limits. override=true skips these (the host is pouring by hand
  --    at the counter and knows about the rush); source='admin' alone does not.
  if not v_override then
    -- Rolling 60 minute window over every non cancelled order of this event.
    if v_event.max_cups_per_hour is not null then
      select coalesce(sum(oi.qty), 0) into v_used_hour
      from public.orders o
      join public.order_items oi on oi.order_id = o.id
      where o.event_id = v_event.id
        and o.status <> 'cancelled'
        and o.placed_at >= v_now - interval '1 hour';

      if v_used_hour + v_cups > v_event.max_cups_per_hour then
        v_overflow := v_used_hour + v_cups - v_event.max_cups_per_hour;
        v_retry := 3600;
        -- Retry when enough of the oldest cups have aged out of the window: walk
        -- the window oldest first and stop at the order whose cumulative cups
        -- cover the overflow, then report how long until that order expires.
        select (greatest(1, ceil(extract(epoch from (cum.placed_at + interval '1 hour' - v_now)))))::int
          into v_retry
        from (
          select per_order.placed_at,
                 sum(per_order.cups) over (
                   order by per_order.placed_at, per_order.id
                   rows between unbounded preceding and current row
                 ) as running
          from (
            select o.id, o.placed_at, sum(oi.qty)::int as cups
            from public.orders o
            join public.order_items oi on oi.order_id = o.id
            where o.event_id = v_event.id
              and o.status <> 'cancelled'
              and o.placed_at >= v_now - interval '1 hour'
            group by o.id, o.placed_at
          ) per_order
        ) cum
        where cum.running >= v_overflow
        order by cum.running
        limit 1;

        raise exception 'MAX_CUPS_PER_HOUR:retry=%', coalesce(v_retry, 3600);
      end if;
    end if;

    -- Cups since Brunei midnight. Retry is until the next Brunei midnight.
    if v_event.max_cups_per_day is not null then
      select coalesce(sum(oi.qty), 0) into v_used_day
      from public.orders o
      join public.order_items oi on oi.order_id = o.id
      where o.event_id = v_event.id
        and o.status <> 'cancelled'
        and o.placed_at >= (v_day::timestamp at time zone 'Asia/Brunei')
        and o.placed_at <  ((v_day + 1)::timestamp at time zone 'Asia/Brunei');

      if v_used_day + v_cups > v_event.max_cups_per_day then
        v_retry := (greatest(1, ceil(extract(epoch from (
          ((v_day + 1)::timestamp at time zone 'Asia/Brunei') - v_now
        )))))::int;
        raise exception 'MAX_CUPS_PER_DAY:retry=%', v_retry;
      end if;
    end if;

    if v_event.max_queue_cups is not null and v_queue + v_cups > v_event.max_queue_cups then
      raise exception 'MAX_QUEUE_CUPS:retry=300';
    end if;
  end if;

  -- 6. Per-person limits. Guests only: the host behind the counter is not the
  --    person the queue belongs to.
  if v_source = 'customer' and not v_override then
    select count(*) into v_my_active
    from public.orders o
    where o.event_id = v_event.id
      and o.customer_id = v_uid
      and o.status in ('placed', 'preparing', 'ready');

    if v_event.max_active_orders_per_person is not null
       and v_my_active >= v_event.max_active_orders_per_person then
      raise exception 'MAX_ACTIVE_ORDERS_PER_PERSON:retry=120';
    end if;

    -- Today's cups only. The allowance restarts at Brunei midnight, so a guest
    -- who used theirs yesterday can order again today.
    select coalesce(sum(oi.qty), 0) into v_my_cups
    from public.orders o
    join public.order_items oi on oi.order_id = o.id
    where o.event_id = v_event.id
      and o.customer_id = v_uid
      and o.order_day = v_day
      and o.status <> 'cancelled';

    if v_event.max_cups_per_person is not null
       and v_my_cups + v_cups > v_event.max_cups_per_person then
      raise exception 'MAX_CUPS_PER_PERSON';
    end if;

    if coalesce(v_event.per_person_cooldown_seconds, 0) > 0 then
      select max(o.placed_at) into v_last
      from public.orders o
      where o.event_id = v_event.id
        and o.customer_id = v_uid
        and o.status <> 'cancelled';

      if v_last is not null then
        v_retry := (ceil(extract(epoch from (
          v_last + make_interval(secs => v_event.per_person_cooldown_seconds) - v_now
        ))))::int;
        if v_retry > 0 then
          raise exception 'PER_PERSON_COOLDOWN:retry=%', v_retry;
        end if;
      end if;
    end if;
  end if;

  -- 7. Resolve every line: availability, item hourly cap, modifier snapshots,
  --    price and the ingredient needs. Nothing is written yet.
  for v_line in select value from jsonb_array_elements(v_items) loop
    select * into v_item
    from public.menu_items mi
    where mi.id = (v_line ->> 'menu_item_id')::uuid;

    if not found or not v_item.is_active or v_item.is_sold_out_manual then
      raise exception 'ITEM_UNAVAILABLE';
    end if;

    v_qty := (v_line ->> 'qty')::int;

    -- Per item rolling hour cap (the tray of 20 croissants problem).
    if v_item.hourly_cap is not null and not v_override then
      select coalesce(sum(oi.qty), 0) into v_used_item
      from public.orders o
      join public.order_items oi on oi.order_id = o.id
      where o.event_id = v_event.id
        and o.status <> 'cancelled'
        and o.placed_at >= v_now - interval '1 hour'
        and oi.menu_item_id = v_item.id;

      if v_used_item + v_qty > v_item.hourly_cap then
        raise exception 'ITEM_HOURLY_CAP:retry=1200';
      end if;
    end if;

    v_unit_price := v_item.price;
    v_mods := '[]'::jsonb;

    if v_line ? 'modifier_option_ids'
       and jsonb_typeof(v_line -> 'modifier_option_ids') = 'array' then
      for v_opt in
        select value from jsonb_array_elements(v_line -> 'modifier_option_ids')
      loop
        -- Unknown or malformed option ids are ignored, exactly like the demo.
        if jsonb_typeof(v_opt) <> 'string' then
          continue;
        end if;
        v_option_id := (v_opt #>> '{}')::uuid;

        select mo.id, mo.name_en, mo.name_ms, mo.price_delta,
               mo.ingredient_id, mo.ingredient_qty,
               mg.name_en as group_en, mg.name_ms as group_ms
          into v_mod
        from public.modifier_options mo
        join public.modifier_groups mg on mg.id = mo.group_id
        where mo.id = v_option_id;

        if not found then
          continue;
        end if;

        v_unit_price := v_unit_price + v_mod.price_delta;
        v_mods := v_mods || jsonb_build_object(
          'group_en', v_mod.group_en,
          'group_ms', v_mod.group_ms,
          'option_en', v_mod.name_en,
          'option_ms', v_mod.name_ms,
          'price_delta', v_mod.price_delta
        );

        if v_mod.ingredient_id is not null and coalesce(v_mod.ingredient_qty, 0) > 0 then
          v_need := round(v_mod.ingredient_qty * v_qty, 3);
          v_needs := jsonb_set(
            v_needs,
            array[v_mod.ingredient_id::text],
            to_jsonb(coalesce((v_needs ->> (v_mod.ingredient_id::text))::numeric, 0) + v_need)
          );
        end if;
      end loop;
    end if;

    for v_recipe in
      select r.ingredient_id, r.qty from public.recipes r where r.menu_item_id = v_item.id
    loop
      v_need := round(v_recipe.qty * v_qty, 3);
      v_needs := jsonb_set(
        v_needs,
        array[v_recipe.ingredient_id::text],
        to_jsonb(coalesce((v_needs ->> (v_recipe.ingredient_id::text))::numeric, 0) + v_need)
      );
    end loop;

    v_unit_price := round(v_unit_price, 2);
    v_line_total := round(v_unit_price * v_qty, 2);
    v_total := v_total + v_line_total;
    v_cart_prep := greatest(v_cart_prep, coalesce(v_item.prep_seconds, 120));

    v_lines := v_lines || jsonb_build_object(
      'menu_item_id', v_item.id,
      'name_en', v_item.name_en,
      'name_ms', v_item.name_ms,
      'unit_price', v_unit_price,
      'qty', v_qty,
      'modifiers', v_mods,
      'line_total', v_line_total
    );
  end loop;

  -- 8. Lock the ingredient rows and refuse before writing anything. Locking in
  --    ingredient id order means two carts with the same two ingredients always
  --    take the locks in the same order and cannot deadlock.
  for v_stock in
    select (e.key)::uuid as ingredient_id, (e.value)::numeric as need
    from jsonb_each_text(v_needs) as e
    order by (e.key)::uuid
  loop
    select * into v_ing
    from public.ingredients i
    where i.id = v_stock.ingredient_id
    for update;

    if not found then
      continue;
    end if;

    if v_ing.stock_qty < v_stock.need then
      if not (v_ing.name = any (v_short)) then
        v_short := v_short || v_ing.name;
      end if;
    end if;
  end loop;

  if coalesce(array_length(v_short, 1), 0) > 0 then
    -- The client shows everything after the colon to the guest.
    raise exception 'OUT_OF_STOCK:%', array_to_string(v_short, ', ');
  end if;

  -- 9. Payment, status, number and wait estimate.
  if v_event.free_mode then
    v_pay_method := 'free';
    v_pay_status := 'free';
  else
    v_pay_method := case
      when payload ->> 'payment_method' in ('cash', 'transfer', 'free')
        then (payload ->> 'payment_method')::public.payment_method
      else v_event.default_payment_method
    end;
    v_pay_status := 'unpaid';
  end if;

  v_status := case
    when v_event.auto_accept then 'preparing'::public.order_status
    else 'placed'::public.order_status
  end;

  -- Counter allocation. The advisory lock held above makes this insert the only
  -- writer for (event, day), so no row can be lost to a race.
  insert into public.event_counters as ec (event_id, day, last_number)
  values (v_event.id, v_day, 1)
  on conflict (event_id, day) do update set last_number = ec.last_number + 1
  returning ec.last_number into v_order_number;

  -- A-001 .. A-999, then B-001. Same rule as displayNumberFor() in format.ts.
  v_display := chr(65 + ((v_order_number - 1) / 999))
               || '-' || lpad((((v_order_number - 1) % 999) + 1)::text, 3, '0');

  -- Wait estimate: cups queued ahead plus this cart, times the slowest drink in
  -- the cart. Rough by design, the host can always call it by hand.
  v_prep := case when v_cart_prep > 0 then v_cart_prep else 120 end;
  v_ready_at := v_now + make_interval(secs => ((v_queue + v_cups) * v_prep)::double precision);

  insert into public.orders (
    event_id, order_day, order_number, display_number, customer_id, customer_name,
    source, status, payment_method, payment_status, total, note,
    placed_at, preparing_at, estimated_ready_at
  ) values (
    v_event.id, v_day, v_order_number, v_display, v_uid, v_name,
    v_source, v_status, v_pay_method, v_pay_status, round(v_total, 2),
    left(nullif(btrim(coalesce(payload ->> 'note', '')), ''), 140),
    v_now,
    case when v_status = 'preparing' then v_now else null end,
    v_ready_at
  )
  returning id into v_order_id;

  insert into public.order_items (
    order_id, menu_item_id, name_snapshot, name_snapshot_ms,
    unit_price_snapshot, qty, modifiers, line_total
  )
  select
    v_order_id,
    (l ->> 'menu_item_id')::uuid,
    l ->> 'name_en',
    l ->> 'name_ms',
    (l ->> 'unit_price')::numeric,
    (l ->> 'qty')::int,
    coalesce(l -> 'modifiers', '[]'::jsonb),
    (l ->> 'line_total')::numeric
  from jsonb_array_elements(v_lines) as l;

  -- 10. Deduct stock and leave an audit row per ingredient. The rows are already
  --     locked by step 8, so this is a plain update.
  for v_stock in
    select (e.key)::uuid as ingredient_id, (e.value)::numeric as need
    from jsonb_each_text(v_needs) as e
    order by (e.key)::uuid
  loop
    update public.ingredients i
       set stock_qty = round(i.stock_qty - v_stock.need, 3)
     where i.id = v_stock.ingredient_id;

    if found then
      insert into public.inventory_movements (ingredient_id, delta, reason, order_id, created_by)
      values (v_stock.ingredient_id, -v_stock.need, 'order', v_order_id, v_uid);
    end if;
  end loop;

  return jsonb_build_object(
    'order_id', v_order_id,
    'display_number', v_display,
    'estimated_ready_at', v_ready_at
  );
end $fn$;

create or replace function public.get_public_status()
returns jsonb
language plpgsql
security definer
set search_path = public
as $fn$
declare
  v_event            public.events%rowtype;
  v_uid              uuid := auth.uid();
  v_now              timestamptz := clock_timestamp();
  v_queue            int := 0;
  v_hour             int := 0;
  v_my_cups          int := 0;
  v_person_remaining int;
  v_cooldown         int := 0;
  v_last             timestamptz;
  v_avg_prep         int := 120;
begin
  select * into v_event
  from public.events e
  where e.is_active
  order by e.created_at
  limit 1;

  -- No active event yet. Answer with a closed shop instead of an error so the
  -- guest page can render something sensible during setup.
  if not found then
    return jsonb_build_object(
      'event_name', '', 'host_name', '', 'orders_open', false, 'banner', null,
      'queue_cups', 0, 'cups_this_hour', 0, 'max_cups_per_hour', null,
      'wait_minutes', 0, 'free_mode', false, 'max_cups_per_order', 2,
      'require_name', true, 'currency', 'BND',
      'person_remaining', null, 'cooldown_remaining_seconds', 0
    );
  end if;

  select coalesce(sum(oi.qty), 0) into v_queue
  from public.orders o
  join public.order_items oi on oi.order_id = o.id
  where o.event_id = v_event.id
    and o.status in ('placed', 'preparing', 'ready');

  select coalesce(sum(oi.qty), 0) into v_hour
  from public.orders o
  join public.order_items oi on oi.order_id = o.id
  where o.event_id = v_event.id
    and o.status <> 'cancelled'
    and o.placed_at >= v_now - interval '1 hour';

  -- Average prep time of the live menu drives the rough wait estimate.
  select coalesce(round(avg(mi.prep_seconds)), 120)::int into v_avg_prep
  from public.menu_items mi
  where mi.is_active;

  if v_uid is not null then
    -- Today's cups only, to match place_order.
    select coalesce(sum(oi.qty), 0) into v_my_cups
    from public.orders o
    join public.order_items oi on oi.order_id = o.id
    where o.event_id = v_event.id
      and o.customer_id = v_uid
      and o.order_day = public.event_day(v_now)
      and o.status <> 'cancelled';

    if coalesce(v_event.per_person_cooldown_seconds, 0) > 0 then
      select max(o.placed_at) into v_last
      from public.orders o
      where o.event_id = v_event.id
        and o.customer_id = v_uid
        and o.status <> 'cancelled';

      if v_last is not null then
        v_cooldown := (greatest(0, ceil(extract(epoch from (
          v_last + make_interval(secs => v_event.per_person_cooldown_seconds) - v_now
        )))))::int;
      end if;
    end if;
  end if;

  v_person_remaining := case
    when v_event.max_cups_per_person is null then null
    else greatest(0, v_event.max_cups_per_person - v_my_cups)
  end;

  return jsonb_build_object(
    'event_name', v_event.event_name,
    'host_name', v_event.host_name,
    'orders_open', v_event.orders_open,
    'banner', v_event.message_banner,
    'queue_cups', v_queue,
    'cups_this_hour', v_hour,
    'max_cups_per_hour', v_event.max_cups_per_hour,
    'wait_minutes', (greatest(0, ceil((v_queue * v_avg_prep)::numeric / 60)))::int,
    'free_mode', v_event.free_mode,
    'max_cups_per_order', v_event.max_cups_per_order,
    'require_name', v_event.require_name,
    'currency', v_event.currency,
    'person_remaining', v_person_remaining,
    'cooldown_remaining_seconds', v_cooldown
  );
end $fn$;

-- Same grants as 0001, repeated so this file stands on its own.
revoke all on function public.place_order(jsonb) from public;
grant execute on function public.place_order(jsonb) to anon, authenticated;

revoke all on function public.get_public_status() from public;
grant execute on function public.get_public_status() to anon, authenticated;
