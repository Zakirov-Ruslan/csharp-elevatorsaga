import { useCallback, useEffect, useId, useRef, useState } from 'react'
import type { KeyboardEvent as ReactKeyboardEvent, PointerEvent as ReactPointerEvent } from 'react'
import type { LevelInfo } from '../lib/types'

interface LevelSelectProps {
  levels: LevelInfo[]
  value: number
  onChange: (level: number) => void
}

/**
 * Native <select> popups are drawn by the browser and ignore CSS, so the challenge picker is a
 * small listbox: it renders markup the app can style and keeps the keyboard contract of a select
 * (arrows, Home/End, Enter, Escape).
 */
export function LevelSelect({ levels, value, onChange }: LevelSelectProps) {
  const [open, setOpen] = useState(false)
  const [activeIndex, setActiveIndex] = useState(0)
  const [listMaxWidth, setListMaxWidth] = useState(520)
  const rootRef = useRef<HTMLDivElement | null>(null)
  const buttonRef = useRef<HTMLButtonElement | null>(null)
  const listRef = useRef<HTMLUListElement | null>(null)
  const listId = useId()

  const selectedIndex = Math.max(
    0,
    levels.findIndex((level) => level.number === value),
  )
  const selected = levels[selectedIndex] ?? null
  const disabled = levels.length === 0

  // The list is wider than the trigger, so keep it inside the viewport on small screens.
  const fitListWidth = useCallback(() => {
    const rect = buttonRef.current?.getBoundingClientRect()
    if (!rect) {
      return
    }

    setListMaxWidth(Math.max(220, Math.min(520, window.innerWidth - rect.left - 16)))
  }, [])

  const openList = useCallback(() => {
    fitListWidth()
    setActiveIndex(selectedIndex)
    setOpen(true)
  }, [fitListWidth, selectedIndex])

  const close = useCallback((focusButton = false) => {
    setOpen(false)
    if (focusButton) {
      buttonRef.current?.focus()
    }
  }, [])

  useEffect(() => {
    if (!open) {
      return
    }

    const onPointerDown = (event: globalThis.PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) {
        close()
      }
    }

    document.addEventListener('pointerdown', onPointerDown)
    return () => document.removeEventListener('pointerdown', onPointerDown)
  }, [close, open])

  useEffect(() => {
    if (!open) {
      return
    }

    window.addEventListener('resize', fitListWidth)
    return () => window.removeEventListener('resize', fitListWidth)
  }, [fitListWidth, open])

  // Keyboard navigation must keep the highlighted row in view.
  useEffect(() => {
    if (!open) {
      return
    }

    const option = listRef.current?.children[activeIndex]
    if (option instanceof HTMLElement) {
      option.scrollIntoView({ block: 'nearest' })
    }
  }, [activeIndex, open])

  const choose = (index: number) => {
    const level = levels[index]
    if (level) {
      onChange(level.number)
    }

    close(true)
  }

  const onKeyDown = (event: ReactKeyboardEvent<HTMLButtonElement>) => {
    if (disabled) {
      return
    }

    switch (event.key) {
      case 'ArrowDown':
        event.preventDefault()
        if (open) {
          setActiveIndex((index) => Math.min(levels.length - 1, index + 1))
        } else {
          openList()
        }
        break
      case 'ArrowUp':
        event.preventDefault()
        if (open) {
          setActiveIndex((index) => Math.max(0, index - 1))
        } else {
          openList()
        }
        break
      case 'Home':
        if (open) {
          event.preventDefault()
          setActiveIndex(0)
        }
        break
      case 'End':
        if (open) {
          event.preventDefault()
          setActiveIndex(levels.length - 1)
        }
        break
      case 'Enter':
      case ' ':
        event.preventDefault()
        if (open) {
          choose(activeIndex)
        } else {
          openList()
        }
        break
      case 'Escape':
        if (open) {
          event.preventDefault()
          close(true)
        }
        break
      case 'Tab':
        if (open) {
          close()
        }
        break
    }
  }

  // Keeping focus on the button lets the list behave like a native popup.
  const keepFocus = (event: ReactPointerEvent) => event.preventDefault()

  return (
    <div className="level-select" ref={rootRef}>
      <button
        type="button"
        id="level-select"
        ref={buttonRef}
        className="level-select__button"
        role="combobox"
        aria-label="Challenge"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        aria-activedescendant={open ? `${listId}-${activeIndex}` : undefined}
        disabled={disabled}
        onClick={() => (open ? close() : openList())}
        onKeyDown={onKeyDown}
      >
        <span className="level-select__value">
          {selected ? `#${selected.number} — ${selected.condition}` : 'Loading challenges…'}
        </span>
      </button>

      {open && (
        <ul
          className="level-select__list"
          id={listId}
          role="listbox"
          aria-label="Challenges"
          ref={listRef}
          style={{ maxWidth: listMaxWidth }}
        >
          {levels.map((level, index) => (
            <li
              key={level.number}
              id={`${listId}-${index}`}
              role="option"
              aria-selected={level.number === value}
              className={[
                'level-select__option',
                index === activeIndex ? 'is-active' : '',
                level.number === value ? 'is-selected' : '',
              ]
                .filter(Boolean)
                .join(' ')}
              onPointerDown={keepFocus}
              onPointerEnter={() => setActiveIndex(index)}
              onClick={() => choose(index)}
            >
              <span className="level-select__number">#{level.number}</span>
              <span className="level-select__condition">{level.condition}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
