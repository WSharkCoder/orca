import type { KeybindingDefinition } from './types'
import { platformBindings } from './definitions-support'

export const KEYBINDING_DEFINITION_CODE_INTELLIGENCE: readonly KeybindingDefinition[] = [
  {
    id: 'editor.goToDefinition',
    title: 'Go to Definition',
    group: 'Editors',
    scope: 'editor',
    searchKeywords: ['shortcut', 'editor', 'definition', 'navigation', 'jump', 'declaration'],
    defaultBindings: platformBindings(['F12']),
    allowBareKeybindings: true
  },
  {
    id: 'editor.findUsages',
    title: 'Find Usages',
    group: 'Editors',
    scope: 'editor',
    searchKeywords: ['shortcut', 'editor', 'usages', 'references', 'find', 'navigation'],
    defaultBindings: platformBindings(['Shift+F12']),
    allowBareKeybindings: true
  },
  {
    id: 'editor.fileSymbols',
    title: 'Go to File Symbol',
    group: 'Editors',
    scope: 'editor',
    searchKeywords: ['shortcut', 'editor', 'symbol', 'outline', 'structure'],
    defaultBindings: platformBindings(['Mod+F12'])
  },
  {
    id: 'editor.workspaceSymbols',
    title: 'Go to Workspace Symbol',
    group: 'Editors',
    scope: 'editor',
    searchKeywords: ['shortcut', 'editor', 'symbol', 'workspace', 'search'],
    defaultBindings: platformBindings(['Mod+Shift+F12'])
  },
  {
    id: 'editor.goToSpringBean',
    title: 'Go to Spring Bean',
    group: 'Editors',
    scope: 'editor',
    searchKeywords: ['shortcut', 'editor', 'spring', 'bean', 'navigation'],
    defaultBindings: platformBindings([])
  }
]
