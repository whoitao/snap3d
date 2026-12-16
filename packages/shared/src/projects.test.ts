import { describe, expect, it } from 'vitest'

import { buildProjectCopyBody, projectCopyName } from './projects'

describe('M4-4 项目复制', () => {
  it('复制名称追加后缀并保留在 120 字符以内', () => {
    expect(projectCopyName('客厅方案')).toBe('客厅方案 copy')
    expect(projectCopyName('   ')).toBe('Untitled copy')
    expect(projectCopyName('长'.repeat(200)).length).toBe(120)
    expect(projectCopyName('长'.repeat(200))).toMatch(/ copy$/)
  })

  it('只复制可编辑内容，不继承发布/分享/封面', () => {
    const body = buildProjectCopyBody(
      {
        name: '样板间',
        projectTypeId: '11111111-1111-1111-1111-111111111111',
        description: '说明',
        scene: { schemaVersion: 3, nodes: [{ id: 'n_aaaaaaaa' }] },
      },
      { suffix: ' 副本' },
    )

    expect(body.name).toBe('样板间 副本')
    expect(body.description).toBe('说明')
    expect(Object.keys(body).sort()).toEqual(['description', 'name', 'projectTypeId', 'scene'])
    expect(body.scene).toEqual({ schemaVersion: 3, nodes: [{ id: 'n_aaaaaaaa' }] })
  })
})
