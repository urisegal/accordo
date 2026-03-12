# Debug Walkthrough Demo

You are connected to a running Accordo instance via MCP. You have access to debug tools that can set breakpoints, read breakpoints, clear breakpoints, and create launch configurations in VSCode.

Your task: demonstrate the debug walkthrough feature by using it on itself.

## What to do

### Step 1: Discover available debug tools

Call `accordo.debug.discover` to see the 4 debug tools available to you.

### Step 2: Set breakpoints at each handler entry point

Set breakpoints in `packages/editor/src/tools/debug.ts` at the first line of each handler function body:

- `setBreakpointsHandler` — the line with `const raw = args["breakpoints"];`
- `getBreakpointsHandler` — the line with `let filterPath: string | undefined;`
- `clearBreakpointsHandler` — the line with `const rawLines = args["lines"];`
- `setLaunchConfigHandler` — the line with `const roots = getWorkspaceRoots();`

Use `accordo.debug.setBreakpoints` with the file path `packages/editor/src/tools/debug.ts` and the correct line numbers. Read the file first to find the exact line numbers.

### Step 3: Verify breakpoints

Call `accordo.debug.getBreakpoints` to confirm all 4 breakpoints are set.

### Step 4: Leave comments explaining each handler

Use `accordo.comment.create` to leave an inline comment at each breakpoint location explaining what that handler does and why. Keep comments concise (1-2 sentences). Use intent "explain".

### Step 5: Trigger a breakpoint

Call `accordo.debug.getBreakpoints` again. This will cause the debugger to pause at the `getBreakpointsHandler` breakpoint in the developer's main VSCode window. The developer will step through the code and see the handler executing with live variable state.

### Step 6: Clean up

After the developer has finished stepping through, call `accordo.debug.clearBreakpoints` to remove all breakpoints.

## Important context

- The developer is watching the main VSCode window where the debugger is attached
- Breakpoints you set via MCP appear in that window's gutter
- When you call a tool, the debugger will pause at any breakpoint in that tool's handler
- The developer will manually continue/step through — just wait for them to confirm before making the next call
- The file paths are relative to the workspace root (the accordo repo)
