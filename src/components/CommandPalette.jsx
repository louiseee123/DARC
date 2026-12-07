import { useEffect, useMemo, useRef, useState } from 'react'
import { Icon } from './icons'

/**
 * Ctrl/Cmd+K palette: jump to any page or run a quick action.
 * `items` = [{ id, label, hint, icon, group, run }]
 */
export function CommandPalette({ open, onClose, items }) {
  const [query, setQuery] = useState('')
  const [cursor, setCursor] = useState(0)
  const inputRef = useRef(null)

  useEffect(() => {
    if (open) {
      setQuery('')
      setCursor(0)
      setTimeout(() => inputRef.current?.focus(), 20)
    }
  }, [open])

  const results = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return items
    return items.filter((i) =>
      `${i.label} ${i.hint || ''} ${i.group || ''}`.toLowerCase().includes(q)
    )
  }, [items, query])

  useEffect(() => { setCursor(0) }, [query])

  useEffect(() => {
    if (!open) return
    function onKey(e) {
      if (e.key === 'Escape') { e.preventDefault(); onClose() }
      if (e.key === 'ArrowDown') { e.preventDefault(); setCursor((c) => Math.min(c + 1, results.length - 1)) }
      if (e.key === 'ArrowUp') { e.preventDefault(); setCursor((c) => Math.max(c - 1, 0)) }
      if (e.key === 'Enter') {
        e.preventDefault()
        const item = results[cursor]
        if (item) { onClose(); item.run() }
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, results, cursor, onClose])

  if (!open) return null

  return (
    <div className="cmdk-overlay" onClick={onClose}>
      <div className="cmdk" onClick={(e) => e.stopPropagation()}>
        <div className="cmdk-input">
          <Icon name="search" size={17} />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Jump to a page or run a command…"
          />
          <kbd>ESC</kbd>
        </div>
        <div className="cmdk-list">
          {results.length === 0 && <div className="cmdk-empty">Nothing matches “{query}”.</div>}
          {results.map((item, i) => (
            <button
              key={item.id}
              type="button"
              className={`cmdk-item ${i === cursor ? 'on' : ''}`}
              onMouseEnter={() => setCursor(i)}
              onClick={() => { onClose(); item.run() }}
            >
              <span className="cmdk-ico"><Icon name={item.icon || 'grid'} size={16} /></span>
              <span className="cmdk-text">
                <span className="cmdk-label">{item.label}</span>
                {item.hint && <span className="cmdk-hint">{item.hint}</span>}
              </span>
              {item.group && <span className="cmdk-group">{item.group}</span>}
            </button>
          ))}
        </div>
        <div className="cmdk-foot">
          <span><kbd>↑</kbd><kbd>↓</kbd> navigate</span>
          <span><kbd>↵</kbd> open</span>
          <span><kbd>Ctrl</kbd> + <kbd>K</kbd> toggle</span>
        </div>
      </div>
    </div>
  )
}
