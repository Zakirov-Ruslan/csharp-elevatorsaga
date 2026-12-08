import { useCallback, useEffect, useRef, useState } from 'react'
import Editor, { type Monaco, type OnMount } from '@monaco-editor/react'
import type { editor as MonacoEditor } from 'monaco-editor'
import type { CompileDiagnostic, OverrideSnippet } from '../lib/types'
import { configureMonaco } from '../lib/monacoSetup'

const MONACO_LANGUAGE = 'csharp'

configureMonaco()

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
  onApply: () => void
  busy: boolean
}

export function CodeEditor({
  value,
  onChange,
  diagnostics,
  snippets,
  onRequestSnippets,
  onApply,
  busy,
}: CodeEditorProps) {
  const [monacoInstance, setMonacoInstance] = useState<Monaco | null>(null)
  const editorRef = useRef<MonacoEditor.IStandaloneCodeEditor | null>(null)
  const markerOwner = useRef<string>('elevator-saga')
  const [menuOpen, setMenuOpen] = useState(false)
  const menuRef = useRef<HTMLDivElement | null>(null)
  const [snippetsRequested, setSnippetsRequested] = useState(false)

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
              Generate override в–ѕ
            </button>

            {menuOpen && (
              <ul className="dropdown__menu" role="menu">
                {snippets.length === 0 && <li className="dropdown__empty">Loading signaturesвЂ¦</li>}
                {snippets.map((snippet) => (
                  <li key={snippet.name}>
                    <button type="button" role="menuitem" onClick={() => insertSnippet(snippet)}>
                      <span className="dropdown__name">{snippet.name}</span>
                      <span className="dropdown__signature">{snippet.signature}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <button type="button" className="button button--primary" onClick={onApply} disabled={busy}>
            {busy ? 'RunningвЂ¦' : 'Run'}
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
    </section>
  )
}

