'use client'

import {
  getGeometryDefinition,
  PRIMITIVE_SHAPES,
  PROCEDURAL_SHAPES,
  REVOLUTION_PROFILES,
  type AdminMessageKey,
  type GeometryDefinition,
  type PrimitiveShape,
  type ProceduralShape,
  type RevolutionProfile,
} from '@snap3d/shared'
import { QuestionCircleOutlined } from '@ant-design/icons'
import { Card, Space, Table, Tag, Tooltip, Typography } from 'antd'

import { useHeaderNav } from '@/components/page-header'
import { useAdminPreferences } from '@/components/preferences-provider'

interface GeometryRow {
  shape: string
  nameKey: AdminMessageKey
  descriptionKey: AdminMessageKey
  definition: GeometryDefinition
}

type Translate = (key: AdminMessageKey) => string

const PRIMITIVE_NAME_KEYS: Record<PrimitiveShape, AdminMessageKey> = {
  box: 'assetShapeBox',
  wedge: 'assetShapeWedge',
  sphere: 'assetShapeSphere',
  cylinder: 'assetShapeCylinder',
  cone: 'assetShapeCone',
  torus: 'assetShapeTorus',
  plane: 'assetShapePlane',
  capsule: 'assetShapeCapsule',
  roundedBox: 'assetShapeRoundedBox',
  trapezoidWall: 'assetShapeTrapezoidWall',
  cylinderWall: 'assetShapeCylinderWall',
  dome: 'assetShapeDome',
}

const PRIMITIVE_DESCRIPTION_KEYS: Record<PrimitiveShape, AdminMessageKey> = {
  box: 'geometryPrimitiveBoxDesc',
  wedge: 'geometryPrimitiveWedgeDesc',
  sphere: 'geometryPrimitiveSphereDesc',
  cylinder: 'geometryPrimitiveCylinderDesc',
  cone: 'geometryPrimitiveConeDesc',
  torus: 'geometryPrimitiveTorusDesc',
  plane: 'geometryPrimitivePlaneDesc',
  capsule: 'geometryPrimitiveCapsuleDesc',
  roundedBox: 'geometryPrimitiveRoundedBoxDesc',
  trapezoidWall: 'geometryPrimitiveTrapezoidWallDesc',
  cylinderWall: 'geometryPrimitiveCylinderWallDesc',
  dome: 'geometryPrimitiveDomeDesc',
}

const PROCEDURAL_NAME_KEYS: Record<ProceduralShape, AdminMessageKey> = {
  hyperbolicParaboloid: 'geometrySurfaceHyperbolicParaboloid',
  hyperboloidOneSheet: 'geometrySurfaceHyperboloidOneSheet',
  hyperboloidTwoSheet: 'geometrySurfaceHyperboloidTwoSheet',
  helicoid: 'geometrySurfaceHelicoid',
  surfaceOfRevolution: 'geometrySurfaceRevolution',
  threadedFastener: 'geometrySurfaceThreadedFastener',
  involuteGear: 'geometrySurfaceInvoluteGear',
  rack: 'geometrySurfaceRack',
  sprocket: 'geometrySurfaceSprocket',
  shaft: 'geometrySurfaceShaft',
  extrusionProfile: 'geometrySurfaceExtrusionProfile',
  bearing: 'geometrySurfaceBearing',
  wall: 'geometrySurfaceWall',
}

const PROCEDURAL_DESCRIPTION_KEYS: Record<ProceduralShape, AdminMessageKey> = {
  hyperbolicParaboloid: 'geometrySurfaceHyperbolicParaboloidDesc',
  hyperboloidOneSheet: 'geometrySurfaceHyperboloidOneSheetDesc',
  hyperboloidTwoSheet: 'geometrySurfaceHyperboloidTwoSheetDesc',
  helicoid: 'geometrySurfaceHelicoidDesc',
  surfaceOfRevolution: 'geometrySurfaceRevolutionDesc',
  threadedFastener: 'geometrySurfaceThreadedFastenerDesc',
  involuteGear: 'geometrySurfaceInvoluteGearDesc',
  rack: 'geometrySurfaceRackDesc',
  sprocket: 'geometrySurfaceSprocketDesc',
  shaft: 'geometrySurfaceShaftDesc',
  extrusionProfile: 'geometrySurfaceExtrusionProfileDesc',
  bearing: 'geometrySurfaceBearingDesc',
  wall: 'geometrySurfaceWallDesc',
}

const PROFILE_KEYS: Record<RevolutionProfile, AdminMessageKey> = {
  vase: 'geometryProfileVase',
  lampshade: 'geometryProfileLampshade',
  bowl: 'geometryProfileBowl',
}

