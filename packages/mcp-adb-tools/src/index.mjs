#!/usr/bin/env node
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { execFile, spawn } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);
const ADB = process.env.ADB_PATH || "adb";

async function adb(...args) {
  const { stdout, stderr } = await execFileAsync(ADB, args, {
    maxBuffer: 10 * 1024 * 1024,
    timeout: 30_000,
  });
  return (stdout || "") + (stderr || "");
}

async function adbForDevice(deviceId, ...args) {
  return adb("-s", deviceId, ...args);
}

const server = new McpServer({
  name: "adb-tools",
  version: "1.0.0",
});

server.tool("list_devices", "List all connected Android devices and emulators", {}, async () => {
  const out = await adb("devices", "-l");
  return { content: [{ type: "text", text: out.trim() }] };
});

server.tool(
  "device_info",
  "Get detailed device info (model, OS version, screen size, etc.)",
  { device_id: z.string().describe("Device serial (e.g. emulator-5554)") },
  async ({ device_id }) => {
    const props = [
      "ro.product.model",
      "ro.product.manufacturer",
      "ro.build.version.release",
      "ro.build.version.sdk",
      "ro.product.cpu.abi",
      "ro.build.display.id",
    ];
    const lines = await Promise.all(
      props.map(async (p) => {
        const val = (await adbForDevice(device_id, "shell", "getprop", p)).trim();
        return `${p}: ${val}`;
      })
    );
    lines.push((await adbForDevice(device_id, "shell", "wm", "size")).trim());
    lines.push((await adbForDevice(device_id, "shell", "wm", "density")).trim());
    return { content: [{ type: "text", text: lines.join("\n") }] };
  }
);

server.tool(
  "shell",
  "Run an ADB shell command on the device",
  {
    device_id: z.string().describe("Device serial"),
    command: z.string().describe("Shell command to execute"),
    timeout_ms: z.number().optional().default(15000).describe("Timeout in ms (default 15s)"),
  },
  async ({ device_id, command, timeout_ms }) => {
    const { stdout, stderr } = await execFileAsync(
      ADB,
      ["-s", device_id, "shell", command],
      { maxBuffer: 10 * 1024 * 1024, timeout: timeout_ms }
    );
    return { content: [{ type: "text", text: ((stdout || "") + (stderr || "")).trim() }] };
  }
);

server.tool(
  "logcat",
  "Capture logcat output with optional tag filters",
  {
    device_id: z.string().describe("Device serial"),
    filters: z.string().optional().describe("Logcat filter spec (e.g. 'AppsFlyer:V *:S')"),
    lines: z.number().optional().default(100).describe("Number of recent lines to return"),
    grep: z.string().optional().describe("Grep pattern to filter output"),
  },
  async ({ device_id, filters, lines, grep }) => {
    const args = ["-s", device_id, "logcat", "-d", "-t", String(lines)];
    if (filters) args.push(...filters.split(" "));
    let out = await execFileAsync(ADB, args, {
      maxBuffer: 10 * 1024 * 1024,
      timeout: 15_000,
    }).then((r) => (r.stdout || "") + (r.stderr || ""));
    if (grep) {
      const re = new RegExp(grep, "i");
      out = out.split("\n").filter((l) => re.test(l)).join("\n");
    }
    return { content: [{ type: "text", text: out.trim() || "(no matching log lines)" }] };
  }
);

server.tool(
  "logcat_clear",
  "Clear the logcat buffer on the device",
  { device_id: z.string().describe("Device serial") },
  async ({ device_id }) => {
    await adbForDevice(device_id, "logcat", "-c");
    return { content: [{ type: "text", text: "Logcat buffer cleared." }] };
  }
);

