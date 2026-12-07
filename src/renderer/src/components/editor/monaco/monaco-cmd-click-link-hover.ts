import * as monaco from 'monaco-editor'
import { definitionExistsAt } from '../code-intelligence/code-intelligence-editor-actions'

const LINK_CLASS = 'orca-cmd-click-link'
const CACHE_LIMIT = 200

type HoverPosition = { lineNumber: number; column: number }

function isModifierPressed(event: KeyboardEvent | MouseEvent): boolean {
  return event.metaKey || event.ctrlKey
}

/** IDEA-style Cmd/Ctrl hover: underline identifiers that resolve to a workspace definition. */
export function installMonacoCmdClickLinkHover(
  editor: monaco.editor.IStandaloneCodeEditor,
  isEnabled: () => boolean
): () => void {
  const decorations = editor.createDecorationsCollection([])
  const cache = new Map<string, boolean>()
  let hover: HoverPosition | null = null
  let modifierDown = false
  let currentKey: string | null = null
  let requestId = 0

  const clear = (): void => {
    requestId += 1
    currentKey = null
    decorations.clear()
  }

  const update = async (): Promise<void> => {
    if (!modifierDown || !hover || !isEnabled()) {
      clear()
      return
    }
    const model = editor.getModel()
    if (!model) {
      clear()
      return
    }
    const word = model.getWordAtPosition(hover)
    if (!word) {
      clear()
      return
    }
    const key = `${model.uri.toString()}:${model.getVersionId()}:${hover.lineNumber}:${word.startColumn}:${word.endColumn}`
    if (key === currentKey) {
      return
    }
    currentKey = key
    const id = ++requestId
    decorations.clear()
    let exists = cache.get(key)
    if (exists === undefined) {
      exists = await definitionExistsAt(editor, {
        line: hover.lineNumber,
        column: hover.column
      }).catch(() => false)
      if (cache.size >= CACHE_LIMIT) {
        cache.clear()
      }
      cache.set(key, exists)
    }
    if (id !== requestId || !modifierDown || !hover) {
      return
    }
    const currentWord = editor.getModel()?.getWordAtPosition(hover)
    if (!currentWord || currentWord.startColumn !== word.startColumn) {
      return
    }
    if (exists) {
      decorations.set([
        {
          range: new monaco.Range(
            hover.lineNumber,
            word.startColumn,
            hover.lineNumber,
            word.endColumn
          ),
          options: { inlineClassName: LINK_CLASS }
        }
      ])
    }
  }

  const onMouseMove = editor.onMouseMove((event) => {
    hover = event.target.position
      ? { lineNumber: event.target.position.lineNumber, column: event.target.position.column }
      : null
    if (!modifierDown) {
      return
    }
    void update()
  })
  const onMouseLeave = editor.onMouseLeave(() => {
    hover = null
    if (modifierDown) {
      clear()
    }
  })
  const onContentChange = editor.onDidChangeModelContent(() => {
    cache.clear()
    clear()
  })
  const onKeyDown = (event: KeyboardEvent): void => {
    if (!isModifierPressed(event)) {
      return
    }
    if (event.repeat || modifierDown) {
      return
    }
    modifierDown = true
    void update()
  }
  const onKeyUp = (event: KeyboardEvent): void => {
    if (!event.metaKey && !event.ctrlKey) {
      modifierDown = false
      clear()
    }
  }
  const onBlur = (): void => {
    modifierDown = false
    clear()
  }
  window.addEventListener('keydown', onKeyDown, true)
  window.addEventListener('keyup', onKeyUp, true)
  window.addEventListener('blur', onBlur)
  return () => {
    window.removeEventListener('keydown', onKeyDown, true)
    window.removeEventListener('keyup', onKeyUp, true)
    window.removeEventListener('blur', onBlur)
    onMouseMove.dispose()
    onMouseLeave.dispose()
    onContentChange.dispose()
    decorations.clear()
  }
}
