# Testing Guide — Debug Walkthrough Tools

Verify the 4 debug tools + 1 discover tool added to accordo-editor.

---

## Part 1 — Get everything running

**Step 1: Build all packages**

```bash
pnpm build
```

Expected: all 5 workspace projects build with zero errors.

**Step 2: Run the automated test suite**

```bash
pnpm test
```

Expected: 1037 tests passing (227 in editor package, including 41 new debug tests).

**Step 3: Launch the Extension Development Host**

1. Open the `accordo` folder in VSCode
2. Press **F5** (or Run > Start Debugging)
3. In the Extension Development Host window, open a workspace folder with some source files

**Step 4: Confirm the Hub is running**

```bash
curl -s http://localhost:3000/health | jq .
```

Expected: JSON response with `"status": "ok"`.

**Step 5: Initialize an MCP session**

```bash
TOKEN=$(cat ~/.accordo/token)

curl -s -X POST http://localhost:3000/mcp \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $TOKEN" \
  -d '{
    "jsonrpc": "2.0",
    "id": 1,
    "method": "initialize",
    "params": {
      "protocolVersion": "2024-11-05",
      "capabilities": {},
      "clientInfo": { "name": "test-client", "version": "1.0" }
    }
  }' | jq .
```

Expected: JSON response with `"result"` containing server info and capabilities. Save the session:

```bash
SESSION=<session-id-from-response>
```

**Step 6: Send initialized notification**

```bash
curl -s -X POST http://localhost:3000/mcp \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $TOKEN" \
  -H "Mcp-Session-Id: $SESSION" \
  -d '{
    "jsonrpc": "2.0",
    "method": "notifications/initialized"
  }'
```

---

## Part 2 — Test each tool

### Tool 1 of 5 — `accordo.debug.discover`

Returns schemas for all 4 debug tools.

**Setup:** None — this tool is always available.

**Test 1a — Call discover**

Run:

```bash
curl -s -X POST http://localhost:3000/mcp \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $TOKEN" \
  -H "Mcp-Session-Id: $SESSION" \
  -d '{
    "jsonrpc": "2.0",
    "id": 2,
    "method": "tools/call",
    "params": {
      "name": "accordo.debug.discover",
      "arguments": {}
    }
  }' | jq .
```

What you should see in the response: A `result` containing `content` with a JSON object that has `"group": "debug"` and a `"tools"` array with exactly 4 entries: `accordo.debug.setBreakpoints`, `accordo.debug.getBreakpoints`, `accordo.debug.clearBreakpoints`, `accordo.debug.setLaunchConfig`. Each entry includes `name`, `description`, `inputSchema`, and `dangerLevel`.

---

### Tool 2 of 5 — `accordo.debug.setBreakpoints`

Places breakpoints at specific file:line locations.

**Setup:** Have a file open in the Extension Development Host (e.g., any `.ts` file in the workspace). Note its path.

**Test 2a — Set a single breakpoint**

Run (replace `/path/to/file.ts` with an actual file path in the workspace):

```bash
curl -s -X POST http://localhost:3000/mcp \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $TOKEN" \
  -H "Mcp-Session-Id: $SESSION" \
  -d '{
    "jsonrpc": "2.0",
    "id": 3,
    "method": "tools/call",
    "params": {
      "name": "accordo.debug.setBreakpoints",
      "arguments": {
        "breakpoints": [
          { "path": "/path/to/file.ts", "line": 10 }
        ]
      }
    }
  }' | jq .
```

What you should see in VSCode: A red breakpoint dot appears in the gutter at line 10 of the file.

What you should see in the response: `{"added": 1, "breakpoints": [{"path": "/path/to/file.ts", "line": 10, "verified": true}]}`

**Test 2b — Set a logpoint**

Run:

