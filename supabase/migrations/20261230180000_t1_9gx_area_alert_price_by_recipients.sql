-- T1.9GX: an area alert is priced by how many people get it (decided 30.12.2026), not by the size of
-- the area: under 100 people 149 kr, 100-499 299 kr, 500 or more (at most 1 500) 499 kr.
-- The three store products stay the same. Historic cases keep their nine products and prices.
-- Repeatable: fixed values.
update public.product_catalog c
   set base_price_ore = v.price, name_no = v.name_no, name_en = v.name_en, active = true
  from (values
    ('GEO_ALERT_TIER_1', 14900, 'Områdevarsel, under 100 personer', 'Area alert, under 100 people'),
    ('GEO_ALERT_TIER_2', 29900, 'Områdevarsel, 100–500 personer', 'Area alert, 100–500 people'),
    ('GEO_ALERT_TIER_3', 49900, 'Områdevarsel, over 500 personer', 'Area alert, over 500 people')
  ) as v(code, price, name_no, name_en)
 where c.code = v.code;
