import * as monaco from 'monaco-editor/editor/editor.api'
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
