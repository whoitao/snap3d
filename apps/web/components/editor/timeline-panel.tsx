'use client'

import {
  ANIMATION_LIMITS,
  animationDuration,
  animationValueFromNode,
  findAnimationMotionConflicts,
  formatAnimationTime,
  getNode,
  groupAnimationTracks,
  snapAnimationTime,
  type AnimationProperty,
  type Scene,
} from '@snap3d/scene'
import { Camera, Pause, Play, Plus, RotateCcw, Trash2, X } from 'lucide-react'
import { useMemo, useState, type PointerEvent as ReactPointerEvent } from 'react'

import { useWebPreferences } from '@/components/preferences-provider'

import { useEditorStore } from './editor-store'

/**
 * M5-2：底部时间轴（dopesheet）。
 *
 * - 只做关键帧级编辑：增删/拖动/吸附，不做曲线编辑器与 NLA（计划 §8.3 范围）；
 * - 关键帧增删移动都走 editor-store 的动画命令，并合并为单条历史；
 * - 播放状态与播放头是瞬态，不写入 Scene、不进历史。
 */

interface TimelinePanelProps {
  scene: Scene
  onClose: () => void
}

const PROPERTY_LABELS = {
  position: 'editorPosition',
  rotation: 'editorRotation',
  scale: 'editorScale',
  'material.color': 'editorMaterialBaseColor',
  'material.opacity': 'editorMaterialOpacity',
} as const satisfies Record<AnimationProperty, string>

const ADDABLE_PROPERTIES: readonly AnimationProperty[] = [
  'position',
  'rotation',
  'scale',
  'material.color',
  'material.opacity',
]

interface SelectedKeyframe {
  trackIndex: number
  keyframeIndex: number
}

