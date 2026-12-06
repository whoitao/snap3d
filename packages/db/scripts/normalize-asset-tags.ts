/**
 * B4 C4.2：把系统素材的自由标签规范为受控词表 `domain:value`（小写英文）。
 *
 * 默认 dry-run，只打印映射与影响行数；`--apply` 才写库。
 * 幂等：已符合格式的标签原样保留，重复执行不再产生变更。
 *
 * 用法：
 *   pnpm --filter @snap3d/db normalize:tags
 *   pnpm --filter @snap3d/db normalize:tags -- --apply
 */
import { eq } from 'drizzle-orm'

import type { Database } from '../src/client'
import { createDatabase } from '../src/client'
import { readDatabaseUrl } from '../src/env'
import { assetPresets } from '../src/schema'

const APPLY = process.argv.includes('--apply')

const TAG_PATTERN = /^[a-z0-9][a-z0-9._-]*:[a-z0-9][a-z0-9._-]*$/

/** 受控词表：原标签 → domain:value。覆盖当前库内全部 100 个历史标签。 */
const TAG_MAP: Record<string, string> = {
  // 分类
  fastener: 'category:fastener',
  transmission: 'category:transmission',
  profiles: 'category:profile',
  bearings: 'category:bearing',
  fixtures: 'category:fixture',
  家电: 'category:appliance',
  配件: 'category:parts',
  装饰: 'category:decor',
  控制: 'category:controls',
  灯光: 'category:lighting',
  家具: 'category:furniture',
  户外: 'category:outdoor',
  基础: 'category:basic',
  地面: 'category:floor',
  profile: 'category:profile',
  嵌入式: 'part:built-in',
  圆角: 'keyword:rounded',
  // 零件
  hex_bolt: 'part:hex-bolt',
  socket_cap: 'part:socket-cap',
  countersunk: 'part:countersunk',
  set_screw: 'part:set-screw',
  nut: 'part:nut',
  washer: 'part:washer',
  shaft: 'part:shaft',
  sprocket: 'part:sprocket',
  coupling: 'part:coupling',
  pan: 'part:pan-head',
  'ball-bearing': 'part:ball-bearing',
  'profile-2020': 'part:profile-2020',
  'profile-3030': 'part:profile-3030',
  'profile-4040': 'part:profile-4040',
  'spur-gear': 'part:spur-gear',
  'helical-gear': 'part:helical-gear',
  'gear-rack': 'part:gear-rack',
  gear: 'part:gear',
  'gear-pair': 'part:gear-pair',
  'base-plate': 'part:base-plate',
  'corner-bracket': 'part:corner-bracket',
  'end-cap': 'part:end-cap',
  'end-stop': 'part:end-stop',
  'l-bracket': 'part:l-bracket',
  flexible: 'part:flexible-coupling',
  门体: 'part:door',
  旋钮: 'part:knob',
  'timing-pulley': 'part:timing-pulley',
  stud: 'part:stud',
  't-nut': 'part:t-nut',
  'shaft-collar': 'part:shaft-collar',
  'linear-rail': 'part:linear-rail',
  'motor-mount': 'part:motor-mount',
  'sensor-bracket': 'part:sensor-bracket',
  'toggle-clamp': 'part:toggle-clamp',
  电路板: 'part:circuit-board',
  台灯: 'part:table-lamp',
  画: 'part:painting',
  平面: 'part:flat',
  轨道灯: 'part:track-light',
  灯: 'part:lamp',
  对开门: 'part:french-door',
  铰链: 'part:hinge',
  搁板: 'part:shelf',
  滚筒: 'part:drum',
  电机: 'part:motor',
  滤网: 'part:filter',
  密封: 'part:seal',
  排水: 'part:drain',
  制冰: 'part:ice-maker',
  收纳: 'part:storage',
  面板: 'part:panel',
  显示屏: 'part:display',
  温控: 'part:thermostat',
  遥控: 'part:remote',
  木地板: 'part:wood-floor',
  餐桌: 'part:dining-table',
  餐椅: 'part:dining-chair',
  吧凳: 'part:bar-stool',
  镜子: 'part:mirror',
  花瓶: 'part:vase',
  窗帘: 'part:curtain',
  挂钟: 'part:wall-clock',
  靠垫: 'part:cushion',
  吸顶灯: 'part:ceiling-light',
  书: 'part:book',
  壁灯: 'part:wall-lamp',
  吊灯: 'part:pendant-light',
  灯串: 'part:string-light',
  电视: 'part:tv',
  桌: 'part:table',
  椅: 'part:chair',
  遮阳伞: 'part:parasol',
  圆锥: 'part:cone',
  种植: 'part:planter',
  烧烤: 'part:grill',
  架子: 'part:rack',
  床: 'part:bed',
  // 家电
  冰箱: 'appliance:refrigerator',
  冷柜: 'appliance:freezer',
  干衣机: 'appliance:dryer',
  微波炉: 'appliance:microwave',
  油烟机: 'appliance:range-hood',
  洗碗机: 'appliance:dishwasher',
  洗衣机: 'appliance:washer',
  烤箱: 'appliance:oven',
  // 尺寸
  M2: 'size:m2',
  M3: 'size:m3',
  M4: 'size:m4',
  M5: 'size:m5',
  M6: 'size:m6',
  M8: 'size:m8',
  M10: 'size:m10',
  M12: 'size:m12',
  m2: 'size:m2',
  m3: 'size:m3',
  m4: 'size:m4',
  m5: 'size:m5',
  m6: 'size:m6',
  m8: 'size:m8',
  m10: 'size:m10',
  m12: 'size:m12',
  m4x16: 'size:m4x16',
  m5x20: 'size:m5x20',
  m6x25: 'size:m6x25',
  m8x30: 'size:m8x30',
  Z20: 'size:z20',
  Z30: 'size:z30',
  Z40: 'size:z40',
  D12: 'size:d12',
  D20: 'size:d20',
  D25: 'size:d25',
  L100: 'size:l100',
  L300: 'size:l300',
  L400: 'size:l400',
  L500: 'size:l500',
  L1000: 'size:l1000',
  L1500: 'size:l1500',
  L80: 'size:l80',
  L150: 'size:l150',
  L200: 'size:l200',
  L600: 'size:l600',
  L800: 'size:l800',
  m3x12: 'size:m3x12',
  m6x10: 'size:m6x10',
  m6x20: 'size:m6x20',
  m8x12: 'size:m8x12',
  m8x60: 'size:m8x60',
  m10x40: 'size:m10x40',
  m12x50: 'size:m12x50',
  Z18: 'size:z18',
  NEMA23: 'size:nema23',
  2020: 'size:2020',
  '2GT': 'size:2gt',
  '08B': 'size:08b',
  '10B': 'size:10b',
  '200kg': 'size:200kg',
  30: 'size:30',
  80: 'size:80',
  608: 'size:608',
  6001: 'size:6001',
  6004: 'size:6004',
  6202: 'size:6202',
  6203: 'size:6203',
  6204: 'size:6204',
  6205: 'size:6205',
  6300: 'size:6300',
  6302: 'size:6302',
  6902: 'size:6902',
  // 标准
  'ISO 4014': 'standard:iso4014',
  'ISO 4762': 'standard:iso4762',
  'ISO 4032': 'standard:iso4032',
  'ISO 7089': 'standard:iso7089',
  'ISO 10642': 'standard:iso10642',
  'ISO 1580': 'standard:iso1580',
  'ISO 4026': 'standard:iso4026',
  'ISO 898-1': 'standard:iso898-1',
  // 状态
  placeholder: 'status:placeholder',
}

