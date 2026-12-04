/**
 * lceda-forge 对外 SDK。
 * 供 CLI / GitHub Action / DSH 插件 / 自研 Agent 复用。
 */
export { createConnector, ForgeConnector, isConnectivityError } from './connector/index.js'
export { McpConnector } from './connector/mcp.js'
export { CliConnector } from './connector/cli.js'
export { BridgeConnector } from './connector/bridge.js'
export { runChecks, summarize, listChecks, CHECKS } from './checks/index.js'
export { exportPackage } from './export/index.js'
export { getOrderUrl, ORDER_KINDS } from './order.js'
export * as report from './report/index.js'
export { parseFile, parseRecord, summarizePcb, findPcbFile, polyBBox } from './format/epcb2.js'
export { DemoConnector } from './demo.js'
