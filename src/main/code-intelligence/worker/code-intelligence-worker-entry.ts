import { parentPort } from 'node:worker_threads'
import type {
  CodeIntelligenceWorkerRequest,
  CodeIntelligenceWorkerResponse
} from '../../../shared/code-intelligence/protocol/code-intelligence-protocol'
import { resolveDefinition } from '../resolution/definition-resolver'
import { findReferences } from '../resolution/reference-resolver'
import {
  ensureFile,
  ensureSpringModel,
  getIndex,
  getStatus,
  notifyIndexChanged,
  removeIndexedFile,
  getRuntime,
  indexExternalFiles,
  indexFiles,
  languageForPath,
  readSource,
  setStatusSender
} from './code-intelligence-worker-state'

function send(response: CodeIntelligenceWorkerResponse): void {
  parentPort?.postMessage(response)
}

setStatusSender(send)

async function handleRequest(request: CodeIntelligenceWorkerRequest): Promise<void> {
  if (request.type === 'index') {
    await indexFiles(request.rootPath, request.files)
    send({ type: 'ready', status: getStatus() })
    return
  }
  if (request.type === 'indexExternal') {
    const count = await indexExternalFiles(request.files)
    send({ type: 'externalIndexed', requestId: request.requestId, count })
    return
  }
  if (request.type === 'cancel' || request.type === 'dispose') {
    return
  }
  if (request.type === 'removeFile') {
    removeIndexedFile(request.filePath)
    send({
      type: 'result',
      requestId: request.requestId,
      result: {
        type: 'documentSymbols',
        result: { filePath: request.filePath, symbols: [] }
      }
    })
    return
  }
  if (request.type === 'reindexFile') {
    const stub = await ensureFile(request.filePath, request.content)
    notifyIndexChanged()
    send({
      type: 'result',
      requestId: request.requestId,
      result: {
        type: 'documentSymbols',
        result: {
          filePath: request.filePath,
          symbols: stub ? getIndex().documentSymbols(request.filePath) : []
        }
      }
    })
    return
  }
  if (request.type === 'documentSymbols') {
    await ensureFile(request.filePath, request.content)
    send({
      type: 'result',
      requestId: request.requestId,
      result: {
        type: 'documentSymbols',
        result: {
          filePath: request.filePath,
          symbols: getIndex().documentSymbols(request.filePath)
        }
      }
    })
    return
  }
  if (request.type === 'workspaceSymbols') {
    send({
      type: 'result',
      requestId: request.requestId,
      result: {
        type: 'workspaceSymbols',
        result: getIndex().searchSymbols(request.query, request.limit ?? 200)
      }
    })
    return
  }
  if (request.type === 'springBeans') {
    ensureSpringModel()
    send({
      type: 'result',
      requestId: request.requestId,
      result: {
        type: 'springBeans',
        result: ensureSpringModel().listBeans(request.query ?? '', request.limit ?? 500)
      }
    })
    return
  }
  if (request.type === 'springInjectionPoints') {
    ensureSpringModel()
    send({
      type: 'result',
      requestId: request.requestId,
      result: {
        type: 'springInjectionPoints',
        result: ensureSpringModel().listInjectionPoints(request.beanKey, request.limit ?? 500)
      }
    })
    return
  }
  const language = languageForPath(request.filePath)
  if (!language) {
    send({ type: 'error', requestId: request.requestId, message: 'Unsupported file language' })
    return
  }
  if (request.type === 'springBeanAt') {
    await ensureFile(request.filePath, request.content)
    ensureSpringModel()
    send({
      type: 'result',
      requestId: request.requestId,
      result: {
        type: 'springBeanAt',
        result: ensureSpringModel().targetsAt(request.filePath, request.position)
      }
    })
    return
  }
  await ensureFile(request.filePath, request.content)
  const source = request.content ?? readSource(request.filePath) ?? ''
  if (!source) {
    send({ type: 'error', requestId: request.requestId, message: 'File not readable' })
    return
  }
  const tree = await getRuntime().parse(language, source)
  try {
    if (request.type === 'definition') {
      send({
        type: 'result',
        requestId: request.requestId,
        result: {
          type: 'definition',
          result: resolveDefinition(
            getIndex(),
            language,
            request.filePath,
            source,
            tree,
            request.position
          )
        }
      })
      return
    }
    if (request.type === 'references') {
      send({
        type: 'result',
        requestId: request.requestId,
        result: {
          type: 'references',
          result: await findReferences(
            {
              index: getIndex(),
              runtime: getRuntime(),
              readSource
            },
            language,
            request.filePath,
            source,
            tree,
            request.position,
            request.includeDeclaration === true
          )
        }
      })
    }
  } finally {
    tree.delete()
  }
}

parentPort?.on('message', (request: CodeIntelligenceWorkerRequest) => {
  void handleRequest(request).catch((error: unknown) => {
    send({
      type: 'error',
      requestId: 'requestId' in request ? request.requestId : undefined,
      message: error instanceof Error ? error.message : String(error)
    })
  })
})
