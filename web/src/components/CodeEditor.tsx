import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Editor, { type Monaco, type OnMount } from '@monaco-editor/react'
import type { editor as MonacoEditor } from 'monaco-editor'
import type { CompileDiagnostic, OverrideSnippet } from '../lib/types'
import { configureMonaco } from '../lib/monacoSetup'

const MONACO_LANGUAGE = 'csharp'

configureMonaco()

/** Removes comments and literals so declarations inside them are not treated as overrides. */
function stripCommentsAndStrings(code: string): string {
  let result = ''
  let i = 0

  while (i < code.length) {
    const two = code.slice(i, i + 2)

    if (two === '//') {
      const end = code.indexOf('\n', i)
      i = end === -1 ? code.length : end
      result += ' '
      continue
    }

    if (two === '/*') {
      const end = code.indexOf('*/', i + 2)
      i = end === -1 ? code.length : end + 2
      result += ' '
      continue
    }

    if (code.startsWith('"""', i)) {
      const end = code.indexOf('"""', i + 3)
      i = end === -1 ? code.length : end + 3
      result += '""'
      continue
    }

    if (code[i] === '@' && code[i + 1] === '"') {
      i += 2
      while (i < code.length) {
        if (code[i] === '"' && code[i + 1] === '"') {
          i += 2
          continue
        }
        if (code[i] === '"') {
          i += 1
          break
        }
        i += 1
      }
      result += '""'
      continue
    }

    if (code[i] === '"') {
      i += 1
      while (i < code.length) {
        if (code[i] === '\\') {
          i += 2
          continue
        }
        if (code[i] === '"') {
          i += 1
          break
        }
        i += 1
      }
      result += '""'
      continue
    }

    if (code[i] === "'") {
      i += 1
      while (i < code.length) {
        if (code[i] === '\\') {
          i += 2
          continue
        }
        if (code[i] === "'") {
          i += 1
          break
        }
        i += 1
      }
      result += "''"
      continue
    }

    result += code[i]
    i += 1
  }

  return result
}