export function normalizeTag(tag: string): string {
  const trimmed = tag.trim()
  if (TAG_PATTERN.test(trimmed)) return trimmed
  return TAG_MAP[trimmed] ?? `keyword:${trimmed.toLowerCase().replace(/\s+/g, '-')}`
}

export async function normalizeAssetTags(db: Database): Promise<{
  scanned: number
  updated: number
  unmapped: string[]
}> {
  const rows = await db
    .select({ id: assetPresets.id, tags: assetPresets.tags })
    .from(assetPresets)
    .where(eq(assetPresets.isSystem, true))

  let updated = 0
  const unmapped = new Set<string>()

  for (const row of rows) {
    const next = Array.from(
      new Set(
        row.tags.map((tag) => {
          if (!TAG_PATTERN.test(tag.trim()) && !TAG_MAP[tag.trim()]) {
            unmapped.add(tag)
          }
          return normalizeTag(tag)
        }),
      ),
    )
    if (next.length === row.tags.length && next.every((tag, index) => tag === row.tags[index])) {
      continue
    }
    updated += 1
    if (APPLY) {
      await db.update(assetPresets).set({ tags: next }).where(eq(assetPresets.id, row.id))
    }
  }

  return { scanned: rows.length, updated, unmapped: [...unmapped] }
}

async function main() {
  const { db, pool } = createDatabase(readDatabaseUrl())
  try {
    const result = await normalizeAssetTags(db)
    console.log(
      `[normalize-tags] mode=${APPLY ? 'apply' : 'dry-run'} scanned=${result.scanned} updated=${result.updated}`,
    )
    if (result.unmapped.length > 0) {
      console.log('[normalize-tags] 未显式映射（回落到 keyword:）:', result.unmapped.join(', '))
    }
    if (!APPLY) console.log('[normalize-tags] dry-run 完成，未写库。确认后加 --apply。')
  } finally {
    await pool.end()
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  await main()
}
