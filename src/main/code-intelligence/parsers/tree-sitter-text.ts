import type { Node as TreeSitterNode, Point } from 'web-tree-sitter'
import type { CodeRange } from '../../../shared/code-intelligence/symbols/code-location'

export type TreeSitterText = {
  source: string
  lines: string[]
  byteLines: Buffer[]
}

export function createTreeSitterText(source: string): TreeSitterText {
  const lines = source.split(/\r\n|\r|\n/)
  return { source, lines, byteLines: lines.map((line) => Buffer.from(line, 'utf8')) }
}

function pointToPosition(text: TreeSitterText, point: Point): { line: number; column: number } {
  const line = point.row + 1
  const lineBytes = text.byteLines[point.row]
  const column =
    lineBytes === undefined
      ? point.column + 1
      : Buffer.from(lineBytes.subarray(0, point.column)).toString('utf8').length + 1
  return { line, column }
}

export function nodeCodeRange(text: TreeSitterText, node: TreeSitterNode): CodeRange {
  const start = pointToPosition(text, node.startPosition)
  const end = pointToPosition(text, node.endPosition)
  return {
    startLine: start.line,
    startColumn: start.column,
    endLine: end.line,
    endColumn: end.column
  }
}

export function nodeNameCodeRange(
  text: TreeSitterText,
  node: TreeSitterNode,
  nameNode: TreeSitterNode | null | undefined
): CodeRange {
  return nameNode ? nodeCodeRange(text, nameNode) : nodeCodeRange(text, node)
}

export function positionAtOffset(
  text: TreeSitterText,
  offset: number
): { line: number; column: number } {
  let line = 0
  let remaining = offset
  while (line + 1 < text.byteLines.length && remaining > text.byteLines[line]!.length) {
    remaining -= text.byteLines[line]!.length + 1
    line += 1
  }
  const lineBytes = text.byteLines[line] ?? Buffer.alloc(0)
  const clamped = Math.max(0, Math.min(remaining, lineBytes.length))
  return {
    line: line + 1,
    column: Buffer.from(lineBytes.subarray(0, clamped)).toString('utf8').length + 1
  }
}
