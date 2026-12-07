import * as monaco from 'monaco-editor'
import type { JavaDebugVariable } from '../../../../../shared/java-tooling/debug/java-debug-protocol'
import { useAppStore } from '@/store'
import { translate } from '@/i18n/i18n'
import { methodBreakpointAtCursor } from '../panel/java-breakpoint-target'

const DEBUGGABLE_EXTENSIONS = new Set(['java', 'kt', 'groovy', 'gy', 'gvy'])

function isDebuggable(filePath: string): boolean {
  return DEBUGGABLE_EXTENSIONS.has(filePath.split('.').at(-1)?.toLowerCase() ?? '')
}

function sourceName(filePath: string): string {
  return filePath.split(/[\\/]/).at(-1) ?? filePath
}

function inlineValue(value: string): string {
  const reference = /^([\w.$]+) @(\d+)$/.exec(value)
  return reference ? `${reference[1].split('.').at(-1)}#${reference[2]}` : value
}

function inlineValues(variables: readonly JavaDebugVariable[]): string {
  return [...variables]
    .filter((variable) => variable.name !== 'this')
    .sort(
      (left, right) =>
        Number(left.typeName.endsWith('String')) - Number(right.typeName.endsWith('String'))
    )
    .slice(0, 4)
    .map((variable) => `${variable.name}: ${inlineValue(variable.value)}`)
    .join('   ')
    .slice(0, 260)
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
    const state = useAppStore.getState()
    const breakpoints =
      state.javaBreakpointsByWorktree[worktreeId]?.filter(
        (breakpoint) => breakpoint.filePath === filePath && breakpoint.kind !== 'exception'
      ) ?? []
    const methodLines = new Set(
      breakpoints.filter((breakpoint) => breakpoint.kind === 'method').map((item) => item.line)
    )
    const glyphs = breakpoints.filter(
      (breakpoint) => breakpoint.kind === 'method' || !methodLines.has(breakpoint.line)
    )
    const debugLocation = state.javaDebugLocationByWorktree[worktreeId]
    const muted = state.javaDebugMutedByWorktree[worktreeId] ?? false
    const executionLine =
      debugLocation && debugLocation.sourceName === sourceName(filePath) ? debugLocation.line : null
    const currentValues = state.javaDebugVariablesByWorktree[worktreeId] ?? []
    const inlay = executionLine ? inlineValues(currentValues) : ''
    const inlayColumn =
      executionLine != null ? (editor.getModel()?.getLineMaxColumn(executionLine) ?? 1) : 1
    decorations.set([
      // Why: Monaco collapses the glyph lane to zero without a decoration, hiding the click target.
      {
        range: new monaco.Range(1, 1, 1, 1),
        options: { glyphMarginClassName: 'editor-breakpoint-glyph-lane' }
      },
      ...(executionLine
        ? [
            {
              range: new monaco.Range(executionLine, 1, executionLine, 1),
              options: {
                isWholeLine: true,
                className: 'orca-java-debug-current-line'
              }
            }
          ]
        : []),
      ...(executionLine && inlay
        ? [
            {
              range: new monaco.Range(executionLine, inlayColumn, executionLine, inlayColumn),
              options: {
                showIfCollapsed: true,
                after: {
                  content: `   ${inlay}`,
                  inlineClassName: 'orca-java-debug-inline-values'
                }
              }
            }
          ]
        : []),
      ...glyphs.map((breakpoint) => ({
        range: new monaco.Range(breakpoint.line, 1, breakpoint.line, 1),
        options: {
          glyphMarginClassName: [
            'editor-breakpoint-glyph',
            breakpoint.kind === 'method' && 'editor-breakpoint-glyph--method',
            !breakpoint.enabled && 'editor-breakpoint-glyph--disabled',
            breakpoint.enabled && muted && 'editor-breakpoint-glyph--muted'
          ]
            .filter(Boolean)
            .join(' '),
          glyphMarginHoverMessage: {
            value:
              breakpoint.kind === 'method'
                ? `Method breakpoint ${breakpoint.className ?? ''}.${breakpoint.methodName ?? ''}`
                : translate(
                    'javaTooling.debug.lineBreakpointHover',
                    'Line breakpoint at {{location}} · Right-click the line number for options',
                    { location: `${sourceName(filePath)}:${breakpoint.line}` }
                  )
          }
        }
      }))
    ])
  }
  render()
  const pendingLines = new Set<number>()
  const toggleAtLineAsync = async (line: number): Promise<void> => {
    const state = useAppStore.getState()
    const existingMethod = (state.javaBreakpointsByWorktree[worktreeId] ?? []).find(
      (breakpoint) =>
        breakpoint.kind === 'method' && breakpoint.filePath === filePath && breakpoint.line === line
    )
    if (existingMethod) {
      state.toggleJavaBreakpoint(worktreeId, existingMethod)
      return
    }
    const rootPath = state.getKnownWorktreeById(worktreeId)?.path ?? ''
    if (rootPath) {
      const target = await methodBreakpointAtCursor({
        worktreeId,
        rootPath,
        filePath,
        line
      }).catch(() => null)
      if (target && target.line === line) {
        useAppStore.getState().toggleJavaBreakpoint(worktreeId, {
          kind: 'method',
          filePath,
          line: target.line,
          sourceName: sourceName(filePath),
          className: target.className,
          methodName: target.methodName,
          enabled: true
        })
        return
      }
    }
    useAppStore.getState().toggleJavaBreakpoint(worktreeId, {
      kind: 'line',
      filePath,
      line,
      sourceName: sourceName(filePath),
      enabled: true
    })
  }
  const toggleAtLine = (line: number): void => {
    if (pendingLines.has(line)) {
      return
    }
    pendingLines.add(line)
    void toggleAtLineAsync(line).finally(() => pendingLines.delete(line))
  }
  const domNode = editor.getDomNode()
  domNode?.classList.add('editor-breakpoint-gutter')
  const setCursor = (line: number): void => {
    useAppStore.getState().setJavaEditorCursor(worktreeId, { filePath, line })
  }
  const position = editor.getPosition()
  if (position) {
    setCursor(position.lineNumber)
  }
  const cursor = editor.onDidChangeCursorPosition((event) => {
    setCursor(event.position.lineNumber)
  })
  const focus = editor.onDidFocusEditorText(() => {
    const current = editor.getPosition()
    if (current) {
      setCursor(current.lineNumber)
    }
  })
  editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.F8, () => {
    const position = editor.getPosition()
    if (position) {
      toggleAtLine(position.lineNumber)
    }
  })
  const unsubscribe = useAppStore.subscribe((state, previous) => {
    if (
      state.javaBreakpointsByWorktree !== previous.javaBreakpointsByWorktree ||
      state.javaDebugMutedByWorktree !== previous.javaDebugMutedByWorktree ||
      state.javaDebugLocationByWorktree !== previous.javaDebugLocationByWorktree ||
      state.javaDebugVariablesByWorktree !== previous.javaDebugVariablesByWorktree
    ) {
      render()
    }
  })
  const mouse = editor.onMouseDown((event) => {
    const targetType = event.target.type
    if (
      targetType !== monaco.editor.MouseTargetType.GUTTER_GLYPH_MARGIN &&
      targetType !== monaco.editor.MouseTargetType.GUTTER_LINE_NUMBERS
    ) {
      return
    }
    // Right-click opens the gutter menu; toggling here would silently remove a breakpoint.
    if (!event.event.leftButton) {
      return
    }
    const line = event.target.position?.lineNumber
    if (!line) {
      return
    }
    event.event.preventDefault()
    toggleAtLine(line)
  })
  return () => {
    mouse.dispose()
    cursor.dispose()
    focus.dispose()
    unsubscribe()
    decorations.clear()
    domNode?.classList.remove('editor-breakpoint-gutter')
  }
}
