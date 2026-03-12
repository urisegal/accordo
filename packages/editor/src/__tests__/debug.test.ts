/**
 * Tests for accordo-editor debug tool handlers.
 *
 * API checklist:
 * ✓ setBreakpointsHandler — 11 tests
 * ✓ getBreakpointsHandler — 7 tests
 * ✓ clearBreakpointsHandler — 8 tests
 * ✓ setLaunchConfigHandler — 10 tests
 * ✓ debugTools array — 5 tests
 */

import { describe, it, expect, beforeEach, vi } from "vitest";
import {
  mockState,
  mockDebugState,
  Uri,
  Position,
  Range,
  Location,
  SourceBreakpoint,
  debug,
  workspace,
} from "./mocks/vscode.js";
import {
  setBreakpointsHandler,
  getBreakpointsHandler,
  clearBreakpointsHandler,
  setLaunchConfigHandler,
  debugTools,
} from "../tools/debug.js";

// ── Helpers ─────────────────────────────────────────────────────────────────

function makeWorkspace(root = "/workspace"): void {
  mockState.workspaceFolders = [
    { uri: Uri.file(root), name: "ws", index: 0 },
  ];
}

function addMockBreakpoint(
  filePath: string,
  line: number,
  opts?: { condition?: string; logMessage?: string; enabled?: boolean },
): SourceBreakpoint {
  const loc = new Location(
    Uri.file(filePath),
    new Range(new Position(line - 1, 0), new Position(line - 1, 0)),
  );
  const bp = new SourceBreakpoint(
    loc,
    opts?.enabled ?? true,
    opts?.condition,
    opts?.logMessage,
  );
  mockDebugState.breakpoints.push(bp);
  return bp;
}

// ── Setup ───────────────────────────────────────────────────────────────────

beforeEach(() => {
  mockState.workspaceFolders = [];
  mockDebugState.breakpoints = [];
  vi.clearAllMocks();
});

// ── setBreakpointsHandler ───────────────────────────────────────────────────

describe("setBreakpointsHandler", () => {
  it("adds a single breakpoint at the specified file and line", async () => {
    makeWorkspace();
    const result = await setBreakpointsHandler({
      breakpoints: [{ path: "src/index.ts", line: 10 }],
    });
    expect(result).toEqual({
      added: 1,
      breakpoints: [{ path: "/workspace/src/index.ts", line: 10, verified: true }],
    });
    expect(debug.addBreakpoints).toHaveBeenCalledOnce();
  });

  it("adds multiple breakpoints across different files", async () => {
    makeWorkspace();
    const result = await setBreakpointsHandler({
      breakpoints: [
        { path: "src/a.ts", line: 5 },
        { path: "src/b.ts", line: 20 },
        { path: "src/c.ts", line: 1 },
      ],
    });
    expect(result).toEqual({
      added: 3,
      breakpoints: [
        { path: "/workspace/src/a.ts", line: 5, verified: true },
        { path: "/workspace/src/b.ts", line: 20, verified: true },
        { path: "/workspace/src/c.ts", line: 1, verified: true },
      ],
    });
  });

  it("converts 1-based line numbers to 0-based for VSCode API", async () => {
    makeWorkspace();
    await setBreakpointsHandler({
      breakpoints: [{ path: "src/index.ts", line: 1 }],
    });
    const addedBps = (debug.addBreakpoints as ReturnType<typeof vi.fn>).mock.calls[0][0];
    expect(addedBps[0].location.range.start.line).toBe(0);
  });

  it("creates a logpoint when logMessage is provided", async () => {
    makeWorkspace();
    await setBreakpointsHandler({
      breakpoints: [{ path: "src/index.ts", line: 10, logMessage: "x = {x}" }],
    });
    const addedBps = (debug.addBreakpoints as ReturnType<typeof vi.fn>).mock.calls[0][0];
    expect(addedBps[0].logMessage).toBe("x = {x}");
  });

  it("creates a conditional breakpoint when condition is provided", async () => {
    makeWorkspace();
    await setBreakpointsHandler({
      breakpoints: [{ path: "src/index.ts", line: 10, condition: "x > 5" }],
    });
    const addedBps = (debug.addBreakpoints as ReturnType<typeof vi.fn>).mock.calls[0][0];
    expect(addedBps[0].condition).toBe("x > 5");
  });

  it("resolves absolute paths correctly", async () => {
    makeWorkspace();
    const result = await setBreakpointsHandler({
      breakpoints: [{ path: "/workspace/src/index.ts", line: 1 }],
    });
    expect(result).toEqual({
      added: 1,
      breakpoints: [{ path: "/workspace/src/index.ts", line: 1, verified: true }],
    });
  });

  it("returns error when breakpoints argument is missing", async () => {
    makeWorkspace();
    const result = await setBreakpointsHandler({});
    expect(result).toEqual({ error: expect.stringContaining("breakpoints") });
  });

  it("returns error when breakpoints is an empty array", async () => {
    makeWorkspace();
    const result = await setBreakpointsHandler({ breakpoints: [] });
    expect(result).toEqual({ error: expect.stringContaining("empty") });
  });

  it("returns error when a breakpoint entry is missing path", async () => {
    makeWorkspace();
    const result = await setBreakpointsHandler({
      breakpoints: [{ line: 10 }],
    });
    expect(result).toEqual({ error: expect.stringContaining("path") });
  });

  it("returns error when a breakpoint entry is missing line", async () => {
    makeWorkspace();
    const result = await setBreakpointsHandler({
      breakpoints: [{ path: "src/index.ts" }],
    });
    expect(result).toEqual({ error: expect.stringContaining("line") });
  });

  it("returns error when line is not a positive integer", async () => {
    makeWorkspace();
    const result = await setBreakpointsHandler({
      breakpoints: [{ path: "src/index.ts", line: 0 }],
    });
    expect(result).toEqual({ error: expect.stringContaining("line") });
  });
});