export function TimelinePanel({ scene, onClose }: TimelinePanelProps) {
  const { messages } = useWebPreferences()
  const selectedId = useEditorStore((state) => state.selectedId)
  const playing = useEditorStore((state) => state.animationPlaying)
  const time = useEditorStore((state) => state.animationTime)
  const snap = useEditorStore((state) => state.animationSnap)
  const [selectedKeyframe, setSelectedKeyframe] = useState<SelectedKeyframe | null>(null)

  const animation = scene.animation
  const duration = animation ? animationDuration(animation) : 5
  const grouped = useMemo(() => groupAnimationTracks(animation), [animation])
  const conflicts = useMemo(
    () => findAnimationMotionConflicts(scene.nodes, animation),
    [scene.nodes, animation],
  )
  const selectedNode = getNode(scene, selectedId)
  const cuts = animation?.cameraCuts ?? []

  // 材质轨道只接受绑定了材质的网格，避免 Schema 校验失败。
  const material =
    selectedNode?.type === 'mesh' && selectedNode.materialId
      ? (scene.materials[selectedNode.materialId] as
          { baseColor?: string; opacity?: number } | undefined)
      : undefined
  const canKeyMaterial = selectedNode?.type === 'mesh' && Boolean(material)

  const playheadPercent = Math.min(100, Math.max(0, (time / duration) * 100))

  const seek = (next: number) => {
    const store = useEditorStore.getState()
    store.setAnimationPlaying(false)
    store.setAnimationTime(Math.min(duration, snapAnimationTime(next, snap)))
  }

  const seekFromPointer = (event: ReactPointerEvent<HTMLElement>) => {
    const rect = event.currentTarget.getBoundingClientRect()
    const ratio = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width))
    seek(ratio * duration)
  }

  const addKeyframe = (property: AnimationProperty) => {
    if (!selectedNode) return
    const value = animationValueFromNode(selectedNode, property, material)
    if (!value) return
    useEditorStore.getState().addKeyframe(selectedNode.id, property, time, value)
  }

  const startKeyframeDrag = (
    event: ReactPointerEvent<HTMLButtonElement>,
    trackIndex: number,
    keyframeIndex: number,
  ) => {
    event.preventDefault()
    event.stopPropagation()
    setSelectedKeyframe({ trackIndex, keyframeIndex })
    const lane = event.currentTarget.parentElement
    if (!lane) return
    const rect = lane.getBoundingClientRect()
    const target = event.currentTarget
    target.setPointerCapture(event.pointerId)
    useEditorStore.getState().beginInteraction('editorAnimationKeyframeMoved')
    const move = (moveEvent: PointerEvent) => {
      const ratio = Math.min(1, Math.max(0, (moveEvent.clientX - rect.left) / rect.width))
      useEditorStore.getState().moveKeyframe(trackIndex, keyframeIndex, ratio * duration, {
        record: false,
      })
    }
    const finish = () => {
      target.removeEventListener('pointermove', move)
      target.removeEventListener('pointerup', finish)
      target.removeEventListener('pointercancel', finish)
      useEditorStore.getState().endInteraction()
    }
    target.addEventListener('pointermove', move)
    target.addEventListener('pointerup', finish)
    target.addEventListener('pointercancel', finish)
  }

  const removeSelectedKeyframe = () => {
    if (!selectedKeyframe) return
    useEditorStore
      .getState()
      .removeKeyframe(selectedKeyframe.trackIndex, selectedKeyframe.keyframeIndex)
    setSelectedKeyframe(null)
  }

  const rows = [...grouped.entries()]

  return (
    <section className="timeline-panel" aria-label={messages.editorTimeline}>
      <header className="timeline-header">
        <button
          type="button"
          className={playing ? 'tool-button is-icon is-active' : 'tool-button is-icon'}
          title={playing ? messages.editorTimelinePause : messages.editorTimelinePlay}
          aria-label={playing ? messages.editorTimelinePause : messages.editorTimelinePlay}
          aria-pressed={playing}
          onClick={() => useEditorStore.getState().setAnimationPlaying(!playing)}
        >
          {playing ? <Pause size={14} aria-hidden="true" /> : <Play size={14} aria-hidden="true" />}
        </button>
        <button
          type="button"
          className="tool-button is-icon"
          title={messages.editorTimelineRewind}
          aria-label={messages.editorTimelineRewind}
          onClick={() => seek(0)}
        >
          <RotateCcw size={14} aria-hidden="true" />
        </button>
        <span className="timeline-clock" aria-live="off">
          {formatAnimationTime(time)} / {formatAnimationTime(duration)}
        </span>
        <label className="timeline-duration">
          <span>{messages.editorTimelineDuration}</span>
          <input
            type="number"
            min={ANIMATION_LIMITS.minDuration}
            max={ANIMATION_LIMITS.maxDuration}
            step={0.1}
            value={duration}
            onChange={(event) => {
              const next = Number(event.target.value)
              if (!Number.isFinite(next)) return
              useEditorStore.getState().setAnimationDuration(next)
            }}
          />
        </label>
        <button
          type="button"
          className={animation?.loop ? 'tool-button is-icon is-active' : 'tool-button is-icon'}
          title={messages.editorTimelineLoop}
          aria-label={messages.editorTimelineLoop}
          aria-pressed={Boolean(animation?.loop)}
          disabled={!animation}
          onClick={() => useEditorStore.getState().toggleAnimationLoop()}
        >
          <span aria-hidden="true">↻</span>
        </button>
        <button
          type="button"
          className={snap ? 'tool-button is-icon is-active' : 'tool-button is-icon'}
          title={messages.editorTimelineSnap}
          aria-label={messages.editorTimelineSnap}
          aria-pressed={snap}
          onClick={() => useEditorStore.getState().toggleAnimationSnap()}
        >
          <span aria-hidden="true">⇥</span>
        </button>

        <span className="timeline-divider" aria-hidden="true" />

        <div
          className="timeline-channels"
          role="group"
          aria-label={messages.editorTimelineAddKeyframe}
        >
          {ADDABLE_PROPERTIES.map((property) => {
            const disabled = !selectedNode || (property.startsWith('material.') && !canKeyMaterial)
            return (
              <button
                type="button"
                key={property}
                className="timeline-channel-button"
                title={`${messages.editorTimelineAddKeyframe} · ${
                  messages[PROPERTY_LABELS[property]]
                }`}
                aria-label={`${messages.editorTimelineAddKeyframe} · ${
                  messages[PROPERTY_LABELS[property]]
                }`}
                disabled={disabled}
                onClick={() => addKeyframe(property)}
              >
                <Plus size={11} aria-hidden="true" />
                <span>{messages[PROPERTY_LABELS[property]]}</span>
              </button>
            )
          })}
        </div>

        <span className="timeline-spacer" />

        {selectedNode?.type === 'camera' && (
          <button
            type="button"
            className="button button-ghost button-sm"
            title={messages.editorTimelineAddCameraCut}
            onClick={() => useEditorStore.getState().addCameraCut(time, selectedNode.id)}
          >
            <Camera size={13} aria-hidden="true" />
            <span className="button-label">{messages.editorTimelineAddCameraCut}</span>
          </button>
        )}
        {selectedKeyframe && (
          <button
            type="button"
            className="button button-ghost button-sm"
            onClick={removeSelectedKeyframe}
          >
            <Trash2 size={13} aria-hidden="true" />
            <span className="button-label">{messages.editorTimelineRemoveKeyframe}</span>
          </button>
        )}
        <button
          type="button"
          className="icon-button tiny"
          title={messages.cancel}
          aria-label={messages.cancel}
          onClick={onClose}
        >
          <X size={14} aria-hidden="true" />
        </button>
      </header>

      <div className="timeline-body">
        <div className="timeline-labels" aria-hidden="true">
          <div className="timeline-label is-ruler">{messages.editorTimeline}</div>
          {cuts.length > 0 && (
            <div className="timeline-label is-cut">{messages.editorTimelineCameraCuts}</div>
          )}
          {rows.map(([nodeId, refs]) => (
            <div className="timeline-label" key={nodeId}>
              <span className="timeline-node-name">{getNode(scene, nodeId)?.name ?? nodeId}</span>
              <span className="timeline-track-props">
                {refs.map((ref) => messages[PROPERTY_LABELS[ref.track.property]]).join(' · ')}
              </span>
            </div>
          ))}
        </div>

        <div className="timeline-lanes">
          <div
            className="timeline-ruler"
            role="slider"
            tabIndex={0}
            aria-label={messages.editorTimelinePlayhead}
            aria-valuemin={0}
            aria-valuemax={duration}
            aria-valuenow={Number(time.toFixed(2))}
            aria-valuetext={formatAnimationTime(time)}
            onPointerDown={seekFromPointer}
            onKeyDown={(event) => {
              if (event.key === 'ArrowLeft') seek(time - 1 / 30)
              if (event.key === 'ArrowRight') seek(time + 1 / 30)
            }}
          >
            {Array.from({ length: 11 }, (_, index) => (
              <span
                key={index}
                className="timeline-tick"
                style={{ left: `${(index / 10) * 100}%` }}
              >
                {index % 2 === 0 ? formatAnimationTime((index / 10) * duration) : ''}
              </span>
            ))}
          </div>

          {cuts.length > 0 && (
            <div className="timeline-lane is-cut">
              {cuts.map((cut, index) => (
                <button
                  type="button"
                  key={`${cut.time}-${cut.cameraId}`}
                  className="timeline-cut"
                  style={{ left: `${(cut.time / duration) * 100}%` }}
                  title={`${messages.editorTimelineRemoveCameraCut} · ${
                    getNode(scene, cut.cameraId)?.name ?? cut.cameraId
                  }`}
                  aria-label={`${messages.editorTimelineRemoveCameraCut} · ${
                    getNode(scene, cut.cameraId)?.name ?? cut.cameraId
                  }`}
                  onClick={() => useEditorStore.getState().removeCameraCut(index)}
                >
                  <Camera size={10} aria-hidden="true" />
                </button>
              ))}
            </div>
          )}

          {rows.map(([nodeId, refs]) =>
            refs.map(({ trackIndex, track }) => (
              <div className="timeline-lane" key={`${nodeId}-${track.property}`}>
                {track.keyframes.map((keyframe, keyframeIndex) => {
                  const active =
                    selectedKeyframe?.trackIndex === trackIndex &&
                    selectedKeyframe.keyframeIndex === keyframeIndex
                  return (
                    <button
                      type="button"
                      key={keyframeIndex}
                      className={active ? 'timeline-key is-active' : 'timeline-key'}
                      style={{ left: `${(keyframe.time / duration) * 100}%` }}
                      title={`${messages.editorTimelineKeyframeAt.replace(
                        '{time}',
                        formatAnimationTime(keyframe.time),
                      )}`}
                      aria-label={messages.editorTimelineKeyframeAt.replace(
                        '{time}',
                        formatAnimationTime(keyframe.time),
                      )}
                      onPointerDown={(event) => startKeyframeDrag(event, trackIndex, keyframeIndex)}
                      onDoubleClick={() => {
                        useEditorStore.getState().removeKeyframe(trackIndex, keyframeIndex)
                        setSelectedKeyframe(null)
                      }}
                    />
                  )
                })}
              </div>
            )),
          )}

          {rows.length === 0 && (
            <div className="timeline-empty">
              <p>{messages.editorTimelineEmpty}</p>
              <p className="muted small">{messages.editorTimelineHint}</p>
            </div>
          )}

          <div
            className="timeline-playhead"
            style={{ left: `${playheadPercent}%` }}
            aria-hidden="true"
          />
        </div>
      </div>

      {conflicts.length > 0 && (
        <p className="timeline-warning">{messages.editorTimelineMotionConflict}</p>
      )}
      {!selectedNode && (
        <p className="timeline-hint muted small">{messages.editorTimelineNoSelection}</p>
      )}
    </section>
  )
}
