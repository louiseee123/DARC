import { useEffect, useState } from 'react'
import { Icon } from './icons'
import { STATUS } from '../lib/utils'

// ---------- Toast system (event based) ----------
const listeners = new Set()
export function toast(msg, type = 'ok') {
  const t = { id: Date.now() + Math.random(), msg, type }
  listeners.forEach((fn) => fn(t))
}

export function Toaster() {
  const [items, setItems] = useState([])
  useEffect(() => {
    const fn = (t) => {
      setItems((prev) => [...prev, t])
      setTimeout(() => setItems((prev) => prev.filter((x) => x.id !== t.id)), 3800)
    }
    listeners.add(fn)
    return () => listeners.delete(fn)
  }, [])
  return (
    <div className="toast-wrap">
      {items.map((t) => (
        <div key={t.id} className={`toast ${t.type === 'err' ? 'err' : t.type === 'warn' ? 'warn' : ''}`}>
          <Icon name={t.type === 'err' || t.type === 'warn' ? 'alert' : 'check'} size={16} />
          <span>{t.msg}</span>
        </div>
      ))}
    </div>
  )
}

// ---------- Page header ----------
export function PageHeader({ eyebrow, title, subtitle, actions, children }) {
  return (
    <div className="page-head">
      <div className="ph-text">
        {eyebrow && <div className="ph-eyebrow">{eyebrow}</div>}
        <h2 className="ph-title">{title}</h2>
        {subtitle && <div className="ph-sub">{subtitle}</div>}
        {children}
      </div>
      {actions && <div className="ph-actions">{actions}</div>}
    </div>
  )
}

// ---------- Stat card ----------
export function StatCard({
  icon, iconClass = 'navy', value, label, sub, trend, footer, onClick, active,
}) {
  const Tag = onClick ? 'button' : 'div'
  return (
    <Tag
      className={`card stat-card ${onClick ? 'clickable' : ''} ${active ? 'active' : ''}`}
      onClick={onClick}
      type={onClick ? 'button' : undefined}
    >
      <div className={`stat-ico ${iconClass}`}>
        <Icon name={icon} size={22} />
      </div>
      <div className="stat-main">
        <div className="stat-value">{value}</div>
        <div className="stat-label">{label}</div>
        {sub && <div className="stat-sub">{sub}</div>}
        {trend && (
          <div className={`stat-trend ${trend.dir || 'flat'}`}>
            {trend.dir === 'up' ? '▲' : trend.dir === 'down' ? '▼' : '•'} {trend.text}
          </div>
        )}
        {footer}
      </div>
    </Tag>
  )
}

// ---------- Ring gauge ----------
export function RingGauge({ value = 0, size = 132, stroke = 12, color, label, sub }) {
  const v = Math.max(0, Math.min(100, value || 0))
  const r = (size - stroke) / 2
  const c = 2 * Math.PI * r
  const auto = v >= 90 ? 'var(--green)' : v >= 60 ? 'var(--amber)' : 'var(--red)'
  const col = color || auto
  return (
    <div className="ring" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--gray-bg)" strokeWidth={stroke} />
        <circle
          cx={size / 2} cy={size / 2} r={r} fill="none" stroke={col} strokeWidth={stroke}
          strokeLinecap="round" strokeDasharray={c}
          strokeDashoffset={c - (c * v) / 100}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
          style={{ transition: 'stroke-dashoffset 0.7s cubic-bezier(.22,.61,.36,1)' }}
        />
      </svg>
      <div className="ring-mid">
        <div className="ring-val" style={{ color: col }}>{label ?? `${Math.round(v)}%`}</div>
        {sub && <div className="ring-sub">{sub}</div>}
      </div>
    </div>
  )
}

// ---------- Status badge ----------
export function StatusBadge({ status, dot = true }) {
  const map = {
    submitted: 'b-green',
    not_submitted: 'b-red',
    exempt: 'b-gray',
    pending: 'b-amber',
    active: 'b-green',
    inactive: 'b-gray',
    disabled: 'b-red',
  }
  const label =
    status === 'not_submitted'
      ? 'Not Submitted'
      : STATUS[status]?.label || status
  return <span className={`badge ${dot ? '' : 'no-dot'} ${map[status] || 'b-blue'}`}>{label}</span>
}

// ---------- Progress bar ----------
export function ProgressBar({ value, color = '', height }) {
  const v = Math.max(0, Math.min(100, value || 0))
  return (
    <div className="progress" style={height ? { height } : undefined}>
      <div className={`progress-bar ${color}`} style={{ width: `${v}%` }} />
    </div>
  )
}

// ---------- Filter pills with counts ----------
export function FilterPills({ options, value, onChange }) {
  return (
    <div className="pills">
      {options.map((o) => (
        <button
          key={o.key}
          type="button"
          className={`pill ${value === o.key ? 'on' : ''} ${o.tone || ''}`}
          onClick={() => onChange(o.key)}
        >
          {o.label}
          {o.count !== undefined && <span className="pill-n">{o.count}</span>}
        </button>
      ))}
    </div>
  )
}

// ---------- Segmented tabs ----------
export function Tabs({ items, value, onChange }) {
  return (
    <div className="tabs">
      {items.map((t) => (
        <button
          key={t.key}
          type="button"
          className={`tab ${value === t.key ? 'on' : ''}`}
          onClick={() => onChange(t.key)}
        >
          {t.icon && <Icon name={t.icon} size={15} />}
          <span>{t.label}</span>
        </button>
      ))}
    </div>
  )
}

// ---------- Switch ----------
export function Switch({ checked, onChange, label }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      className={`switch ${checked ? 'on' : ''}`}
      onClick={() => onChange(!checked)}
    >
      <span className="switch-knob" />
    </button>
  )
}

// ---------- Modal ----------
export function Modal({ title, onClose, children, footer, wide }) {
  useEffect(() => {
    const h = (e) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [onClose])
  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className={`modal ${wide ? 'wide' : ''}`} onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h3>{title}</h3>
          <button className="modal-x" onClick={onClose} aria-label="Close">
            <Icon name="x" size={18} />
          </button>
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-footer">{footer}</div>}
      </div>
    </div>
  )
}

// ---------- Confirm dialog ----------
export function Confirm({ title, message, confirmLabel = 'Confirm', danger, onConfirm, onCancel }) {
  return (
    <Modal
      title={title}
      onClose={onCancel}
      footer={
        <>
          <button className="btn btn-outline" onClick={onCancel}>Cancel</button>
          <button className={`btn ${danger ? 'btn-danger' : 'btn-primary'}`} onClick={onConfirm}>
            {confirmLabel}
          </button>
        </>
      }
    >
      <p className="small" style={{ margin: 0 }}>{message}</p>
    </Modal>
  )
}

// ---------- Empty state ----------
export function EmptyState({ icon = 'info', title, message, action }) {
  return (
    <div className="empty">
      <div className="empty-ico"><Icon name={icon} size={26} /></div>
      <div className="e-title">{title}</div>
      <div className="small">{message}</div>
      {action && <div className="mt-sm">{action}</div>}
    </div>
  )
}

export function Spinner() {
  return <div className="spinner" />
}
