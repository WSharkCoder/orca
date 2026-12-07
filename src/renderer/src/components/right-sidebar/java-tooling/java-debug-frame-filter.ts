import type { JavaDebugFrame } from '../../../../../shared/java-tooling/debug/java-debug-protocol'

const LIBRARY_PREFIXES = [
  'java.',
  'javax.',
  'jdk.',
  'sun.',
  'com.sun.',
  'kotlin.',
  'groovy.',
  'jakarta.',
  'org.springframework.',
  'org.apache.',
  'org.eclipse.',
  'org.jetbrains.',
  'org.junit.',
  'org.mockito.',
  'org.hibernate.',
  'org.postgresql.',
  'org.slf4j.',
  'ch.qos.',
  'com.fasterxml.',
  'com.zaxxer.',
  'io.netty.',
  'io.micrometer.',
  'reactor.',
  'oracle.',
  'jdk.internal.',
  'com.intellij.'
]

/** IDEA's "Hide Frames from Libraries": no source, synthetic lambdas, or framework packages. */
export function isLibraryFrame(frame: JavaDebugFrame): boolean {
  if (!frame.sourceName || frame.line <= 0) {
    return true
  }
  const className = frame.className
  if (
    className.includes('$Lambda$') ||
    className.includes('$$Lambda') ||
    className.includes('/0x')
  ) {
    return true
  }
  return LIBRARY_PREFIXES.some((prefix) => className.startsWith(prefix))
}
