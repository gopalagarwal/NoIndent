#!/usr/bin/env node
/**
 * Standalone entry point for the NoIndent MCP server.
 * Point an MCP client at: `node <extension-dir>/out/mcp-server.js`
 */

import { runMcpServer } from './mcp';

runMcpServer();