const PARAM_LABEL_KEYS: Record<string, AdminMessageKey> = {
  width: 'paramWidth',
  height: 'paramHeight',
  depth: 'paramDepth',
  radius: 'paramRadius',
  radiusTop: 'paramRadiusTop',
  radiusBottom: 'paramRadiusBottom',
  tube: 'paramTube',
  length: 'paramLength',
  widthSegments: 'paramWidthSegments',
  heightSegments: 'paramHeightSegments',
  radialSegments: 'paramRadialSegments',
  tubularSegments: 'paramTubularSegments',
  capSegments: 'paramCapSegments',
  segments: 'paramSegments',
  uSegments: 'paramUSegments',
  vSegments: 'paramVSegments',
  turns: 'paramTurns',
  module: 'paramModule',
  teeth: 'paramTeeth',
  pressureAngle: 'paramPressureAngle',
  faceWidth: 'paramFaceWidth',
  keywayWidth: 'paramKeywayWidth',
  keywayDepth: 'paramKeywayDepth',
  helixAngle: 'paramHelixAngle',
  samplesPerFlank: 'paramSamplesPerFlank',
  rollerDiameter: 'paramRollerDiameter',
  thickness: 'paramThickness',
  size: 'paramSize',
  chamfer: 'paramChamfer',
  capStart: 'paramCapStart',
  capEnd: 'paramCapEnd',
}

/** 内部 shape id 直接展示，避免翻译后无法和代码/接口对齐。 */
const PRIMITIVE_ROWS: GeometryRow[] = PRIMITIVE_SHAPES.flatMap((shape) => {
  const definition = getGeometryDefinition(shape)
  return definition
    ? [
        {
          shape,
          nameKey: PRIMITIVE_NAME_KEYS[shape],
          descriptionKey: PRIMITIVE_DESCRIPTION_KEYS[shape],
          definition,
        },
      ]
    : []
})

const PROCEDURAL_ROWS: GeometryRow[] = PROCEDURAL_SHAPES.flatMap((shape) => {
  const definition = getGeometryDefinition(shape)
  return definition
    ? [
        {
          shape,
          nameKey: PROCEDURAL_NAME_KEYS[shape],
          descriptionKey: PROCEDURAL_DESCRIPTION_KEYS[shape],
          definition,
        },
      ]
    : []
})

function formatNumber(value: number): string {
  return Number.isInteger(value) ? String(value) : String(Number(value.toFixed(2)))
}

function parameterSummary(row: GeometryRow, t: Translate): string {
  const parts = row.definition.params
    // uvRotation 是贴图方向辅助参数，不属于几何形态本身。
    .filter((param) => param.key !== 'uvRotation')
    .flatMap((param) => {
      const labelKey = PARAM_LABEL_KEYS[param.key]
      if (!labelKey) return []

      const label = t(labelKey)
      if (param.integer) {
        return [`${label} ${formatNumber(param.min)}–${formatNumber(param.max)}`]
      }

      return [`${label} ${formatNumber(param.default)}`]
    })

  if (row.shape === 'surfaceOfRevolution') {
    parts.push(
      `${t('paramProfile')} ${REVOLUTION_PROFILES.map((profile) => t(PROFILE_KEYS[profile])).join(' / ')}`,
    )
  }

  return parts.join(' · ')
}

export function GeometryCatalogPanel() {
  const { messages: t } = useAdminPreferences()
  const label = (key: AdminMessageKey): string => t[key]

  useHeaderNav(
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
      <span style={{ fontSize: 16, fontWeight: 600 }}>{t.navGeometry}</span>
      <Tooltip title={t.pageGeometryDesc}>
        <QuestionCircleOutlined style={{ color: 'var(--oc-text-secondary)', fontSize: 14 }} />
      </Tooltip>
    </span>,
  )

  const columns = [
    {
      title: t.geometryColumnName,
      dataIndex: 'shape',
      width: 110,
      render: (_: unknown, row: GeometryRow) => (
        <Typography.Text strong>{label(row.nameKey)}</Typography.Text>
      ),
    },
    {
      title: t.geometryColumnShape,
      dataIndex: 'shape',
      width: 170,
      ellipsis: true,
      render: (shape: string) => <Typography.Text code>{shape}</Typography.Text>,
    },
    {
      title: t.geometryColumnDescription,
      dataIndex: 'shape',
      width: 320,
      render: (_: unknown, row: GeometryRow) => (
        <Typography.Text type="secondary">{label(row.descriptionKey)}</Typography.Text>
      ),
    },
    {
      title: t.geometryColumnParams,
      dataIndex: 'shape',
      width: 420,
      render: (_: unknown, row: GeometryRow) => (
        <Typography.Text type="secondary">{parameterSummary(row, label)}</Typography.Text>
      ),
    },
  ]

  return (
    <div className="oc-geometry-catalog">
      <Card
        title={
          <Space size={8}>
            {t.geometryGroupPrimitive}
            <Tag>{PRIMITIVE_ROWS.length}</Tag>
          </Space>
        }
      >
        <Table<GeometryRow>
          rowKey="shape"
          dataSource={PRIMITIVE_ROWS}
          columns={columns}
          pagination={false}
          size="small"
          scroll={{ x: 1020 }}
        />
      </Card>

      <Card
        title={
          <Space size={8}>
            {t.geometryGroupProcedural}
            <Tag>{PROCEDURAL_ROWS.length}</Tag>
          </Space>
        }
      >
        <Table<GeometryRow>
          rowKey="shape"
          dataSource={PROCEDURAL_ROWS}
          columns={columns}
          pagination={false}
          size="small"
          scroll={{ x: 1020 }}
        />
      </Card>
    </div>
  )
}
