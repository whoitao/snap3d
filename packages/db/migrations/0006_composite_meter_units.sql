-- 组合素材统一按米存储（跨项目类型复用不再换算）。
-- 历史数据由「柜子」（appliance，厘米）导出写入，单位是厘米，需整体除以 100。
update asset_presets as a
set geometry = jsonb_set(
  a.geometry,
  '{nodes}',
  (
    select jsonb_agg(
      case
        when n->>'type' = 'mesh' then
          jsonb_set(
            jsonb_set(
              n,
              '{transform,position}',
              (
                select jsonb_agg(to_jsonb(round((p #>> '{}')::numeric / 100, 6)) order by p_ord)
                from jsonb_array_elements(n->'transform'->'position') with ordinality as pos(p, p_ord)
              )
            ),
            '{geometry,params}',
            (
              select jsonb_object_agg(
                key,
                case
                  when key in ('width', 'height', 'depth', 'radius', 'radiusTop', 'radiusBottom', 'tube', 'length')
                    then to_jsonb(round((value #>> '{}')::numeric / 100, 6))
                  else value
                end
              )
              from jsonb_each(n->'geometry'->'params')
            )
          )
        else n
      end
      order by ord
    )
    from jsonb_array_elements(a.geometry->'nodes') with ordinality as t(n, ord)
  )
)
where a.geometry->>'kind' = 'composite';