/** Names of methods already overridden in the editor, so the menu can disable them. */
function collectOverriddenMethodNames(code: string): Set<string> {
  const names = new Set<string>()
  const pattern = /\boverride\s+[^;{}()]*?\b([A-Za-z_]\w*)\s*\(/g

  for (const match of stripCommentsAndStrings(code).matchAll(pattern)) {
    names.add(match[1])
  }

  return names
}

function useMonacoCSharp(monaco: Monaco | null) {
  useEffect(() => {
    if (
      !monaco ||
      monaco.languages.getLanguages().some((language: { id: string }) => language.id === MONACO_LANGUAGE)
    ) {
      return
    }

    monaco.languages.register({ id: MONACO_LANGUAGE })
    monaco.languages.setMonarchTokensProvider(MONACO_LANGUAGE, {
      keywords: [
        'abstract', 'as', 'async', 'await', 'base', 'bool', 'break', 'case', 'catch', 'class', 'const',
        'continue', 'default', 'delegate', 'do', 'double', 'else', 'enum', 'event', 'explicit', 'extern',
        'false', 'finally', 'float', 'for', 'foreach', 'get', 'if', 'implicit', 'in', 'int', 'interface',
        'internal', 'is', 'lock', 'long', 'namespace', 'new', 'null', 'object', 'operator', 'out', 'override',
        'params', 'private', 'protected', 'public', 'readonly', 'ref', 'return', 'sealed', 'set', 'static',
        'string', 'struct', 'switch', 'this', 'throw', 'true', 'try', 'typeof', 'using', 'var', 'virtual',
        'void', 'while', 'yield',
      ],
      typeKeywords: ['bool', 'double', 'int', 'object', 'string', 'void'],
      operators: ['=', '>', '<', '!', '~', '?', ':', '==', '<=', '>=', '!=', '&&', '||', '++', '--', '+', '-', '*', '/', '&', '|', '^', '%', '<<', '>>', '=>'],
      symbols: /[=><!~?:&|+\-*/^%]+/,
      tokenizer: {
        root: [
          [/[a-zA-Z_]\w*/, { cases: { '@typeKeywords': 'type', '@keywords': 'keyword', '@default': 'identifier' } }],
          { include: '@whitespace' },
          [/[{}()[\]]/, '@brackets'],
          [/@symbols/, { cases: { '@operators': 'operator', '@default': '' } }],
          [/\d*\.\d+([eE][-+]?\d+)?[fFdD]?/, 'number.float'],
          [/\d+[lL]?/, 'number'],
          [/"([^"\\]|\\.)*$/, 'string.invalid'],
          [/"/, { token: 'string.quote', bracket: '@open', next: '@string' }],
          [/'[^\\']'/, 'string'],
        ],
        whitespace: [
          [/[ \t\r\n]+/, 'white'],
          [/\/\*/, 'comment', '@comment'],
          [/\/\/.*$/, 'comment'],
        ],
        comment: [
          [/[^/*]+/, 'comment'],
          [/\*\//, 'comment', '@pop'],
          [/[/*]/, 'comment'],
        ],
        string: [
          [/[^\\"]+/, 'string'],
          [/\\./, 'string.escape'],
          [/"/, { token: 'string.quote', bracket: '@close', next: '@pop' }],
        ],
      },
    })

    monaco.languages.setLanguageConfiguration(MONACO_LANGUAGE, {
      comments: { lineComment: '//', blockComment: ['/*', '*/'] },
      brackets: [
        ['{', '}'],
        ['[', ']'],
        ['(', ')'],
      ],
      autoClosingPairs: [
        { open: '{', close: '}' },
        { open: '[', close: ']' },
        { open: '(', close: ')' },
        { open: '"', close: '"' },
        { open: "'", close: "'" },
      ],
      indentationRules: {
        increaseIndentPattern: /^.*\{[^}"']*$/,
        decreaseIndentPattern: /^\s*\}/,
      },
    })
  }, [monaco])
}

export interface CodeEditorProps {
  value: string
  onChange: (value: string) => void
  diagnostics: CompileDiagnostic[]
  snippets: OverrideSnippet[]
  onRequestSnippets: () => void
  onCompile: () => void
  onRun: () => void
  onResetCode: () => void
  busyAction: 'compile' | 'run' | null
  problemsOpen: boolean
  hasCompileResult: boolean
  onToggleProblems: () => void
}

export function CodeEditor({
  value,
  onChange,
  diagnostics,
  snippets,
  onRequestSnippets,
  onCompile,
  onRun,
  onResetCode,
  busyAction,
  problemsOpen,
  hasCompileResult,
  onToggleProblems,
}: CodeEditorProps) {
  const [monacoInstance, setMonacoInstance] = useState<Monaco | null>(null)
  const editorRef = useRef<MonacoEditor.IStandaloneCodeEditor | null>(null)
  const markerOwner = useRef<string>('elevator-saga')
  const [menuOpen, setMenuOpen] = useState(false)
  const menuRef = useRef<HTMLDivElement | null>(null)
  const [snippetsRequested, setSnippetsRequested] = useState(false)
  const implementedOverrides = useMemo(() => collectOverriddenMethodNames(value), [value])
  const issueCount = diagnostics.length

  useMonacoCSharp(monacoInstance)

  const handleMount: OnMount = useCallback((editor, monaco) => {
    editorRef.current = editor
    setMonacoInstance(monaco)

    editor.addAction({
      id: 'generate-override',
      label: 'Generate overrideвЂ¦',
      keybindings: [monaco.KeyMod.CtrlCmd | monaco.KeyMod.Shift | monaco.KeyCode.KeyO],
      run: () => setMenuOpen(true),
    })
  }, [])

  useEffect(() => {
    if (menuOpen && !snippetsRequested) {
      setSnippetsRequested(true)
      onRequestSnippets()
    }
  }, [menuOpen, snippetsRequested, onRequestSnippets])

  useEffect(() => {
    if (!menuOpen) {
      return
    }

    const close = (event: MouseEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) {
        setMenuOpen(false)
      }
    }

    window.addEventListener('mousedown', close)
    return () => window.removeEventListener('mousedown', close)
  }, [menuOpen])

  // Push compile diagnostics into Monaco markers after every compile.
  useEffect(() => {
    const monaco = monacoInstance
    const model = editorRef.current?.getModel()
    if (!monaco || !model) {
      return
    }

    const markers = diagnostics
      .filter((diagnostic) => diagnostic.line > 0)
      .map((diagnostic) => ({
        severity:
          diagnostic.severity === 'error'
            ? monaco.MarkerSeverity.Error
            : diagnostic.severity === 'warning'
              ? monaco.MarkerSeverity.Warning
              : monaco.MarkerSeverity.Info,
        message: `${diagnostic.message} (${diagnostic.id})`,
        startLineNumber: diagnostic.line,
        startColumn: diagnostic.column,
        endLineNumber: Math.max(diagnostic.endLine, diagnostic.line),
        endColumn: Math.max(diagnostic.endColumn, diagnostic.column + 1),
      }))

    monaco.editor.setModelMarkers(model, markerOwner.current, markers)
  }, [diagnostics, monacoInstance])

  const insertSnippet = useCallback((snippet: OverrideSnippet) => {
    const editor = editorRef.current
    if (!editor) {
      return
    }

    const position = editor.getPosition()
    if (!position) {
      return
    }

    const model = editor.getModel()
    if (!model) {
      return
    }

    // Insert at the end of the class body rather than at the caret: that is where an
    // override realistically belongs, and it keeps the current typing position intact.
    const lastBrace = model.getValue().lastIndexOf('}')
    const insertOffset = lastBrace >= 0 ? model.getOffsetAt(model.getPositionAt(lastBrace)) : model.getValueLength()
    const target = model.getPositionAt(insertOffset)

    editor.executeEdits('generate-override', [
      {
        range: {
          startLineNumber: target.lineNumber,
          startColumn: target.column,
          endLineNumber: target.lineNumber,
          endColumn: target.column,
        },
        text: `\n    ${snippet.text.replace(/\n/g, '\n    ')}\n`,
        forceMoveMarkers: true,
      },
    ])

    editor.focus()
    setMenuOpen(false)
  }, [])

  const revealDiagnostic = useCallback((diagnostic: CompileDiagnostic) => {
    const editor = editorRef.current
    if (!editor || diagnostic.line < 1) {
      return
    }

    const position = { lineNumber: diagnostic.line, column: Math.max(1, diagnostic.column) }
    editor.setPosition(position)
    editor.revealPositionInCenter(position)
    editor.focus()
  }, [])

  return (
    <section className="editor-panel">
      <header className="editor-toolbar">
        <div className="editor-toolbar__title">
          <span>Controller.cs</span>
          <span className="editor-toolbar__hint">Ctrl+Shift+O opens the override menu</span>
        </div>

        <div className="editor-toolbar__actions">
          <div className="dropdown" ref={menuRef}>
            <button
              type="button"
              className="button button--ghost"
              onClick={() => setMenuOpen((open) => !open)}
              aria-haspopup="menu"
              aria-expanded={menuOpen}
            >
              Generate override …
            </button>

            {menuOpen && (
              <ul className="dropdown__menu" role="menu">
                {snippets.length === 0 && <li className="dropdown__empty">Loading signatures…</li>}
                {snippets.map((snippet) => {
                  const implemented = implementedOverrides.has(snippet.name)
                  return (
                    <li key={snippet.name}>
                      <button
                        type="button"
                        role="menuitem"
                        disabled={implemented}
                        title={implemented ? 'Already overridden in this file' : undefined}
                        onClick={() => insertSnippet(snippet)}
                      >
                        <span className="dropdown__name">{snippet.name}</span>
                        <span className="dropdown__signature">{snippet.signature}</span>
                        {implemented && <span className="dropdown__badge">already overridden</span>}
                      </button>
                    </li>
                  )
                })}
              </ul>
            )}
          </div>

          <button type="button" className="button button--ghost" onClick={onResetCode}>
            Reset code
          </button>

          <button type="button" className="button button--ghost" onClick={onToggleProblems} aria-expanded={problemsOpen} aria-controls="compiler-problems">
            Problems{issueCount > 0 ? ` (${issueCount})` : ''}
          </button>

          <button type="button" className="button" onClick={onCompile} disabled={busyAction !== null}>
            {busyAction === 'compile' ? 'Compiling…' : 'Compile'}
          </button>

          <button type="button" className="button button--primary" onClick={onRun} disabled={busyAction !== null}>
            {busyAction === 'run' ? 'Running…' : 'Run'}
          </button>
        </div>
      </header>

      <div className="editor-host">
        <Editor
          language={MONACO_LANGUAGE}
          theme="vs"
          value={value}
          onChange={(next) => onChange(next ?? '')}
          onMount={handleMount}
          options={{
            fontSize: 13,
            tabSize: 4,
            insertSpaces: true,
            minimap: { enabled: false },
            scrollBeyondLastLine: false,
            automaticLayout: true,
            renderWhitespace: 'selection',
            fontFamily: "'Cascadia Code', 'JetBrains Mono', Consolas, monospace",
            smoothScrolling: true,
          }}
        />
      </div>

      {problemsOpen && (
        <section className="problems-panel" id="compiler-problems" aria-label="Compiler problems">
          <header className="problems-panel__header">
            <span className="problems-panel__title">
              Problems
              {issueCount > 0 && <span className="problems-panel__count">{issueCount}</span>}
            </span>
            <button
              type="button"
              className="problems-panel__close"
              onClick={onToggleProblems}
              aria-label="Hide problems"
            >
              ×
            </button>
          </header>

          {diagnostics.length === 0 ? (
            <p className="problems-panel__empty">
              {hasCompileResult ? 'No problems found.' : 'Run or compile the code to see problems.'}
            </p>
          ) : (
            <ul className="problems-panel__list">
              {diagnostics.map((diagnostic, index) => (
                <li key={`${diagnostic.id}-${index}`}>
                  <button
                    type="button"
                    className={`problems-panel__item problems-panel__item--${diagnostic.severity}`}
                    onClick={() => revealDiagnostic(diagnostic)}
                  >
                    <span className="problems-panel__severity">{diagnostic.severity}</span>
                    <span className="problems-panel__message">{diagnostic.message}</span>
                    <span className="problems-panel__id">{diagnostic.id}</span>
                    <span className="problems-panel__location">
                      {diagnostic.line > 0 ? `${diagnostic.line}:${diagnostic.column}` : 'compiler'}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </section>
  )
}

