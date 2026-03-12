/**
 * Debug tool handlers for accordo-editor.
 *
 * Implements 4 debug tools + 1 discover tool for guided walkthroughs:
 *   - accordo.debug.setBreakpoints — place breakpoints/logpoints at file:line locations
 *   - accordo.debug.getBreakpoints — list current source breakpoints
 *   - accordo.debug.clearBreakpoints — remove breakpoints (all, by file, or specific lines)
 *   - accordo.debug.setLaunchConfig — create/update a launch configuration in .vscode/launch.json
 *   - accordo.debug.discover — return schemas for all debug tools
 */

import * as vscode from "vscode";
import type { ExtensionToolDefinition } from "@accordo/bridge-types";
import { resolvePath, wrapHandler, normaliseSlashes, getWorkspaceRoots } from "../util.js";

// ── helpers ───────────────────────────────────────────────────────────────────

/** Filter vscode.debug.breakpoints to only SourceBreakpoint instances. */
function getSourceBreakpoints(): vscode.SourceBreakpoint[] {
  return vscode.debug.breakpoints.filter(
    (bp): bp is vscode.SourceBreakpoint => bp instanceof vscode.SourceBreakpoint,
  );
}

// ── accordo.debug.setBreakpoints ──────────────────────────────────────────────

/**
 * Place source breakpoints (or logpoints) at specific file:line locations.
 *
 * @param args.breakpoints - Array of { path, line, logMessage?, condition? }
 *   - path: file path (absolute or workspace-relative, resolved via resolvePath)
 *   - line: 1-based line number
 *   - logMessage: if provided, creates a logpoint instead of a breakpoint
 *   - condition: conditional expression — breakpoint only hits when truthy
 * @returns { added, breakpoints: Array<{ path, line, verified }> }
 */
export async function setBreakpointsHandler(
  args: Record<string, unknown>,
): Promise<{ added: number; breakpoints: Array<{ path: string; line: number; verified: boolean }> } | { error: string }> {
  const raw = args["breakpoints"];
  if (!Array.isArray(raw)) {
    return { error: "Argument 'breakpoints' must be an array" };
  }
  if (raw.length === 0) {
    return { error: "Argument 'breakpoints' must not be empty" };
  }

  const results: Array<{ path: string; line: number; verified: boolean }> = [];
  const bpsToAdd: vscode.SourceBreakpoint[] = [];

  for (const entry of raw) {
    const entryPath = (entry as Record<string, unknown>)["path"];
    if (typeof entryPath !== "string" || !entryPath) {
      return { error: "Each breakpoint entry must have a 'path' string" };
    }
    const entryLine = (entry as Record<string, unknown>)["line"];
    if (typeof entryLine !== "number" || !Number.isInteger(entryLine) || entryLine < 1) {
      return { error: "Each breakpoint entry must have a 'line' number (positive integer, 1-based)" };
    }

    const resolved = resolvePath(entryPath);
    const uri = vscode.Uri.file(resolved);
    const pos = new vscode.Position(entryLine - 1, 0);
    const loc = new vscode.Location(uri, new vscode.Range(pos, pos));

    const condition = (entry as Record<string, unknown>)["condition"] as string | undefined;
    const logMessage = (entry as Record<string, unknown>)["logMessage"] as string | undefined;

    const bp = new vscode.SourceBreakpoint(loc, true, condition, logMessage);
    bpsToAdd.push(bp);
    results.push({ path: resolved, line: entryLine, verified: true });
  }

  vscode.debug.addBreakpoints(bpsToAdd);
  return { added: results.length, breakpoints: results };
}

// ── accordo.debug.getBreakpoints ──────────────────────────────────────────────

/**
 * List current source breakpoints, optionally filtered by file path.
 *
 * Only returns SourceBreakpoint instances; skips FunctionBreakpoint and others.
 *
 * @param args.path - Optional file path filter (resolved via resolvePath)
 * @returns { breakpoints: Array<{ path, line, enabled, condition?, logMessage? }> }
 */
export async function getBreakpointsHandler(
  args: Record<string, unknown>,
): Promise<{ breakpoints: Array<{ path: string; line: number; enabled: boolean; condition?: string; logMessage?: string }> } | { error: string }> {
  let filterPath: string | undefined;
  const rawPath = args["path"];
  if (typeof rawPath === "string" && rawPath) {
    filterPath = resolvePath(rawPath);
  }

  const sourceBps = getSourceBreakpoints();
  const result: Array<{ path: string; line: number; enabled: boolean; condition?: string; logMessage?: string }> = [];

  for (const bp of sourceBps) {
    const bpPath = normaliseSlashes(bp.location.uri.fsPath);
    if (filterPath && bpPath !== filterPath) {
      continue;
    }

    const entry: { path: string; line: number; enabled: boolean; condition?: string; logMessage?: string } = {
      path: bpPath,
      line: bp.location.range.start.line + 1,
      enabled: bp.enabled,
    };
    if (bp.condition) {
      entry.condition = bp.condition;
    }
    if (bp.logMessage) {
      entry.logMessage = bp.logMessage;
    }
    result.push(entry);
  }

  return { breakpoints: result };
}

