import type { editor as MonacoEditor } from 'monaco-editor'
import { toast } from 'sonner'
import { translate } from '@/i18n/i18n'
import type { CodeLocation } from '../../../../../shared/code-intelligence/symbols/code-location'
import type { SpringBean } from '../../../../../shared/code-intelligence/spring/spring-bean'
import { isDirtyFile, workspaceContextForModel } from './workspace-context'
import { showCodeNavigation, type CodeNavigationItem } from './navigation/code-navigation'

function fileName(filePath: string): string {
  const parts = filePath.split(/[\\/]/)
  return parts.at(-1) ?? filePath
}

function locationItem(
  id: string,
  location: CodeLocation,
  label: string,
  detail: string
): CodeNavigationItem {
  return { id, label, detail, location }
}

function beanItem(bean: SpringBean): CodeNavigationItem {
  return {
    id: bean.key,
    label: bean.name,
    detail: `${bean.typeText} · ${bean.annotations.join(', ')} · ${fileName(bean.filePath)}:${bean.range.startLine}`,
    location: {
      filePath: bean.filePath,
      range: bean.nameRange,
      kind: 'class'
    }
  }
}

async function queryContext(
  editor: MonacoEditor.IStandaloneCodeEditor,
  positionOverride?: { line: number; column: number }
) {
  const model = editor.getModel()
  const position = positionOverride ?? editor.getPosition()
  if (!model || !position) {
    return null
  }
  const context = workspaceContextForModel(model.uri)
  if (!context) {
    return null
  }
  return {
    context,
    model,
    position:
      'line' in position ? position : { line: position.lineNumber, column: position.column },
    content: isDirtyFile(context.filePath) ? model.getValue() : undefined
  }
}

async function queryDefinition(
  editor: MonacoEditor.IStandaloneCodeEditor,
  position?: { line: number; column: number }
) {
  const query = await queryContext(editor, position)
  if (!query) {
    return null
  }
  const result = await window.api.codeIntelligence.definition({
    worktreeId: query.context.worktreeId,
    rootPath: query.context.rootPath,
    filePath: query.context.filePath,
    position: query.position,
    content: query.content
  })
  return {
    query,
    targets: result.type === 'definition' ? result.result.targets : []
  }
}

export async function definitionExistsAt(
  editor: MonacoEditor.IStandaloneCodeEditor,
  position: { line: number; column: number }
): Promise<boolean> {
  const result = await queryDefinition(editor, position)
  return Boolean(result && result.targets.length > 0)
}

export async function navigateToDefinition(
  editor: MonacoEditor.IStandaloneCodeEditor,
  options: { silentNoResult?: boolean; position?: { line: number; column: number } } = {}
): Promise<void> {
  const result = await queryDefinition(editor, options.position)
  if (!result) {
    return
  }
  if (result.targets.length === 0) {
    if (!options.silentNoResult) {
      toast.message(
        translate('codeIntelligence.noDefinition', 'No definition found in this workspace.')
      )
    }
    return
  }
  const query = result.query
  showCodeNavigation(
    translate('codeIntelligence.definition.title', 'Go to Definition'),
    result.targets.map((target, index) =>
      locationItem(
        `${target.filePath}:${target.range.startLine}:${target.range.startColumn}:${index}`,
        target,
        `${target.kind ?? 'symbol'} · ${fileName(target.filePath)}:${target.range.startLine}`,
        target.filePath
      )
    ),
    query.context
  )
}

export async function findReferences(editor: MonacoEditor.IStandaloneCodeEditor): Promise<void> {
  const query = await queryContext(editor)
  if (!query) {
    return
  }
  const result = await window.api.codeIntelligence.references({
    worktreeId: query.context.worktreeId,
    rootPath: query.context.rootPath,
    filePath: query.context.filePath,
    position: query.position,
    content: query.content,
    includeDeclaration: false
  })
  if (result.type !== 'references' || result.result.locations.length === 0) {
    toast.message(translate('codeIntelligence.noUsages', 'No usages found in this workspace.'))
    return
  }
  showCodeNavigation(
    translate('codeIntelligence.usages.title', 'Usages'),
    result.result.locations.map((location, index) =>
      locationItem(
        `${location.filePath}:${location.range.startLine}:${location.range.startColumn}:${index}`,
        location,
        `${fileName(location.filePath)}:${location.range.startLine}`,
        location.filePath
      )
    ),
    query.context
  )
}

export async function goToSpringBean(editor: MonacoEditor.IStandaloneCodeEditor): Promise<void> {
  const query = await queryContext(editor)
  if (!query) {
    return
  }
  const result = await window.api.codeIntelligence.springBeanAt({
    worktreeId: query.context.worktreeId,
    rootPath: query.context.rootPath,
    filePath: query.context.filePath,
    position: query.position,
    content: query.content
  })
  if (result.type !== 'springBeanAt' || result.result.matches.length === 0) {
    toast.message(
      translate('codeIntelligence.noSpringBean', 'No Spring bean found at this position.')
    )
    return
  }
  showCodeNavigation(
    translate('codeIntelligence.springBean.title', 'Go to Spring Bean'),
    result.result.matches.map((match) => beanItem(match.bean)),
    query.context
  )
}

export function showFileSymbols(editor: MonacoEditor.IStandaloneCodeEditor): void {
  void editor.getAction('editor.action.quickOutline')?.run()
}
