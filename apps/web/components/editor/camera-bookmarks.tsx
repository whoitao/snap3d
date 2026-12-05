'use client'

import type { CameraBookmark } from '@snap3d/scene'
import { Check, Pencil, Plus, Trash2, X } from 'lucide-react'
import { useState } from 'react'

import { useWebPreferences } from '@/components/preferences-provider'

import { readEditorView } from './editor-view'
import { useEditorStore } from './editor-store'
import { MAX_CAMERA_BOOKMARKS, useEditorRenderSettings } from './render-settings'

/**
 * D9.7：视角书签。编辑期落在渲染设置 store（即时/可撤销），保存时由
 * `composeSceneV3` 写入 `editor.bookmarks` 持久化；分享页不展示书签。
 */
export function CameraBookmarks({ onClose }: { onClose: () => void }) {
  const { messages } = useWebPreferences()
  const bookmarks = useEditorRenderSettings((state) => state.bookmarks)
  const addBookmark = useEditorRenderSettings((state) => state.addBookmark)
  const renameBookmark = useEditorRenderSettings((state) => state.renameBookmark)
  const removeBookmark = useEditorRenderSettings((state) => state.removeBookmark)
  const requestPose = useEditorStore((state) => state.requestPose)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [draft, setDraft] = useState('')
  const [notice, setNotice] = useState('')

  const full = bookmarks.length >= MAX_CAMERA_BOOKMARKS

  const saveCurrent = () => {
    const view = readEditorView()
    if (!view) return
    const bookmark: CameraBookmark = {
      id: `bm_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
      name: `${messages.editorBookmarkDefault} ${bookmarks.length + 1}`,
      position: view.position,
      target: view.target,
      kind: view.projection,
      fov: Math.min(120, Math.max(10, view.fov)),
      ...(view.projection === 'orthographic'
        ? { zoom: Math.min(100, Math.max(0.01, view.zoom)) }
        : {}),
    }
    if (!addBookmark(bookmark)) {
      setNotice(messages.editorBookmarkLimit)
      return
    }
    setNotice('')
    setEditingId(bookmark.id)
    setDraft(bookmark.name)
  }

  const commitRename = () => {
    if (editingId) renameBookmark(editingId, draft)
    setEditingId(null)
  }

  return (
    <div className="editor-bookmarks" role="dialog" aria-label={messages.editorBookmarks}>
      <header className="editor-bookmarks__head">
        <strong>{messages.editorBookmarks}</strong>
        <button
          type="button"
          className="editor-overlay-icon"
          title={messages.cancel}
          aria-label={messages.cancel}
          onClick={onClose}
        >
          <X size={13} aria-hidden="true" />
        </button>
      </header>

      <button
        type="button"
        className="editor-bookmarks__save"
        disabled={full}
        onClick={saveCurrent}
      >
        <Plus size={13} aria-hidden="true" />
        {messages.editorBookmarkSave}
      </button>

      {full && <p className="editor-bookmarks__hint">{messages.editorBookmarkLimit}</p>}
      {notice && !full && <p className="editor-bookmarks__hint">{notice}</p>}

      {bookmarks.length === 0 ? (
        <p className="editor-bookmarks__empty">{messages.editorBookmarkEmpty}</p>
      ) : (
        <ul className="editor-bookmarks__list">
          {bookmarks.map((bookmark) => (
            <li key={bookmark.id}>
              {editingId === bookmark.id ? (
                <div className="editor-bookmarks__rename">
                  <input
                    value={draft}
                    maxLength={80}
                    autoFocus
                    onChange={(event) => setDraft(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') commitRename()
                      if (event.key === 'Escape') setEditingId(null)
                    }}
                  />
                  <button
                    type="button"
                    className="editor-overlay-icon"
                    title={messages.confirm}
                    aria-label={messages.confirm}
                    onClick={commitRename}
                  >
                    <Check size={13} aria-hidden="true" />
                  </button>
                </div>
              ) : (
                <>
                  <button
                    type="button"
                    className="editor-bookmarks__jump"
                    title={messages.editorBookmarkJump}
                    onClick={() => requestPose(bookmarkToView(bookmark))}
                  >
                    <span>{bookmark.name}</span>
                    <span className="editor-bookmarks__kind">
                      {bookmark.kind === 'orthographic'
                        ? messages.editorCameraOrthographic
                        : messages.editorCameraPerspective}
                    </span>
                  </button>
                  <button
                    type="button"
                    className="editor-overlay-icon"
                    title={messages.editorRename}
                    aria-label={messages.editorRename}
                    onClick={() => {
                      setEditingId(bookmark.id)
                      setDraft(bookmark.name)
                    }}
                  >
                    <Pencil size={12} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    className="editor-overlay-icon"
                    title={messages.delete}
                    aria-label={messages.delete}
                    onClick={() => removeBookmark(bookmark.id)}
                  >
                    <Trash2 size={12} aria-hidden="true" />
                  </button>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function bookmarkToView(bookmark: CameraBookmark) {
  return {
    position: bookmark.position,
    target: bookmark.target,
    projection: bookmark.kind,
    fov: bookmark.fov ?? 35,
    near: 0.1,
    far: 200,
    zoom: bookmark.zoom ?? 1,
  }
}