// ── accordo.debug.clearBreakpoints ────────────────────────────────────────────

/**
 * Remove breakpoints — all, by file, or at specific lines within a file.
 *
 * @param args.path - Optional file path filter (resolved via resolvePath)
 * @param args.lines - Optional array of 1-based line numbers (requires path)
 * @returns { removed: number }
 */
export async function clearBreakpointsHandler(
  args: Record<string, unknown>,
): Promise<{ removed: number } | { error: string }> {
  const rawLines = args["lines"];
  const rawPath = args["path"];

  if (Array.isArray(rawLines) && (typeof rawPath !== "string" || !rawPath)) {
    return { error: "Argument 'lines' requires 'path' to be specified" };
  }

  let filterPath: string | undefined;
  if (typeof rawPath === "string" && rawPath) {
    filterPath = resolvePath(rawPath);
  }

  const filterLines = Array.isArray(rawLines)
    ? new Set((rawLines as number[]).map((l) => l))
    : undefined;

  const sourceBps = getSourceBreakpoints();
  const toRemove: vscode.SourceBreakpoint[] = [];

  for (const bp of sourceBps) {
    const bpPath = normaliseSlashes(bp.location.uri.fsPath);

    if (filterPath && bpPath !== filterPath) {
      continue;
    }

    if (filterLines) {
      const bpLine = bp.location.range.start.line + 1;
      if (!filterLines.has(bpLine)) {
        continue;
      }
    }

    toRemove.push(bp);
  }

  if (toRemove.length > 0) {
    vscode.debug.removeBreakpoints(toRemove);
  }

  return { removed: toRemove.length };
}

// ── accordo.debug.setLaunchConfig ─────────────────────────────────────────────

/**
 * Create or update a debug launch configuration in .vscode/launch.json.
 *
 * Reads existing launch.json (creates file and .vscode/ directory if absent).
 * If a configuration with the same name exists, replaces it.
 * Otherwise appends to the configurations array.
 *
 * @param args.name - Configuration name (e.g., "Walkthrough: Auth Flow")
 * @param args.type - Debugger type (e.g., "node", "pwa-node", "python")
 * @param args.request - "launch" or "attach"
 * @param args.program - Optional entry point file path
 * @param args.args - Optional array of CLI arguments
 * @param args.env - Optional environment variables object
 * @param args.cwd - Optional working directory
 * @param args.runtimeArgs - Optional array of runtime arguments
 * @returns { written, configName, path, action: "created" | "updated" }
 */
export async function setLaunchConfigHandler(
  args: Record<string, unknown>,
): Promise<{ written: true; configName: string; path: string; action: "created" | "updated" } | { error: string }> {
  const roots = getWorkspaceRoots();
  if (roots.length === 0) {
    return { error: "No workspace folders are open" };
  }

  const name = args["name"];
  if (typeof name !== "string" || !name) {
    return { error: "Argument 'name' must be a non-empty string" };
  }
  const type = args["type"];
  if (typeof type !== "string" || !type) {
    return { error: "Argument 'type' must be a non-empty string" };
  }
  const request = args["request"];
  if (request !== "launch" && request !== "attach") {
    return { error: "Argument 'request' must be 'launch' or 'attach'" };
  }

  const config: Record<string, unknown> = { name, type, request };
  if (args["program"] !== undefined) config["program"] = args["program"];
  if (args["args"] !== undefined) config["args"] = args["args"];
  if (args["env"] !== undefined) config["env"] = args["env"];
  if (args["cwd"] !== undefined) config["cwd"] = args["cwd"];
  if (args["runtimeArgs"] !== undefined) config["runtimeArgs"] = args["runtimeArgs"];

  const wsRoot = roots[0];
  const vscodeDirUri = vscode.Uri.file(`${wsRoot}/.vscode`);
  const launchUri = vscode.Uri.file(`${wsRoot}/.vscode/launch.json`);

  // Ensure .vscode directory exists
  await vscode.workspace.fs.createDirectory(vscodeDirUri);

  // Read existing launch.json or start fresh
  let launchData: { version: string; configurations: Array<Record<string, unknown>> };
  try {
    const raw = await vscode.workspace.fs.readFile(launchUri);
    launchData = JSON.parse(Buffer.from(raw).toString()) as typeof launchData;
  } catch {
    launchData = { version: "0.2.0", configurations: [] };
  }

  // Find existing config by name
  const existingIdx = launchData.configurations.findIndex(
    (c) => c["name"] === name,
  );
  const action: "created" | "updated" = existingIdx >= 0 ? "updated" : "created";

  if (existingIdx >= 0) {
    launchData.configurations[existingIdx] = config;
  } else {
    launchData.configurations.push(config);
  }

  const content = JSON.stringify(launchData, null, 2);
  await vscode.workspace.fs.writeFile(
    launchUri,
    Buffer.from(content),
  );

  return { written: true, configName: name, path: launchUri.fsPath, action };
}

