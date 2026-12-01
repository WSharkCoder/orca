import type * as Monaco from 'monaco-editor'

type ThemeBase = 'light' | 'dark'

// Why: IntelliJ IDEA's ANNOTATION_NAME default; Monaco leaves annotations at the editor foreground.
const ANNOTATION_FOREGROUND: Record<ThemeBase, string> = {
  light: '#9E880D',
  dark: '#BBB529'
}

export function withCodeAnnotationRules(
  rules: readonly Monaco.editor.ITokenThemeRule[],
  base: ThemeBase
): Monaco.editor.ITokenThemeRule[] {
  const index = rules.findIndex((rule) => rule.token === 'annotation')
  if (index === -1) {
    return [...rules, { token: 'annotation', foreground: ANNOTATION_FOREGROUND[base] }]
  }
  const existing = rules[index]
  if (existing.foreground) {
    return [...rules]
  }
  const next = [...rules]
  next[index] = { ...existing, foreground: ANNOTATION_FOREGROUND[base] }
  return next
}

/** Keeps Orca's built-in editor themes IDEA-colored when markdown later replaces them. */
export function registerCodeAnnotationTheme(monaco: {
  editor: Pick<typeof Monaco.editor, 'defineTheme'>
}): void {
  monaco.editor.defineTheme('vs', {
    base: 'vs',
    inherit: true,
    rules: withCodeAnnotationRules([], 'light'),
    colors: {}
  })
  monaco.editor.defineTheme('vs-dark', {
    base: 'vs-dark',
    inherit: true,
    rules: withCodeAnnotationRules([], 'dark'),
    colors: {}
  })
}