```bash
curl -s -X POST http://localhost:3000/mcp \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $TOKEN" \
  -H "Mcp-Session-Id: $SESSION" \
  -d '{
    "jsonrpc": "2.0",
    "id": 4,
    "method": "tools/call",
    "params": {
      "name": "accordo.debug.setBreakpoints",
      "arguments": {
        "breakpoints": [
          { "path": "/path/to/file.ts", "line": 15, "logMessage": "reached line 15" }
        ]
      }
    }
  }' | jq .
```

What you should see in VSCode: A diamond-shaped logpoint icon appears at line 15.

What you should see in the response: `{"added": 1, "breakpoints": [{"path": "/path/to/file.ts", "line": 15, "verified": true}]}`

**Test 2c — Set a conditional breakpoint**

Run:

```bash
curl -s -X POST http://localhost:3000/mcp \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $TOKEN" \
  -H "Mcp-Session-Id: $SESSION" \
  -d '{
    "jsonrpc": "2.0",
    "id": 5,
    "method": "tools/call",
    "params": {
      "name": "accordo.debug.setBreakpoints",
      "arguments": {
        "breakpoints": [
          { "path": "/path/to/file.ts", "line": 20, "condition": "x > 5" }
        ]
      }
    }
  }' | jq .
```

What you should see in VSCode: A breakpoint with a condition icon appears at line 20. Right-clicking it shows the condition "x > 5".

---

### Tool 3 of 5 — `accordo.debug.getBreakpoints`

Lists current source breakpoints.

**Setup:** Leave the breakpoints from Tool 2 tests in place.

**Test 3a — Get all breakpoints**

Run:

```bash
curl -s -X POST http://localhost:3000/mcp \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $TOKEN" \
  -H "Mcp-Session-Id: $SESSION" \
  -d '{
    "jsonrpc": "2.0",
    "id": 6,
    "method": "tools/call",
    "params": {
      "name": "accordo.debug.getBreakpoints",
      "arguments": {}
    }
  }' | jq .
```

What you should see in the response: A `breakpoints` array with 3 entries (lines 10, 15, 20), each with `path`, `line`, `enabled: true`. The line 15 entry includes `logMessage`, the line 20 entry includes `condition`.

**Test 3b — Filter by file path**

Run:

```bash
curl -s -X POST http://localhost:3000/mcp \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $TOKEN" \
  -H "Mcp-Session-Id: $SESSION" \
  -d '{
    "jsonrpc": "2.0",
    "id": 7,
    "method": "tools/call",
    "params": {
      "name": "accordo.debug.getBreakpoints",
      "arguments": {
        "path": "/some/nonexistent/file.ts"
      }
    }
  }' | jq .
```

What you should see in the response: `{"breakpoints": []}` (empty array, since no breakpoints exist in that file).

---

### Tool 4 of 5 — `accordo.debug.clearBreakpoints`

Removes breakpoints.

**Setup:** Leave the breakpoints from Tool 2 tests in place.

**Test 4a — Clear breakpoints at specific lines**

Run:

```bash
curl -s -X POST http://localhost:3000/mcp \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $TOKEN" \
  -H "Mcp-Session-Id: $SESSION" \
  -d '{
    "jsonrpc": "2.0",
    "id": 8,
    "method": "tools/call",
    "params": {
      "name": "accordo.debug.clearBreakpoints",
      "arguments": {
        "path": "/path/to/file.ts",
        "lines": [10, 15]
      }
    }
  }' | jq .
```

What you should see in VSCode: The breakpoints at lines 10 and 15 disappear. The conditional breakpoint at line 20 remains.

What you should see in the response: `{"removed": 2}`

**Test 4b — Clear all remaining breakpoints**

Run:

```bash
curl -s -X POST http://localhost:3000/mcp \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $TOKEN" \
  -H "Mcp-Session-Id: $SESSION" \
  -d '{
    "jsonrpc": "2.0",
    "id": 9,
    "method": "tools/call",
    "params": {
      "name": "accordo.debug.clearBreakpoints",
      "arguments": {}
    }
  }' | jq .
```

