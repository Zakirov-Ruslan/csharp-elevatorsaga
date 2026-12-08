import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Editor, { type Monaco, type OnMount } from '@monaco-editor/react'
import type { IRange, Position, editor as MonacoEditor } from 'monaco-editor'
import {
  COLLECTION_COMPLETIONS,
  CSHARP_KEYWORDS,
  collectDeclaredVariables,
  collectOverriddenMethodNames,
  collectionElementType,
  resolveExpressionType,
} from '../lib/csharpSource'
import {
  codeBlock,
  enumDocumentation,
  enumMarkdown,
  memberDocumentation,
  memberMarkdown,
  typeDocumentation,
  typeMarkdown,
} from '../lib/apiDocs'
import type { ApiMember, ApiMetadata, CompileDiagnostic, OverrideSnippet } from '../lib/types'
import { configureMonaco } from '../lib/monacoSetup'

const MONACO_LANGUAGE = 'csharp'

const SEVERITIES = ['error', 'warning', 'info'] as const
type Severity = (typeof SEVERITIES)[number]

configureMonaco()

function methodSnippet(member: ApiMember): string {
  const parameters = member.parameters ?? []
  if (parameters.length === 0) {
    return `${member.name}()`
  }

  const placeholders = parameters.map(
    (parameter, index) => `\${${index + 1}:${parameter.default ?? parameter.name}}`,
  )
  return `${member.name}(${placeholders.join(', ')})`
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
  apiMetadata: ApiMetadata | null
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
  apiMetadata,
}: CodeEditorProps) {
  const [monacoInstance, setMonacoInstance] = useState<Monaco | null>(null)
  const editorRef = useRef<MonacoEditor.IStandaloneCodeEditor | null>(null)
  const markerOwner = useRef<string>('elevator-saga')
  const [menuOpen, setMenuOpen] = useState(false)
  const menuRef = useRef<HTMLDivElement | null>(null)
  const [snippetsRequested, setSnippetsRequested] = useState(false)
  const implementedOverrides = useMemo(() => collectOverriddenMethodNames(value), [value])
  const issueCount = diagnostics.length
  const [hiddenSeverities, setHiddenSeverities] = useState<Set<Severity>>(new Set())
  const severityCounts = useMemo(() => {
    const counts: Record<Severity, number> = { error: 0, warning: 0, info: 0 }
    for (const diagnostic of diagnostics) {
      counts[diagnostic.severity] += 1
    }
    return counts
  }, [diagnostics])
  const visibleDiagnostics = useMemo(
    () => diagnostics.filter((diagnostic) => !hiddenSeverities.has(diagnostic.severity)),
    [diagnostics, hiddenSeverities],
  )

  const toggleSeverity = useCallback((severity: Severity) => {
    setHiddenSeverities((current) => {
      const next = new Set(current)
      if (next.has(severity)) {
        next.delete(severity)
      } else {
        next.add(severity)
      }
      return next
    })
  }, [])

  useMonacoCSharp(monacoInstance)

  // Autocomplete is built from the Contracts metadata loaded once at boot.
  useEffect(() => {
    const monaco = monacoInstance
    if (!monaco || !apiMetadata) {
      return
    }

    const kinds = monaco.languages.CompletionItemKind
    const snippetRule = monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet
    const typesByName = new Map(apiMetadata.types.map((type) => [type.name, type]))
    const controllerProperties =
      typesByName
        .get('ElevatorControllerBase')
        ?.members.filter((member) => member.kind === 'property') ?? []

    const memberItems = (typeName: string, range: IRange) => {
      if (collectionElementType(typeName)) {
        return COLLECTION_COMPLETIONS.map((member, index) => ({
          label: member.name,
          kind: member.kind === 'method' ? kinds.Method : kinds.Property,
          insertText: member.snippet,
          insertTextRules: member.kind === 'method' ? snippetRule : undefined,
          detail: member.detail,
          range,
          sortText: `00${index}`,
        }))
      }

      const apiType = typesByName.get(typeName)
      if (!apiType) {
        return []
      }

      return apiType.members.map((member) => {
        const isMethod = member.kind === 'method'
        return {
          label: member.name,
          kind: isMethod ? kinds.Method : member.kind === 'event' ? kinds.Event : kinds.Property,
          insertText: isMethod ? methodSnippet(member) : member.name,
          insertTextRules: isMethod ? snippetRule : undefined,
          detail: member.signature,
          documentation: memberDocumentation(member),
          range,
          sortText: `00${member.name}`,
        }
      })
    }

    const generalItems = (
      range: IRange,
      declarations: Map<string, string>,
    ) => [
      ...Array.from(declarations, ([name, type]) => {
        const declared = typesByName.get(type)
        return {
          label: name,
          kind: kinds.Variable,
          insertText: name,
          detail: type,
          documentation: declared ? typeDocumentation(declared) : undefined,
          range,
          sortText: `00${name}`,
        }
      }),
      ...controllerProperties.map((member) => ({
        label: member.name,
        kind: kinds.Property,
        insertText: member.name,
        detail: member.signature,
        documentation: memberDocumentation(member),
        range,
        sortText: `01${member.name}`,
      })),
      ...apiMetadata.types.map((type) => ({
        label: type.name,
        kind: type.kind === 'interface' ? kinds.Interface : kinds.Class,
        insertText: type.name,
        detail: type.kind,
        documentation: typeDocumentation(type),
        range,
        sortText: `10${type.name}`,
      })),
      ...apiMetadata.enums.flatMap((enumType) => [
        {
          label: enumType.name,
          kind: kinds.Enum,
          insertText: enumType.name,
          detail: 'enum',
          documentation: enumDocumentation(enumType),
          range,
          sortText: `10${enumType.name}`,
        },
        ...enumType.values.map((value) => ({
          label: value,
          kind: kinds.EnumMember,
          insertText: value,
          detail: `${enumType.name}.${value}`,
          documentation: enumDocumentation(enumType),
          range,
          sortText: `11${value}`,
        })),
      ]),
      ...CSHARP_KEYWORDS.map((keyword) => ({
        label: keyword,
        kind: kinds.Keyword,
        insertText: keyword,
        range,
        sortText: `20${keyword}`,
      })),
    ]

    const provider = monaco.languages.registerCompletionItemProvider(MONACO_LANGUAGE, {
      triggerCharacters: ['.'],
      provideCompletionItems: (model: MonacoEditor.ITextModel, position: Position) => {
        const word = model.getWordUntilPosition(position)
        const range = new monaco.Range(
          position.lineNumber,
          word.startColumn,
          position.lineNumber,
          word.endColumn,
        )
        const lineBefore = model.getLineContent(position.lineNumber).slice(0, position.column - 1)
        const before = lineBefore.slice(0, lineBefore.length - word.word.length)
        const memberAccess =
          /([A-Za-z_]\w*(?:\([^()]*\))?(?:\s*\.\s*[A-Za-z_]\w*(?:\([^()]*\))?|\[\s*\d+\s*\])*)\s*\.\s*$/.exec(
            before,
          )
        const code = model.getValue()

        if (memberAccess) {
          const typeName = resolveExpressionType(memberAccess[1], collectDeclaredVariables(code), apiMetadata)
          return { suggestions: typeName ? memberItems(typeName, range) : [] }
        }

        return { suggestions: generalItems(range, collectDeclaredVariables(code)) }
      },
    })

    const hoverProvider = monaco.languages.registerHoverProvider(MONACO_LANGUAGE, {
      provideHover: (model: MonacoEditor.ITextModel, position: Position) => {
        const word = model.getWordAtPosition(position)
        if (!word) {
          return null
        }

        const range = new monaco.Range(
          position.lineNumber,
          word.startColumn,
          position.lineNumber,
          word.endColumn,
        )
        const lineBefore = model.getLineContent(position.lineNumber).slice(0, word.startColumn - 1)
        const declarations = collectDeclaredVariables(model.getValue())

        if (/\s*\.\s*$/.test(lineBefore)) {
          const expression = lineBefore.replace(/\s*\.\s*$/, '')
          const memberAccess =
            /([A-Za-z_]\w*(?:\([^()]*\))?(?:\s*\.\s*[A-Za-z_]\w*(?:\([^()]*\))?|\[\s*\d+\s*\])*)\s*$/.exec(
              expression,
            )
          if (!memberAccess) {
            return null
          }

          const typeName = resolveExpressionType(memberAccess[1], declarations, apiMetadata)
          if (!typeName) {
            return null
          }

          if (collectionElementType(typeName)) {
            const collectionMember = COLLECTION_COMPLETIONS.find(
              (candidate) => candidate.name === word.word,
            )
            return collectionMember
              ? { range, contents: [{ value: codeBlock(collectionMember.detail) }] }
              : null
          }

          const member = typesByName
            .get(typeName)
            ?.members.find((candidate) => candidate.name === word.word)
          return member ? { range, contents: [{ value: memberMarkdown(member) }] } : null
        }

        const type = typesByName.get(word.word)
        if (type) {
          return { range, contents: [{ value: typeMarkdown(type) }] }
        }

        if (word.word === 'this') {
          const controller = typesByName.get('ElevatorControllerBase')
          return controller ? { range, contents: [{ value: typeMarkdown(controller) }] } : null
        }

        const enumType = apiMetadata.enums.find((candidate) => candidate.name === word.word)
        if (enumType) {
          return { range, contents: [{ value: enumMarkdown(enumType) }] }
        }

        const enumValue = apiMetadata.enums.find((candidate) => candidate.values.includes(word.word))
        if (enumValue) {
          const blocks = [codeBlock(`${enumValue.name}.${word.word}`)]
          if (enumValue.summary) {
            blocks.push(enumValue.summary)
          }
          return { range, contents: [{ value: blocks.join('\n\n') }] }
        }

        const declaredType = declarations.get(word.word)
        if (declaredType) {
          const declared = typesByName.get(declaredType)
          const blocks = [codeBlock(`${declaredType} ${word.word}`)]
          if (declared?.summary) {
            blocks.push(declared.summary)
          }
          return { range, contents: [{ value: blocks.join('\n\n') }] }
        }

        return null
      },
    })

    return () => {
      provider.dispose()
      hoverProvider.dispose()
    }
  }, [apiMetadata, monacoInstance])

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
            <div className="problems-panel__summary">
              <span className="problems-panel__title">
                Problems
                {issueCount > 0 && <span className="problems-panel__count">{issueCount}</span>}
              </span>

              {issueCount > 0 &&
                SEVERITIES.map((severity) => {
                  const hidden = hiddenSeverities.has(severity)
                  return (
                    <button
                      key={severity}
                      type="button"
                      className={`problems-panel__filter problems-panel__filter--${severity}${hidden ? ' is-off' : ''}`}
                      aria-pressed={!hidden}
                      title={`${hidden ? 'Show' : 'Hide'} ${severity} messages`}
                      onClick={() => toggleSeverity(severity)}
                    >
                      {severity} {severityCounts[severity]}
                    </button>
                  )
                })}
            </div>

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
          ) : visibleDiagnostics.length === 0 ? (
            <p className="problems-panel__empty">All problems are hidden by the current filter.</p>
          ) : (
            <ul className="problems-panel__list">
              {visibleDiagnostics.map((diagnostic, index) => (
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