server.tool(
  "install_apk",
  "Install an APK on the device",
  {
    device_id: z.string().describe("Device serial"),
    apk_path: z.string().describe("Local path to the APK file"),
    grant_permissions: z.boolean().optional().default(true).describe("Auto-grant runtime permissions"),
    replace: z.boolean().optional().default(true).describe("Replace existing app if installed"),
  },
  async ({ device_id, apk_path, grant_permissions, replace }) => {
    const args = ["-s", device_id, "install"];
    if (grant_permissions) args.push("-g");
    if (replace) args.push("-r");
    args.push(apk_path);
    const out = await execFileAsync(ADB, args, { timeout: 120_000 });
    return { content: [{ type: "text", text: ((out.stdout || "") + (out.stderr || "")).trim() }] };
  }
);

server.tool(
  "uninstall_app",
  "Uninstall an app by package name",
  {
    device_id: z.string().describe("Device serial"),
    package_name: z.string().describe("App package name (e.g. com.example.app)"),
    keep_data: z.boolean().optional().default(false).describe("Keep app data after uninstall"),
  },
  async ({ device_id, package_name, keep_data }) => {
    const args = ["-s", device_id, "uninstall"];
    if (keep_data) args.push("-k");
    args.push(package_name);
    const out = await execFileAsync(ADB, args, { timeout: 30_000 });
    return { content: [{ type: "text", text: ((out.stdout || "") + (out.stderr || "")).trim() }] };
  }
);

server.tool(
  "list_packages",
  "List installed packages on the device",
  {
    device_id: z.string().describe("Device serial"),
    filter: z.enum(["all", "third_party", "system"]).optional().default("third_party"),
    grep: z.string().optional().describe("Filter package names by substring"),
  },
  async ({ device_id, filter, grep }) => {
    const flag = filter === "system" ? "-s" : filter === "third_party" ? "-3" : "";
    const args = ["-s", device_id, "shell", "pm", "list", "packages"];
    if (flag) args.push(flag);
    let out = (await execFileAsync(ADB, args, { timeout: 15_000 })).stdout || "";
    if (grep) {
      out = out.split("\n").filter((l) => l.toLowerCase().includes(grep.toLowerCase())).join("\n");
    }
    return { content: [{ type: "text", text: out.trim() }] };
  }
);

server.tool(
  "push_file",
  "Push a local file to the device",
  {
    device_id: z.string().describe("Device serial"),
    local_path: z.string().describe("Local file path"),
    remote_path: z.string().describe("Destination path on device"),
  },
  async ({ device_id, local_path, remote_path }) => {
    const out = await adbForDevice(device_id, "push", local_path, remote_path);
    return { content: [{ type: "text", text: out.trim() }] };
  }
);

server.tool(
  "pull_file",
  "Pull a file from the device to local filesystem",
  {
    device_id: z.string().describe("Device serial"),
    remote_path: z.string().describe("File path on device"),
    local_path: z.string().describe("Local destination path"),
  },
  async ({ device_id, remote_path, local_path }) => {
    const out = await adbForDevice(device_id, "pull", remote_path, local_path);
    return { content: [{ type: "text", text: out.trim() }] };
  }
);

server.tool(
  "screenshot",
  "Take a screenshot and save to local path",
  {
    device_id: z.string().describe("Device serial"),
    save_path: z.string().describe("Local path to save the screenshot PNG"),
  },
  async ({ device_id, save_path }) => {
    const remotePath = "/sdcard/screenshot_tmp.png";
    await adbForDevice(device_id, "shell", "screencap", "-p", remotePath);
    await adbForDevice(device_id, "pull", remotePath, save_path);
    await adbForDevice(device_id, "shell", "rm", remotePath);
    return { content: [{ type: "text", text: `Screenshot saved to ${save_path}` }] };
  }
);

server.tool(
  "screen_record_start",
  "Start screen recording on the device (max 180s)",
  {
    device_id: z.string().describe("Device serial"),
    duration_s: z.number().optional().default(30).describe("Recording duration in seconds (max 180)"),
    filename: z.string().optional().default("recording.mp4").describe("Output filename"),
  },
  async ({ device_id, duration_s, filename }) => {
    const remotePath = `/sdcard/${filename}`;
    const child = spawn(ADB, [
      "-s", device_id, "shell",
      `screenrecord --time-limit ${Math.min(duration_s, 180)} ${remotePath}`,
    ], { stdio: "ignore", detached: true });
    child.unref();
    return {
      content: [{
        type: "text",
        text: `Recording started → ${remotePath}\nWill stop after ${Math.min(duration_s, 180)}s.\nUse pull_file to download when done.`,
      }],
    };
  }
);

