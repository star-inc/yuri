import type {ToolSet} from "ai";

import {currentTimeTool} from "./time.ts";

export const baseToolSet: ToolSet = {
    current_time: currentTimeTool,
};

/**
 * Merge additional tools (such as bridged MCP tools) into the base ToolSet.
 * @param {ToolSet} extraTools Additional tools to register.
 */
export function registerTools(extraTools: ToolSet): void {
    Object.assign(baseToolSet, extraTools);
}

// Backward compatibility alias
export const toolMap = baseToolSet;
