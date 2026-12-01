import * as monaco from 'monaco-editor'
import { useAppStore } from '@/store'

const DEBUGGABLE_EXTENSIONS = new Set(['java', 'kt', 'groovy', 'gy', 'gvy'])

function isDebuggable(filePath: string): boolean {
  return DEBUGGABLE_EXTENSIONS.has(filePath.split('.').at(-1)?.toLowerCase() ?? '')
}

function sourceName(filePath: string): string {
  return filePath.split(/[\\/]/).at(-1) ?? filePath
}

/** IDEA-style red gutter dots; clicking the glyph margin toggles a breakpoint for the worktree. */
export function installMonacoBreakpointGlyphs(
  editor: monaco.editor.IStandaloneCodeEditor,
  worktreeId: string | undefined,
  filePath: string
): () => void {
  if (!worktreeId || !isDebuggable(filePath)) {
    return () => {}
  }
  const decorations = editor.createDecorationsCollection([])
  const render = (): void => {
    const breakpoints =
      useAppStore
        .getState()
        .javaBreakpointsByWorktree[worktreeId]?.filter(
          (breakpoint) => breakpoint.filePath === filePath
        ) ?? []
    decorations.set([
      // Why: Monaco collapses the glyph lane to zero without a decoration, hiding the click target.
      {
        range: new monaco.Range(1, 1, 1, 1),
        options: { glyphMarginClassName: 'editor-breakpoint-glyph-lane' }
      },
      ...breakpoints.map((breakpoint) => ({
        range: new monaco.Range(breakpoint.line, 1, breakpoint.line, 1),
        options: {
          glyphMarginClassName: breakpoint.enabled
            ? 'editor-breakpoint-glyph'
            : 'editor-breakpoint-glyph editor-breakpoint-glyph--disabled',
          glyphMarginHoverMessage: {
            value: `Breakpoint at ${sourceName(filePath)}:${breakpoint.line}`
          }
        }
      }))
    ])
  }
  render()
  const unsubscribe = useAppStore.subscribe((state, previous) => {
    if (state.javaBreakpointsByWorktree !== previous.javaBreakpointsByWorktree) {
      render()
    }
  })
  const mouse = editor.onMouseDown((event) => {
    if (event.target.type !== monaco.editor.MouseTargetType.GUTTER_GLYPH_MARGIN) {
      return
    }
    const line = event.target.position?.lineNumber
    if (!line) {
      return
    }
    event.event.preventDefault()
    useAppStore.getState().toggleJavaBreakpoint(worktreeId, {
      filePath,
      line,
      sourceName: sourceName(filePath),
      enabled: true
    })
  })
  return () => {
    mouse.dispose()
    unsubscribe()
    decorations.clear()
  }
}
