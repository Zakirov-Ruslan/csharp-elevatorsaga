import * as monaco from 'monaco-editor/editor/editor.api'
// editor.api ships the widget without editor contributions, so features used by the editor
// (autocomplete, snippet insertion, hover tooltips) have to be imported explicitly.
import 'monaco-editor/editor/contrib/suggest/browser/suggestController'
import 'monaco-editor/editor/contrib/snippet/browser/snippetController2'
import 'monaco-editor/editor/contrib/hover/browser/hoverContribution'
import { loader } from '@monaco-editor/react'
import EditorWorker from 'monaco-editor/editor/editor.worker?worker'

// Import the editor API rather than the full bundle: the latter registers every built-in
// language (Solidity, Freemarker, …) and roughly quadruples the chunk. Player code is C#,
// so the only language support needed is the Monarch tokenizer registered by the editor.
let configured = false

export function configureMonaco() {
  if (configured) {
    return
  }

  configured = true

  self.MonacoEnvironment = {
    getWorker() {
      return new EditorWorker()
    },
  }

  loader.config({ monaco })
}
