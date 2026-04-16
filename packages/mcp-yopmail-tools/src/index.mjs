#!/usr/bin/env node
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import easyYopmail from "easy-yopmail";

const server = new McpServer({
  name: "yopmail-tools",
  version: "1.0.0",
});

server.tool(
  "generate_email",
  "Generate a random disposable YOPmail email address",
  {},
  async () => {
    const email = await easyYopmail.getMail();
    return { content: [{ type: "text", text: JSON.stringify({ email }, null, 2) }] };
  }
);

server.tool(
  "generate_email_with_prefix",
  "Generate a YOPmail email with a custom prefix (e.g. 'test-123' → test-123@yopmail.com)",
  {
    prefix: z.string().describe("Email prefix (will be appended with @yopmail.com)"),
  },
  async ({ prefix }) => {
    const email = `${prefix}@yopmail.com`;
    return { content: [{ type: "text", text: JSON.stringify({ email }, null, 2) }] };
  }
);

server.tool(
  "get_inbox",
  "Get the inbox (list of emails) for a YOPmail address. Returns subject, sender, timestamp, and message IDs.",
  {
    email: z.string().describe("YOPmail username (with or without @yopmail.com)"),
    page: z.number().optional().default(1).describe("Page number (default 1)"),
  },
  async ({ email, page }) => {
    const username = email.replace(/@yopmail\.com$/i, "");
    const settings = page > 1 ? { page } : undefined;
    const inbox = await easyYopmail.getInbox(username, settings);
    return { content: [{ type: "text", text: JSON.stringify(inbox, null, 2) }] };
  }
);

server.tool(
  "read_message",
  "Read the full content of a specific email by its message ID. Returns subject, sender, date, and body.",
  {
    email: z.string().describe("YOPmail username (with or without @yopmail.com)"),
    message_id: z.string().describe("Message ID from get_inbox results (the 'id' field)"),
    format: z.enum(["TXT", "HTML"]).optional().default("TXT").describe("Output format: TXT or HTML"),
  },
  async ({ email, message_id, format }) => {
    const username = email.replace(/@yopmail\.com$/i, "");
    const message = await easyYopmail.readMessage(username, message_id, format);
    return { content: [{ type: "text", text: JSON.stringify(message, null, 2) }] };
  }
);

server.tool(
  "read_latest_email",
  "Read the most recent email in a YOPmail inbox. Useful for getting OTP codes, verification links, etc.",
  {
    email: z.string().describe("YOPmail username (with or without @yopmail.com)"),
    format: z.enum(["TXT", "HTML"]).optional().default("TXT").describe("Output format: TXT or HTML"),
  },
  async ({ email, format }) => {
    const username = email.replace(/@yopmail\.com$/i, "");
    const inbox = await easyYopmail.getInbox(username);
    if (!inbox.inbox || inbox.inbox.length === 0) {
      return { content: [{ type: "text", text: JSON.stringify({ error: "No emails found in inbox", email: username }, null, 2) }] };
    }
    const latestId = inbox.inbox[0].id;
    const message = await easyYopmail.readMessage(username, latestId, format);
    return { content: [{ type: "text", text: JSON.stringify(message, null, 2) }] };
  }
);

server.tool(
  "wait_for_email",
  "Poll a YOPmail inbox until a new email arrives (or timeout). Perfect for waiting on OTP/verification emails.",
  {
    email: z.string().describe("YOPmail username (with or without @yopmail.com)"),
    timeout_s: z.number().optional().default(60).describe("Max seconds to wait (default 60)"),
    poll_interval_s: z.number().optional().default(5).describe("Seconds between polls (default 5)"),
    subject_contains: z.string().optional().describe("Only match emails whose subject contains this string"),
  },
  async ({ email, timeout_s, poll_interval_s, subject_contains }) => {
    const username = email.replace(/@yopmail\.com$/i, "");
    const deadline = Date.now() + timeout_s * 1000;
    const initial = await easyYopmail.getInbox(username);
    const initialCount = initial.totalInbox || 0;
    while (Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, poll_interval_s * 1000));
      const current = await easyYopmail.getInbox(username);
      const currentCount = current.totalInbox || 0;
      if (currentCount > initialCount && current.inbox && current.inbox.length > 0) {
        const latest = current.inbox[0];
        if (subject_contains && !latest.subject?.toLowerCase().includes(subject_contains.toLowerCase())) {
          continue;
        }
        const message = await easyYopmail.readMessage(username, latest.id, "TXT");
        return {
          content: [{
            type: "text",
            text: JSON.stringify({
              found: true,
              waited_s: Math.round((Date.now() - (deadline - timeout_s * 1000)) / 1000),
              message,
            }, null, 2),
          }],
        };
      }
    }
    return {
      content: [{
        type: "text",
        text: JSON.stringify({ found: false, waited_s: timeout_s, error: "Timed out waiting for new email" }, null, 2),
      }],
    };
  }
);

server.tool(
  "extract_from_email",
  "Extract specific content from an email using a regex pattern. Useful for pulling OTP codes, verification links, etc.",
  {
    email: z.string().describe("YOPmail username (with or without @yopmail.com)"),
    message_id: z.string().describe("Message ID from get_inbox results"),
    pattern: z.string().describe("Regex pattern to match (e.g. '\\\\d{6}' for 6-digit OTP, 'https?://[^\\\\s]+' for links)"),
  },
  async ({ email, message_id, pattern }) => {
    const username = email.replace(/@yopmail\.com$/i, "");
    const message = await easyYopmail.readMessage(username, message_id, "TXT");
    const data = message.data || "";
    const regex = new RegExp(pattern, "gi");
    const matches = [...data.matchAll(regex)].map((m) => m[0]);
    return {
      content: [{
        type: "text",
        text: JSON.stringify({ matches, total: matches.length, pattern }, null, 2),
      }],
    };
  }
);

const transport = new StdioServerTransport();
await server.connect(transport);