What you should see in VSCode: All remaining breakpoints disappear.

What you should see in the response: `{"removed": 1}`

**Test 4c — Clear when no breakpoints exist**

Run the same command again:

```bash
curl -s -X POST http://localhost:3000/mcp \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $TOKEN" \
  -H "Mcp-Session-Id: $SESSION" \
  -d '{
    "jsonrpc": "2.0",
    "id": 10,
    "method": "tools/call",
    "params": {
      "name": "accordo.debug.clearBreakpoints",
      "arguments": {}
    }
  }' | jq .
```

What you should see in the response: `{"removed": 0}`

---

### Tool 5 of 5 — `accordo.debug.setLaunchConfig`

Creates or updates a launch configuration in `.vscode/launch.json`.

**Setup:** Ensure the workspace does not have a `.vscode/launch.json` file (delete it if it exists).

**Test 5a — Create a new launch configuration**

Run:

```bash
curl -s -X POST http://localhost:3000/mcp \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $TOKEN" \
  -H "Mcp-Session-Id: $SESSION" \
  -d '{
    "jsonrpc": "2.0",
    "id": 11,
    "method": "tools/call",
    "params": {
      "name": "accordo.debug.setLaunchConfig",
      "arguments": {
        "name": "Walkthrough: Auth Flow",
        "type": "node",
        "request": "launch",
        "program": "${workspaceFolder}/src/index.ts",
        "args": ["--verbose"],
        "env": { "NODE_ENV": "development" }
      }
    }
  }' | jq .
```

What you should see in the response: `{"written": true, "configName": "Walkthrough: Auth Flow", "path": "...", "action": "created"}`

What you should see in VSCode: A `.vscode/launch.json` file is created. Open it — it should contain a `configurations` array with one entry named "Walkthrough: Auth Flow".

**Test 5b — Update an existing configuration**

Run:

```bash
curl -s -X POST http://localhost:3000/mcp \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $TOKEN" \
  -H "Mcp-Session-Id: $SESSION" \
  -d '{
    "jsonrpc": "2.0",
    "id": 12,
    "method": "tools/call",
    "params": {
      "name": "accordo.debug.setLaunchConfig",
      "arguments": {
        "name": "Walkthrough: Auth Flow",
        "type": "node",
        "request": "launch",
        "program": "${workspaceFolder}/src/server.ts"
      }
    }
  }' | jq .
```

What you should see in the response: `{"written": true, "configName": "Walkthrough: Auth Flow", "path": "...", "action": "updated"}`

What you should see in VSCode: Open `.vscode/launch.json` — the configuration's `program` field now points to `src/server.ts`. There is still only 1 configuration (it was replaced, not duplicated).

**Test 5c — Add a second configuration**

Run:

```bash
curl -s -X POST http://localhost:3000/mcp \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $TOKEN" \
  -H "Mcp-Session-Id: $SESSION" \
  -d '{
    "jsonrpc": "2.0",
    "id": 13,
    "method": "tools/call",
    "params": {
      "name": "accordo.debug.setLaunchConfig",
      "arguments": {
        "name": "Walkthrough: Data Pipeline",
        "type": "node",
        "request": "launch",
        "program": "${workspaceFolder}/src/pipeline.ts"
      }
    }
  }' | jq .
```

What you should see in the response: `{"written": true, "configName": "Walkthrough: Data Pipeline", "path": "...", "action": "created"}`

What you should see in VSCode: Open `.vscode/launch.json` — there are now 2 configurations. The debug dropdown (Run and Debug sidebar) shows both entries.

---

## Part 3 — Final check

**Step 1: Build**

```bash
pnpm build
```

Expected: zero errors.

**Step 2: Run tests**

```bash
pnpm test
```

Expected: 1037 tests passing, zero failures.

**Step 3: Check Problems panel**

In VSCode, open the Problems panel (Ctrl+Shift+M / Cmd+Shift+M). There should be zero errors in the accordo workspace.
