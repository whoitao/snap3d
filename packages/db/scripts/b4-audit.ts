/** 只读：B4 C4.2/C4.4 数据核对（语言、重复、标签、授权），不写库。 */
import { sql } from 'drizzle-orm'

import { createDatabase } from '../src/client'
import { readDatabaseUrl } from '../src/env'

const LOCALES = 14

async function main() {
  const { db, pool } = createDatabase(readDatabaseUrl())
  try {
    const rows = async (query: ReturnType<typeof sql>) =>
      ((await db.execute(query)) as unknown as { rows: Record<string, unknown>[] }).rows

    console.log(
      '[languages]',
      await rows(
        sql`select count(*)::int as total, count(*) filter (where is_enabled)::int as enabled from languages`,
      ),
    )

    console.log(
      '[asset translations incomplete]',
      await rows(sql`select ap.key, count(t.locale)::int as locales, count(*) filter (where t.name is null or btrim(t.name)='')::int as empty
        from asset_presets ap left join asset_preset_translations t on t.asset_preset_id = ap.id
        group by ap.id, ap.key having count(t.locale) < ${LOCALES} or count(*) filter (where t.name is null or btrim(t.name)='') > 0`),
    )
    console.log(
      '[template translations incomplete]',
      await rows(sql`select st.key, count(t.locale)::int as locales, count(*) filter (where t.name is null or btrim(t.name)='')::int as empty
        from scene_templates st left join scene_template_translations t on t.template_id = st.id
        group by st.id, st.key having count(t.locale) < ${LOCALES} or count(*) filter (where t.name is null or btrim(t.name)='') > 0`),
    )
    console.log(
      '[project type translations incomplete]',
      await rows(sql`select pt.code, count(t.locale)::int as locales, count(*) filter (where t.name is null or btrim(t.name)='')::int as empty
        from project_types pt left join project_type_translations t on t.project_type_id = pt.id
        group by pt.id, pt.code having count(t.locale) < ${LOCALES} or count(*) filter (where t.name is null or btrim(t.name)='') > 0`),
    )
    console.log(
      '[material/env/light translations incomplete]',
      await rows(sql`select 'material' as kind, m.key, count(t.locale)::int as locales from materials m left join material_translations t on t.material_id=m.id group by m.id,m.key having count(t.locale) < ${LOCALES}
        union all
        select 'environment', e.key, count(t.locale)::int from environments e left join environment_translations t on t.environment_id=e.id group by e.id,e.key having count(t.locale) < ${LOCALES}
        union all
        select 'light', l.key, count(t.locale)::int from lights l left join light_translations t on t.light_id=l.id group by l.id,l.key having count(t.locale) < ${LOCALES}`),
    )

    console.log(
      '[duplicate asset key]',
      await rows(
        sql`select key, count(*)::int as n from asset_presets group by key having count(*) > 1`,
      ),
    )
    console.log(
      '[duplicate geometry per project type]',
      await rows(sql`select coalesce(project_type_id::text,'(none)') as project_type, md5(geometry::text) as fingerprint, count(*)::int as n, array_agg(key order by key) as keys
        from asset_presets group by project_type_id, md5(geometry::text) having count(*) > 1`),
    )
    console.log(
      '[invalid tags]',
      await rows(sql`select tag, count(*)::int as assets
        from asset_presets ap, unnest(ap.tags) tag
        where tag !~ '^[a-z0-9][a-z0-9._-]*:[a-z0-9][a-z0-9._-]*$'
        group by tag order by assets desc, tag`),
    )
    console.log(
      '[assets with invalid tags]',
      await rows(sql`select count(distinct ap.id)::int as assets
        from asset_presets ap, unnest(ap.tags) tag
        where tag !~ '^[a-z0-9][a-z0-9._-]*:[a-z0-9][a-z0-9._-]*$'`),
    )
    console.log(
      '[asset counts]',
      await rows(sql`select count(*)::int as total, count(*) filter (where is_active)::int as active,
        count(*) filter (where review_status='approved')::int as approved,
        count(*) filter (where review_status='rejected')::int as rejected,
        count(*) filter (where is_active and review_status='approved')::int as public_ready
        from asset_presets`),
    )
    console.log(
      '[public assets missing thumbnail]',
      await rows(
        sql`select key from asset_presets where is_active and review_status='approved' and (thumbnail_url is null or btrim(thumbnail_url)='')`,
      ),
    )
    console.log(
      '[asset models license]',
      await rows(sql`select count(*)::int as total, count(*) filter (where license is null or btrim(license)='')::int as missing_license,
        count(*) filter (where is_active and (license is null or btrim(license)=''))::int as active_missing_license from asset_models`),
    )

    const types = await rows(sql`select code, config from project_types`)
    for (const type of types) {
      const categories =
        (type.config as { assetCategories?: Array<Record<string, unknown>> } | null)
          ?.assetCategories ?? []
      for (const category of categories) {
        const translations = (category.translations ?? {}) as Record<string, string>
        const keys = Object.keys(translations).filter(
          (key) => (translations[key] ?? '').trim() !== '',
        )
        if (keys.length < LOCALES) {
          console.log('[category translations incomplete]', type.code, category.key, keys.length)
        }
      }
    }
  } finally {
    await pool.end()
  }
}

await main()