// ── getBreakpointsHandler ───────────────────────────────────────────────────

describe("getBreakpointsHandler", () => {
  it("returns an empty array when no breakpoints exist", async () => {
    const result = await getBreakpointsHandler({});
    expect(result).toEqual({ breakpoints: [] });
  });

  it("returns all source breakpoints", async () => {
    addMockBreakpoint("/workspace/src/a.ts", 10);
    addMockBreakpoint("/workspace/src/b.ts", 20);

    const result = await getBreakpointsHandler({});
    expect(result).toEqual({
      breakpoints: [
        { path: "/workspace/src/a.ts", line: 10, enabled: true },
        { path: "/workspace/src/b.ts", line: 20, enabled: true },
      ],
    });
  });

  it("includes condition and logMessage when present", async () => {
    addMockBreakpoint("/workspace/src/a.ts", 10, {
      condition: "x > 5",
      logMessage: "value: {x}",
    });

    const result = await getBreakpointsHandler({});
    expect(result).toEqual({
      breakpoints: [
        {
          path: "/workspace/src/a.ts",
          line: 10,
          enabled: true,
          condition: "x > 5",
          logMessage: "value: {x}",
        },
      ],
    });
  });

  it("filters by file path when path argument is provided", async () => {
    makeWorkspace();
    addMockBreakpoint("/workspace/src/a.ts", 10);
    addMockBreakpoint("/workspace/src/b.ts", 20);
    addMockBreakpoint("/workspace/src/a.ts", 30);

    const result = await getBreakpointsHandler({ path: "src/a.ts" });
    expect(result).toEqual({
      breakpoints: [
        { path: "/workspace/src/a.ts", line: 10, enabled: true },
        { path: "/workspace/src/a.ts", line: 30, enabled: true },
      ],
    });
  });

  it("returns empty array when path filter matches no breakpoints", async () => {
    makeWorkspace();
    addMockBreakpoint("/workspace/src/a.ts", 10);

    const result = await getBreakpointsHandler({ path: "src/b.ts" });
    expect(result).toEqual({ breakpoints: [] });
  });

  it("reports disabled breakpoints accurately", async () => {
    addMockBreakpoint("/workspace/src/a.ts", 10, { enabled: false });

    const result = await getBreakpointsHandler({});
    expect(result).toEqual({
      breakpoints: [
        { path: "/workspace/src/a.ts", line: 10, enabled: false },
      ],
    });
  });

  it("converts 0-based line numbers from VSCode API to 1-based", async () => {
    // The mock stores line as 0-based (Position line), handler should return 1-based
    const loc = new Location(
      Uri.file("/workspace/src/a.ts"),
      new Range(new Position(0, 0), new Position(0, 0)),
    );
    const bp = new SourceBreakpoint(loc);
    mockDebugState.breakpoints.push(bp);

    const result = await getBreakpointsHandler({});
    expect(result).toEqual({
      breakpoints: [
        { path: "/workspace/src/a.ts", line: 1, enabled: true },
      ],
    });
  });
});

// ── clearBreakpointsHandler ─────────────────────────────────────────────────