server.tool(
  "forward_port",
  "Forward a local port to a device port (adb forward)",
  {
    device_id: z.string().describe("Device serial"),
    local_port: z.number().describe("Local TCP port"),
    remote_port: z.number().describe("Remote TCP port on device"),
  },
  async ({ device_id, local_port, remote_port }) => {
    const out = await adbForDevice(device_id, "forward", `tcp:${local_port}`, `tcp:${remote_port}`);
    return {
      content: [{ type: "text", text: `Forwarding localhost:${local_port} → device:${remote_port}\n${out.trim()}` }],
    };
  }
);

server.tool(
  "reverse_port",
  "Reverse-forward a device port to a local port (adb reverse)",
  {
    device_id: z.string().describe("Device serial"),
    device_port: z.number().describe("TCP port on device"),
    local_port: z.number().describe("Local TCP port"),
  },
  async ({ device_id, device_port, local_port }) => {
    const out = await adbForDevice(device_id, "reverse", `tcp:${device_port}`, `tcp:${local_port}`);
    return {
      content: [{ type: "text", text: `Reverse: device:${device_port} → localhost:${local_port}\n${out.trim()}` }],
    };
  }
);

server.tool(
  "input_text",
  "Type text on the device (adb shell input text)",
  {
    device_id: z.string().describe("Device serial"),
    text: z.string().describe("Text to type"),
  },
  async ({ device_id, text }) => {
    const escaped = text.replace(/ /g, "%s").replace(/[&|<>]/g, "\\$&");
    await adbForDevice(device_id, "shell", "input", "text", escaped);
    return { content: [{ type: "text", text: `Typed: "${text}"` }] };
  }
);

server.tool(
  "input_keyevent",
  "Send a keyevent to the device (e.g. KEYCODE_BACK=4, KEYCODE_HOME=3, KEYCODE_ENTER=66)",
  {
    device_id: z.string().describe("Device serial"),
    keycode: z.number().describe("Android keycode number"),
  },
  async ({ device_id, keycode }) => {
    await adbForDevice(device_id, "shell", "input", "keyevent", String(keycode));
    return { content: [{ type: "text", text: `Sent keyevent ${keycode}` }] };
  }
);

server.tool(
  "start_activity",
  "Start an Android activity (am start)",
  {
    device_id: z.string().describe("Device serial"),
    package_name: z.string().describe("Package name"),
    activity: z.string().optional().describe("Activity class name (optional — uses launcher if omitted)"),
    extras: z.string().optional().describe("Intent extras as key=value pairs, comma-separated"),
  },
  async ({ device_id, package_name, activity, extras }) => {
    const args = ["-s", device_id, "shell", "am", "start"];
    if (activity) {
      args.push("-n", `${package_name}/${activity}`);
    } else {
      args.push("-a", "android.intent.action.MAIN", "-c", "android.intent.category.LAUNCHER", "-n", `${package_name}/.MainActivity`);
    }
    if (extras) {
      for (const pair of extras.split(",")) {
        const [k, v] = pair.split("=");
        args.push("--es", k.trim(), v.trim());
      }
    }
    const out = await execFileAsync(ADB, args, { timeout: 15_000 });
    return { content: [{ type: "text", text: ((out.stdout || "") + (out.stderr || "")).trim() }] };
  }
);

server.tool(
  "force_stop",
  "Force-stop an app by package name",
  {
    device_id: z.string().describe("Device serial"),
    package_name: z.string().describe("App package name"),
  },
  async ({ device_id, package_name }) => {
    await adbForDevice(device_id, "shell", "am", "force-stop", package_name);
    return { content: [{ type: "text", text: `Force-stopped ${package_name}` }] };
  }
);

const transport = new StdioServerTransport();
await server.connect(transport);
