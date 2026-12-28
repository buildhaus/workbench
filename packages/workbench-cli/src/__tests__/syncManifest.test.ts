import { describe, expect, test } from "bun:test"
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import {
  collectManagedFiles,
  hashBytes,
  hashFile,
  manifestEntriesEqual,
  readSyncManifest,
  serializeSyncManifest,
  writeInitialSyncManifest,
  writeSyncManifest,
} from "../utils/syncManifest.ts"

function withTempDir(run: (dir: string) => void): void {
  const dir = mkdtempSync(join(tmpdir(), "workbench-manifest-"))
  try {
    run(dir)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

function write(dir: string, relativePath: string, content: string): void {
  const fullPath = join(dir, relativePath)
  mkdirSync(dirname(fullPath), { recursive: true })
  writeFileSync(fullPath, content)
}

describe("hashBytes and hashFile", () => {
  test("hashes the SHA-256 known vector", () => {
    expect(hashBytes(Buffer.from("abc"))).toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"
    )
  })

  test("normalises CRLF to LF bytes", () => {
    expect(hashBytes(Buffer.from("a\r\nb\r\n"))).toBe(hashBytes(Buffer.from("a\nb\n")))
  })

  test("hashFile normalises CRLF line endings", () => {
    withTempDir((dir) => {
      write(dir, "a.txt", "a\r\n")
      expect(hashFile(join(dir, "a.txt"))).toBe(hashBytes(Buffer.from("a\n")))
    })
  })
})

describe("manifest serialization", () => {
  test("sorts keys, uses two-space indent and ends with a newline", () => {
    const text = serializeSyncManifest({ "b.txt": "2", "a.txt": "1" })
    expect(text).toBe('{\n  "a.txt": "1",\n  "b.txt": "2"\n}\n')
  })
})

describe("manifestEntriesEqual", () => {
  test("compares entries regardless of key order", () => {
    expect(manifestEntriesEqual({ "a.txt": "1", "b.txt": "2" }, { "b.txt": "2", "a.txt": "1" })).toBe(
      true
    )
    expect(manifestEntriesEqual({ "a.txt": "1" }, { "a.txt": "2" })).toBe(false)
    expect(manifestEntriesEqual({ "a.txt": "1" }, { "a.txt": "1", "b.txt": "2" })).toBe(false)
  })
})

describe("readSyncManifest", () => {
  test("returns a missing result when the file does not exist", () => {
    withTempDir((dir) => {
      expect(readSyncManifest(dir)).toEqual({ exists: false, entries: {} })
    })
  })

  test("reads valid entries", () => {
    withTempDir((dir) => {
      writeSyncManifest(dir, { "a.txt": "hash" })
      expect(readSyncManifest(dir)).toEqual({ exists: true, entries: { "a.txt": "hash" } })
    })
  })

  test("rejects corrupt JSON", () => {
    withTempDir((dir) => {
      write(dir, ".workbench/sync-manifest.json", "{not json")
      expect(() => readSyncManifest(dir)).toThrow(
        "Failed to read .workbench/sync-manifest.json:"
      )
    })
  })

  test("rejects a non-object value", () => {
    withTempDir((dir) => {
      write(dir, ".workbench/sync-manifest.json", "[]")
      expect(() => readSyncManifest(dir)).toThrow(
        "Failed to read .workbench/sync-manifest.json: expected a JSON object"
      )
    })
  })

  test("rejects non-string entry values", () => {
    withTempDir((dir) => {
      write(dir, ".workbench/sync-manifest.json", '{"a.txt": 1}')
      expect(() => readSyncManifest(dir)).toThrow(
        "Failed to read .workbench/sync-manifest.json:"
      )
    })
  })
})

describe("collectManagedFiles", () => {
  test("enumerates sorted POSIX paths, ignores absent paths and dedupes overlaps", () => {
    withTempDir((dir) => {
      write(dir, ".opencode/z.json", "z")
      write(dir, ".opencode/nested/a.json", "a")
      write(dir, "README.md", "r")

      const result = collectManagedFiles(dir, [
        ".opencode",
        ".opencode/z.json",
        "README.md",
        "missing.md",
      ])

      expect(result.files).toEqual([".opencode/nested/a.json", ".opencode/z.json", "README.md"])
      expect(result.missingPaths).toEqual(["missing.md"])
    })
  })

  test("preserves missing path order", () => {
    withTempDir((dir) => {
      const result = collectManagedFiles(dir, ["b", "a"])
      expect(result.missingPaths).toEqual(["b", "a"])
      expect(result.files).toEqual([])
    })
  })
})

describe("writeInitialSyncManifest", () => {
  test("records hashes for the files under sync.paths", () => {
    withTempDir((dir) => {
      write(dir, ".workbench/settings.yml", "sync:\n  paths:\n    - README.md\n    - .opencode\n")
      write(dir, "README.md", "readme\n")
      write(dir, ".opencode/opencode.json", "{}\n")

      writeInitialSyncManifest(dir)

      const manifest = readSyncManifest(dir)
      expect(manifest.exists).toBe(true)
      expect(manifest.entries).toEqual({
        ".opencode/opencode.json": hashFile(join(dir, ".opencode/opencode.json")),
        "README.md": hashFile(join(dir, "README.md")),
      })
      expect(readFileSync(join(dir, ".workbench/sync-manifest.json"), "utf-8")).toBe(
        serializeSyncManifest(manifest.entries)
      )
    })
  })

  test("writes an empty manifest when settings declare no sync.paths", () => {
    withTempDir((dir) => {
      write(dir, ".workbench/settings.yml", "project_management: github-issues\n")
      writeInitialSyncManifest(dir)
      expect(readFileSync(join(dir, ".workbench/sync-manifest.json"), "utf-8")).toBe("{}\n")
    })
  })
})