describe("clearBreakpointsHandler", () => {
  it("removes all breakpoints when no filter is provided", async () => {
    addMockBreakpoint("/workspace/src/a.ts", 10);
    addMockBreakpoint("/workspace/src/b.ts", 20);

    const result = await clearBreakpointsHandler({});
    expect(result).toEqual({ removed: 2 });
    expect(debug.removeBreakpoints).toHaveBeenCalledOnce();
  });

  it("removes only breakpoints in the specified file", async () => {
    makeWorkspace();
    addMockBreakpoint("/workspace/src/a.ts", 10);
    addMockBreakpoint("/workspace/src/b.ts", 20);
    addMockBreakpoint("/workspace/src/a.ts", 30);

    const result = await clearBreakpointsHandler({ path: "src/a.ts" });
    expect(result).toEqual({ removed: 2 });
    // Should only have called remove with the 2 matching breakpoints
    const removedBps = (debug.removeBreakpoints as ReturnType<typeof vi.fn>).mock.calls[0][0];
    expect(removedBps).toHaveLength(2);
  });

  it("removes breakpoints at specific lines when path and lines are provided", async () => {
    makeWorkspace();
    addMockBreakpoint("/workspace/src/a.ts", 10);
    addMockBreakpoint("/workspace/src/a.ts", 20);
    addMockBreakpoint("/workspace/src/a.ts", 30);

    const result = await clearBreakpointsHandler({
      path: "src/a.ts",
      lines: [10, 30],
    });
    expect(result).toEqual({ removed: 2 });
  });

  it("returns removed: 0 when no breakpoints match the filter", async () => {
    makeWorkspace();
    addMockBreakpoint("/workspace/src/a.ts", 10);

    const result = await clearBreakpointsHandler({ path: "src/b.ts" });
    expect(result).toEqual({ removed: 0 });
  });

  it("returns removed: 0 when there are no breakpoints at all", async () => {
    const result = await clearBreakpointsHandler({});
    expect(result).toEqual({ removed: 0 });
  });

  it("returns error when lines is provided without path", async () => {
    const result = await clearBreakpointsHandler({ lines: [10, 20] });
    expect(result).toEqual({ error: expect.stringContaining("path") });
  });

  it("does not remove breakpoints from other files when filtering", async () => {
    makeWorkspace();
    addMockBreakpoint("/workspace/src/a.ts", 10);
    addMockBreakpoint("/workspace/src/b.ts", 20);

    await clearBreakpointsHandler({ path: "src/a.ts" });
    // The b.ts breakpoint should still exist after removal
    expect(mockDebugState.breakpoints).toHaveLength(1);
    expect(mockDebugState.breakpoints[0].location.uri.fsPath).toBe("/workspace/src/b.ts");
  });

  it("handles 1-based line numbers correctly in lines filter", async () => {
    makeWorkspace();
    // Breakpoint at line 10 (stored as 0-based line 9 internally)
    addMockBreakpoint("/workspace/src/a.ts", 10);
    addMockBreakpoint("/workspace/src/a.ts", 20);

    const result = await clearBreakpointsHandler({
      path: "src/a.ts",
      lines: [10],
    });
    expect(result).toEqual({ removed: 1 });
  });
});

// ── setLaunchConfigHandler ──────────────────────────────────────────────────

