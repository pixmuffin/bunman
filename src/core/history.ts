// src/core/history.ts
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import type { HistoryEntry, HistoryOutcome, RequestSpec } from "./types";

export type HistoryStoreOptions = {
  homeDir?: string;
  maxEntries?: number;
  warn?: (message: string) => void;
};

type FileShape = { entries: HistoryEntry[] };

function defaultHome(): string {
  return process.env.BUNMAN_HOME ?? join(homedir(), ".bunman");
}

export function createHistoryStore(options: HistoryStoreOptions = {}) {
  const homeDir = options.homeDir ?? defaultHome();
  const maxEntries = options.maxEntries ?? 50;
  const warn = options.warn ?? ((m: string) => console.warn(m));
  const filePath = join(homeDir, "history.json");

  async function readAll(): Promise<HistoryEntry[]> {
    try {
      const raw = await readFile(filePath, "utf8");
      const parsed = JSON.parse(raw) as FileShape;
      if (!parsed || !Array.isArray(parsed.entries)) {
        warn("bunman: history file invalid; starting empty");
        return [];
      }
      return parsed.entries;
    } catch (err) {
      const code = (err as NodeJS.ErrnoException).code;
      if (code === "ENOENT") return [];
      warn("bunman: could not read history; starting empty");
      return [];
    }
  }

  async function writeAll(entries: HistoryEntry[]): Promise<void> {
    try {
      await mkdir(homeDir, { recursive: true });
      const payload: FileShape = { entries };
      await writeFile(filePath, JSON.stringify(payload, null, 2), "utf8");
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      warn(`bunman: could not write history: ${message}`);
    }
  }

  return {
    async append(input: {
      spec: RequestSpec;
      outcome: HistoryOutcome;
      id?: string;
      timestamp?: string;
    }): Promise<HistoryEntry> {
      const entry: HistoryEntry = {
        id: input.id ?? crypto.randomUUID(),
        timestamp: input.timestamp ?? new Date().toISOString(),
        spec: input.spec,
        outcome: input.outcome,
      };
      try {
        const entries = await readAll();
        entries.push(entry);
        while (entries.length > maxEntries) entries.shift();
        await writeAll(entries);
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        warn(`bunman: could not write history: ${message}`);
      }
      return entry;
    },

    async list(): Promise<HistoryEntry[]> {
      const entries = await readAll();
      return [...entries].reverse();
    },

    async get(id: string): Promise<HistoryEntry | null> {
      const entries = await readAll();
      return entries.find((e) => e.id === id) ?? null;
    },

    async clear(): Promise<void> {
      await writeAll([]);
    },
  };
}