// ── Tool definitions ──────────────────────────────────────────────────────────

/** All debug tool definitions. */
export const debugTools: ExtensionToolDefinition[] = [
  {
    name: "accordo.debug.setBreakpoints",
    group: "debug",
    description:
      "Place breakpoints or logpoints at specific file:line locations for guided walkthroughs.",
    inputSchema: {
      type: "object",
      properties: {
        breakpoints: {
          type: "array",
          description: "Array of breakpoint locations to set",
          items: {
            type: "object",
            description: "Breakpoint location",
            properties: {
              path: { type: "string", description: "File path (absolute or workspace-relative)" },
              line: { type: "number", description: "1-based line number" },
              logMessage: { type: "string", description: "If provided, creates a logpoint that logs this message without pausing" },
              condition: { type: "string", description: "Conditional expression — breakpoint only hits when truthy" },
            },
            required: ["path", "line"],
          },
        },
      },
      required: ["breakpoints"],
    },
    dangerLevel: "moderate",
    idempotent: false,
    handler: wrapHandler("accordo.debug.setBreakpoints", setBreakpointsHandler),
  },
  {
    name: "accordo.debug.getBreakpoints",
    group: "debug",
    description: "List current source breakpoints, optionally filtered by file path.",
    inputSchema: {
      type: "object",
      properties: {
        path: { type: "string", description: "Optional file path to filter breakpoints" },
      },
      required: [],
    },
    dangerLevel: "safe",
    idempotent: true,
    handler: wrapHandler("accordo.debug.getBreakpoints", getBreakpointsHandler),
  },
  {
    name: "accordo.debug.clearBreakpoints",
    group: "debug",
    description: "Remove breakpoints — all, by file, or at specific lines within a file.",
    inputSchema: {
      type: "object",
      properties: {
        path: { type: "string", description: "Optional file path to clear breakpoints from" },
        lines: {
          type: "array",
          items: { type: "number", description: "1-based line number" },
          description: "Optional array of 1-based line numbers to clear (requires path)",
        },
      },
      required: [],
    },
    dangerLevel: "moderate",
    idempotent: true,
    handler: wrapHandler("accordo.debug.clearBreakpoints", clearBreakpointsHandler),
  },
  {
    name: "accordo.debug.setLaunchConfig",
    group: "debug",
    description:
      "Create or update a debug launch configuration in .vscode/launch.json.",
    inputSchema: {
      type: "object",
      properties: {
        name: { type: "string", description: "Configuration name (e.g., 'Walkthrough: Auth Flow')" },
        type: { type: "string", description: "Debugger type (e.g., 'node', 'pwa-node', 'python')" },
        request: { type: "string", enum: ["launch", "attach"], description: "'launch' or 'attach'" },
        program: { type: "string", description: "Entry point file path" },
        args: { type: "array", items: { type: "string", description: "CLI argument" }, description: "CLI arguments" },
        env: { type: "object", description: "Environment variables" },
        cwd: { type: "string", description: "Working directory" },
        runtimeArgs: { type: "array", items: { type: "string", description: "Runtime argument" }, description: "Runtime arguments (e.g., ['--inspect'])" },
      },
      required: ["name", "type", "request"],
    },
    dangerLevel: "moderate",
    idempotent: false,
    handler: wrapHandler("accordo.debug.setLaunchConfig", setLaunchConfigHandler),
  },
  {
    name: "accordo.debug.discover",
    description:
      "Returns full schemas for all 4 debug tools: setBreakpoints, getBreakpoints, clearBreakpoints, setLaunchConfig.",
    inputSchema: { type: "object", properties: {}, required: [] },
    dangerLevel: "safe",
    idempotent: true,
    handler: async () => ({
      group: "debug",
      tools: debugTools
        .filter((t) => t.group === "debug")
        .map(({ name, description, inputSchema, dangerLevel, idempotent, requiresConfirmation }) => ({
          name,
          description,
          inputSchema,
          dangerLevel,
          idempotent,
          requiresConfirmation,
        })),
    }),
  },
];