describe("setLaunchConfigHandler", () => {
  it("creates launch.json with a new configuration when file does not exist", async () => {
    makeWorkspace();
    workspace.fs.readFile.mockRejectedValueOnce(new Error("File not found"));

    const result = await setLaunchConfigHandler({
      name: "Walkthrough: Auth",
      type: "node",
      request: "launch",
      program: "src/index.ts",
    });

    expect(result).toEqual({
      written: true,
      configName: "Walkthrough: Auth",
      path: expect.stringContaining("launch.json"),
      action: "created",
    });
    expect(workspace.fs.writeFile).toHaveBeenCalledOnce();
  });

  it("appends configuration to existing launch.json", async () => {
    makeWorkspace();
    const existing = JSON.stringify({
      version: "0.2.0",
      configurations: [
        { name: "Existing", type: "node", request: "launch", program: "app.js" },
      ],
    });
    workspace.fs.readFile.mockResolvedValueOnce(Buffer.from(existing));

    const result = await setLaunchConfigHandler({
      name: "Walkthrough: Auth",
      type: "node",
      request: "launch",
      program: "src/index.ts",
    });

    expect(result).toEqual({
      written: true,
      configName: "Walkthrough: Auth",
      path: expect.stringContaining("launch.json"),
      action: "created",
    });
    // Verify the written content contains both configs
    const writtenContent = (workspace.fs.writeFile as ReturnType<typeof vi.fn>).mock.calls[0][1];
    const parsed = JSON.parse(Buffer.from(writtenContent).toString());
    expect(parsed.configurations).toHaveLength(2);
    expect(parsed.configurations[0].name).toBe("Existing");
    expect(parsed.configurations[1].name).toBe("Walkthrough: Auth");
  });

  it("replaces existing configuration with the same name", async () => {
    makeWorkspace();
    const existing = JSON.stringify({
      version: "0.2.0",
      configurations: [
        { name: "Walkthrough: Auth", type: "node", request: "launch", program: "old.js" },
      ],
    });
    workspace.fs.readFile.mockResolvedValueOnce(Buffer.from(existing));

    const result = await setLaunchConfigHandler({
      name: "Walkthrough: Auth",
      type: "node",
      request: "launch",
      program: "new.js",
    });

    expect(result).toEqual({
      written: true,
      configName: "Walkthrough: Auth",
      path: expect.stringContaining("launch.json"),
      action: "updated",
    });
    const writtenContent = (workspace.fs.writeFile as ReturnType<typeof vi.fn>).mock.calls[0][1];
    const parsed = JSON.parse(Buffer.from(writtenContent).toString());
    expect(parsed.configurations).toHaveLength(1);
    expect(parsed.configurations[0].program).toBe("new.js");
  });

  it("creates .vscode directory if it does not exist", async () => {
    makeWorkspace();
    workspace.fs.readFile.mockRejectedValueOnce(new Error("File not found"));

    await setLaunchConfigHandler({
      name: "Test",
      type: "node",
      request: "launch",
    });

    expect(workspace.fs.createDirectory).toHaveBeenCalled();
  });

  it("includes optional fields (args, env, cwd, runtimeArgs) in config", async () => {
    makeWorkspace();
    workspace.fs.readFile.mockRejectedValueOnce(new Error("File not found"));

    await setLaunchConfigHandler({
      name: "Full Config",
      type: "node",
      request: "launch",
      program: "src/index.ts",
      args: ["--verbose"],
      env: { NODE_ENV: "test" },
      cwd: "${workspaceFolder}",
      runtimeArgs: ["--inspect"],
    });

    const writtenContent = (workspace.fs.writeFile as ReturnType<typeof vi.fn>).mock.calls[0][1];
    const parsed = JSON.parse(Buffer.from(writtenContent).toString());
    const config = parsed.configurations[0];
    expect(config.args).toEqual(["--verbose"]);
    expect(config.env).toEqual({ NODE_ENV: "test" });
    expect(config.cwd).toBe("${workspaceFolder}");
    expect(config.runtimeArgs).toEqual(["--inspect"]);
  });

  it("returns error when name is missing", async () => {
    makeWorkspace();
    const result = await setLaunchConfigHandler({
      type: "node",
      request: "launch",
    });
    expect(result).toEqual({ error: expect.stringContaining("name") });
  });

  it("returns error when type is missing", async () => {
    makeWorkspace();
    const result = await setLaunchConfigHandler({
      name: "Test",
      request: "launch",
    });
    expect(result).toEqual({ error: expect.stringContaining("type") });
  });

  it("returns error when request is missing", async () => {
    makeWorkspace();
    const result = await setLaunchConfigHandler({
      name: "Test",
      type: "node",
    });
    expect(result).toEqual({ error: expect.stringContaining("request") });
  });

  it("returns error when request is not 'launch' or 'attach'", async () => {
    makeWorkspace();
    const result = await setLaunchConfigHandler({
      name: "Test",
      type: "node",
      request: "invalid",
    });
    expect(result).toEqual({ error: expect.stringContaining("request") });
  });

  it("returns error when no workspace is open", async () => {
    const result = await setLaunchConfigHandler({
      name: "Test",
      type: "node",
      request: "launch",
    });
    expect(result).toEqual({ error: expect.stringContaining("workspace") });
  });
});

// ── debugTools array ────────────────────────────────────────────────────────

describe("debugTools", () => {
  it("exports exactly 5 tool definitions", () => {
    expect(debugTools).toHaveLength(5);
  });

  it("all tools have names starting with 'accordo.debug.'", () => {
    for (const tool of debugTools) {
      expect(tool.name).toMatch(/^accordo\.debug\./);
    }
  });

  it("all grouped tools have group set to 'debug'", () => {
    const grouped = debugTools.filter((t) => t.group);
    expect(grouped).toHaveLength(4);
    for (const tool of grouped) {
      expect(tool.group).toBe("debug");
    }
  });

  it("discover tool has no group (it is always visible)", () => {
    const discover = debugTools.find((t) => t.name === "accordo.debug.discover");
    expect(discover).toBeDefined();
    expect(discover?.group).toBeUndefined();
  });

  it("all tools have a handler function", () => {
    for (const tool of debugTools) {
      expect(typeof tool.handler).toBe("function");
    }
  });
});
