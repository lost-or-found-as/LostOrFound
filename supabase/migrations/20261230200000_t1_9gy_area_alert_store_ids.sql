-- T1.9GY: the store ids of the area alert named the size (1km, 3km, large), but the price follows the
-- number of recipients since T1.9GX. New ids before the products are created in the stores (an id
-- can never be changed or reused there), numbered like lof_visible_nearby_1-3. Repeatable.
update public.product_catalog c
   set apple_product_id = v.store_id, google_product_id = v.store_id, updated_at = now()
  from (values
    ('GEO_ALERT_TIER_1', 'lof_area_alert_1'),
    ('GEO_ALERT_TIER_2', 'lof_area_alert_2'),
    ('GEO_ALERT_TIER_3', 'lof_area_alert_3')
  ) as v(code, store_id)
 where c.code = v.code
   and (c.apple_product_id is distinct from v.store_id or c.google_product_id is distinct from v.store_id);
