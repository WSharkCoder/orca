import type { Dispatch, MutableRefObject, SetStateAction } from 'react'
import * as monaco from 'monaco-editor'
import type { editor } from 'monaco-editor'
import { toast } from 'sonner'
import { useAppStore } from '@/store/index'
import { translate } from '@/i18n/i18n'
import { getMonacoCodebaseSearchQuery } from './monaco-codebase-search'
import { formatSelectionReference } from '../contextual-copy/selection-copy'
import { openAddToChatMenuAt } from '../../native-chat/selection-quotes/add-to-chat-point-menu'
import { formatNativeChatQuote } from '../../../../../shared/native-chat/input/quotes/native-chat-quote-selection'
import { getDiffCommentPopoverLeft } from '../../diff-comments/diff-comment-popover-position'
import {
  editorShortcutMatches,
  installEditorAddReviewNoteShortcut,
  installEditorSaveShortcut,
  installMonacoEditorFindShortcut
} from '../commands/editor-shortcuts'
import {
  getMonacoMarkdownSelectionAnnotationTarget,
  type MonacoMarkdownSelectionAnnotationTarget
} from '../markdown-source-tools/monaco/monaco-markdown-selection-annotation'
import { handleMonacoLargeTextPaste, MONACO_PASTE_MAX_BYTES } from './monaco-large-text-paste'
import { installMonacoBreakpointGlyphs } from './monaco-breakpoint-glyphs'
import { installMonacoCmdClickLinkHover } from './monaco-cmd-click-link-hover'
import type { MarkdownCommentPopoverState } from '../markdown-source-tools/monaco/use-monaco-markdown-annotations'
import type { MonacoEditorPropsRef } from './monaco-editor-mount-params'
import {
  findReferences,
  goToSpringBean,
  navigateToDefinition,
  showFileSymbols
} from '../code-intelligence/code-intelligence-editor-actions'

type MonacoEditorInputBindingsParams = {
  editorInstance: editor.IStandaloneCodeEditor
  worktreeId: string | undefined
  filePath: string
  editorContainerRef: MutableRefObject<HTMLDivElement | null>
  propsRef: MonacoEditorPropsRef
  readOnlyRef: MutableRefObject<boolean>
  commentPopoverRef: MutableRefObject<MarkdownCommentPopoverState | null>
  shouldShowMarkdownAnnotationsRef: MutableRefObject<boolean>
  setCommentPopover: Dispatch<SetStateAction<MarkdownCommentPopoverState | null>>
  setSelectionAnnotationTarget: Dispatch<
    SetStateAction<MonacoMarkdownSelectionAnnotationTarget | null>
  >
}

