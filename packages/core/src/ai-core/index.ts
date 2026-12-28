/**
 * One way to talk to language models for every application of the ecosystem.
 *
 * The contract (providers, error codes, secret patterns, routing rules) is data in `contract/`,
 * shared with the Python version; both pass the same conformance cases. No dependencies.
 *
 * Do not edit a vendored copy inside an application: change `ai-core/` and run `tools/sync.mjs`.
 */
export * from './context'
export { AiError, classifyHttp, classifyText, message, type ErrorCode, type Language } from './errors'
export * from './fetch-transport'
export * from './gateway'
export * from './limits'
export * from './network'
export * from './privacy'
export { StreamReader, buildChat, buildCount, buildModels, parseJsonAnswer, parseModels, type HttpRequest } from './protocol'
export * from './registry'
export * from './routing'
export * from './types'