// Share teardown so editor disposal preserves shortcut and paste cleanup order.
export function installMonacoEditorInputBindings(params: MonacoEditorInputBindingsParams): {
  disposeInputBindings: () => void
} {
  const {
    editorInstance,
    worktreeId,
    filePath,
    editorContainerRef,
    propsRef,
    readOnlyRef,
    commentPopoverRef,
    shouldShowMarkdownAnnotationsRef,
    setCommentPopover,
    setSelectionAnnotationTarget
  } = params

  const editorDomNode = editorInstance.getContainerDomNode()
  const codeLanguage = (): boolean =>
    ['java', 'kotlin', 'groovy'].includes(propsRef.current.language)
  const disposeCmdClickHover = installMonacoCmdClickLinkHover(editorInstance, codeLanguage)
  const disposeBreakpointGlyphs = installMonacoBreakpointGlyphs(
    editorInstance,
    worktreeId,
    filePath
  )
  const pasteCaptureNode = editorContainerRef.current ?? editorDomNode
  const cleanupSaveShortcut = installEditorSaveShortcut(editorDomNode, () => {
    const value = editorInstance.getValue()
    propsRef.current.onSave(value)
  })
  const cleanupFindShortcut = installMonacoEditorFindShortcut(editorInstance)
  const cleanupAddReviewNoteShortcut = installEditorAddReviewNoteShortcut(editorDomNode, () => {
    // Preserve open drafts during same-tick chords before the composer guard mounts.
    if (commentPopoverRef.current) {
      return true
    }
    if (!shouldShowMarkdownAnnotationsRef.current) {
      return false
    }
    // Read the live selection because the rendered annotation target lags by one render.
    const target = getMonacoMarkdownSelectionAnnotationTarget(
      editorInstance,
      editorInstance.getSelection(),
      getDiffCommentPopoverLeft(editorInstance, editorContainerRef.current) ?? undefined
    )
    if (!target) {
      return false
    }
    commentPopoverRef.current = target
    setCommentPopover(target)
    setSelectionAnnotationTarget(null)
    return true
  })
  const searchInFilesAction = editorInstance.addAction({
    id: 'orca.searchInFiles',
    label: translate('auto.components.editor.MonacoEditor.fd68ae03b3', 'Search in Files'),
    contextMenuGroupId: 'navigation',
    contextMenuOrder: 2,
    run: () => {
      if (!worktreeId) {
        return
      }
      const query = getMonacoCodebaseSearchQuery(
        editorInstance.getModel(),
        editorInstance.getSelection(),
        editorInstance.getPosition()
      )
      if (!query) {
        return
      }
      const state = useAppStore.getState()
      state.showRightSidebarSearch({ query })
    }
  })
  const addToChatAction = editorInstance.addAction({
    id: 'orca.addSelectionToChat',
    label: translate('components.native-chat.addSelectionToChat', 'Add to chat'),
    precondition: 'editorHasSelection',
    contextMenuGroupId: '9_cutcopypaste',
    contextMenuOrder: 5,
    run: () => {
      const model = editorInstance.getModel()
      // Every cursor's range, in document order, so a multi-cursor or column selection keeps them all.
      const selections = (editorInstance.getSelections() ?? [])
        .filter((selection) => !selection.isEmpty())
        .sort((a, b) => a.startLineNumber - b.startLineNumber || a.startColumn - b.startColumn)
      const last = selections.at(-1)
      if (!worktreeId || !model || !last) {
        return
      }
      const reference = selections
        .map((selection) =>
          formatSelectionReference({
            relativePath: propsRef.current.relativePath,
            language: propsRef.current.language,
            selection,
            selectedText: model.getValueInRange(selection)
          })
        )
        .join('\n\n')
      // The target list opens under the end of the last range, where the user's eye already is.
      const visible = editorInstance.getScrolledVisiblePosition(last.getEndPosition())
      const box = editorDomNode.getBoundingClientRect()
      openAddToChatMenuAt({
        worktreeId,
        quote: formatNativeChatQuote(reference),
        launchSource: 'native_chat',
        x: box.left + (visible?.left ?? 0),
        y: box.top + (visible ? visible.top + visible.height : 0)
      })
    }
  })
  const goToDefinitionAction = editorInstance.addAction({
    id: 'orca.goToDefinition',
    label: translate('codeIntelligence.action.goToDefinition', 'Go to Definition'),
    contextMenuGroupId: 'navigation',
    contextMenuOrder: 3,
    run: () => {
      if (codeLanguage()) {
        void navigateToDefinition(editorInstance)
      }
    }
  })
  const findUsagesAction = editorInstance.addAction({
    id: 'orca.findUsages',
    label: translate('codeIntelligence.action.findUsages', 'Find Usages'),
    contextMenuGroupId: 'navigation',
    contextMenuOrder: 4,
    run: () => {
      if (codeLanguage()) {
        void findReferences(editorInstance)
      }
    }
  })
  const goToSpringBeanAction = editorInstance.addAction({
    id: 'orca.goToSpringBean',
    label: translate('codeIntelligence.action.goToSpringBean', 'Go to Spring Bean'),
    contextMenuGroupId: 'navigation',
    contextMenuOrder: 5,
    run: () => {
      if (codeLanguage()) {
        void goToSpringBean(editorInstance)
      }
    }
  })
  const fileSymbolsAction = editorInstance.addAction({
    id: 'orca.fileSymbols',
    label: translate('codeIntelligence.action.fileSymbols', 'Go to File Symbol'),
    contextMenuGroupId: 'navigation',
    contextMenuOrder: 6,
    run: () => {
      showFileSymbols(editorInstance)
    }
  })
  const onCodeIntelligenceKeyDown = (event: KeyboardEvent): void => {
    if (event.repeat || event.isComposing || !codeLanguage()) {
      return
    }
    if (editorShortcutMatches('editor.goToDefinition', event)) {
      event.preventDefault()
      event.stopPropagation()
      void navigateToDefinition(editorInstance)
    } else if (editorShortcutMatches('editor.findUsages', event)) {
      event.preventDefault()
      event.stopPropagation()
      void findReferences(editorInstance)
    } else if (editorShortcutMatches('editor.fileSymbols', event)) {
      event.preventDefault()
      event.stopPropagation()
      showFileSymbols(editorInstance)
    } else if (editorShortcutMatches('editor.workspaceSymbols', event)) {
      event.preventDefault()
      event.stopPropagation()
      useAppStore.getState().openModal('code-symbol-picker')
    } else if (editorShortcutMatches('editor.goToSpringBean', event)) {
      event.preventDefault()
      event.stopPropagation()
      void goToSpringBean(editorInstance)
    }
  }
  editorDomNode.addEventListener('keydown', onCodeIntelligenceKeyDown, true)
  const codeIntelligenceMouseSub = editorInstance.onMouseDown((event) => {
    if (
      !codeLanguage() ||
      event.event.rightButton ||
      !(event.event.metaKey || event.event.ctrlKey) ||
      event.target.type !== monaco.editor.MouseTargetType.CONTENT_TEXT
    ) {
      return
    }
    const target = event.target.position
    if (!target) {
      return
    }
    event.event.preventDefault()
    event.event.stopPropagation()
    // Monaco updates the caret on mouseup, so a mousedown definition request must use the pointer position.
    void navigateToDefinition(editorInstance, {
      silentNoResult: true,
      position: { line: target.lineNumber, column: target.column }
    })
  })
  const onLargeTextPaste = (event: ClipboardEvent): void => {
    if (!event.composedPath().includes(editorDomNode)) {
      return
    }
    // Why: chunking re-serializes the document per chunk via @monaco-editor/react's onChange, so only enforce the cap.
    handleMonacoLargeTextPaste(editorInstance, event, {
      readOnly: readOnlyRef.current,
      directMaxBytes: MONACO_PASTE_MAX_BYTES,
      onPasteResult: (result) => {
        if (result.status === 'rejected' && result.reason === 'too-large') {
          toast.error(
            translate(
              'auto.components.editor.MonacoEditor.largePasteTooLarge',
              'Paste is too large.'
            )
          )
        }
      }
    })
  }
  pasteCaptureNode.addEventListener('paste', onLargeTextPaste, { capture: true })

  return {
    disposeInputBindings: () => {
      cleanupSaveShortcut()
      cleanupFindShortcut()
      cleanupAddReviewNoteShortcut()
      pasteCaptureNode.removeEventListener('paste', onLargeTextPaste, { capture: true })
      editorDomNode.removeEventListener('keydown', onCodeIntelligenceKeyDown, true)
      codeIntelligenceMouseSub.dispose()
      searchInFilesAction.dispose()
      addToChatAction.dispose()
      goToDefinitionAction.dispose()
      findUsagesAction.dispose()
      goToSpringBeanAction.dispose()
      fileSymbolsAction.dispose()
      disposeCmdClickHover()
      disposeBreakpointGlyphs()
    }
  }
}
