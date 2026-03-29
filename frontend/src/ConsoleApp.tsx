import React, { useEffect, useMemo, useRef, useState } from "react";

type StoreMode = "main" | "dev" | "sandbox";
type Flags = Record<string, string | number | boolean>;

const LS_STORE = "wolf_console_store";
const LS_FLAGS = "wolf_console_flags";

function now() {
  return new Date().toLocaleTimeString();
}

function safeJsonParse<T>(s: string | null, fallback: T): T {
  try {
    if (!s) return fallback;
    return JSON.parse(s) as T;
  } catch {
    return fallback;
  }
}

async function apiGet(path: string) {
  const res = await fetch(path, { headers: { Accept: "application/json" } });
  const text = await res.text();
  const isJson = (res.headers.get("content-type") || "").includes("application/json");
  return {
    ok: res.ok,
    status: res.status,
    data: isJson ? safeJsonParse<any>(text, { raw: text }) : { raw: text },
  };
}

function normalizePath(p: string) {
  const t = (p || "").trim();
  if (!t) return "/";
  if (t.startsWith("http://") || t.startsWith("https://")) return t;
  if (!t.startsWith("/")) return "/" + t;
  return t;
}

type Line = { t: string; kind: "sys" | "out" | "err" | "cmd"; msg: string };

export default function ConsoleApp() {
  const [lines, setLines] = useState<Line[]>([
    { t: now(), kind: "sys", msg: "WOLF CONSOLE — online" },
    { t: now(), kind: "sys", msg: "Type `help` to see commands." },
  ]);
  const [input, setInput] = useState("");
  const [store, setStore] = useState<StoreMode>(() => {
    const s = (localStorage.getItem(LS_STORE) || "main").toLowerCase();
    return (["main", "dev", "sandbox"].includes(s) ? s : "main") as StoreMode;
  });
  const [flags, setFlags] = useState<Flags>(() => safeJsonParse(localStorage.getItem(LS_FLAGS), {}));

  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    localStorage.setItem(LS_STORE, store);
  }, [store]);

  useEffect(() => {
    localStorage.setItem(LS_FLAGS, JSON.stringify(flags, null, 2));
  }, [flags]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [lines.length]);

  const prompt = useMemo(() => `wolf:${store}>`, [store]);

  function push(kind: Line["kind"], msg: string) {
    setLines((prev) => [...prev, { t: now(), kind, msg }]);
  }

  function clear() {
    setLines([{ t: now(), kind: "sys", msg: "WOLF CONSOLE — cleared" }]);
  }

  function printHelp() {
    push(
      "out",
      [
        "Commands:",
        "  help                         Show this help",
        "  clear                        Clear screen",
        "  health                       GET /api/health",
        "  get <path>                   GET any path (ex: get /api/health)",
        "  store <main|dev|sandbox>     Set active store (saved locally)",
        "  flags                        Show flags (saved locally)",
        "  flag <key> <value>           Set a flag (value: true/false/number/string)",
        "  open                         Show useful URLs",
        "",
        "Notes:",
        "  This console runs in the browser. It uses Vite proxy for /api/*.",
      ].join("\n")
    );
  }

  function parseValue(v: string): string | number | boolean {
    const s = v.trim();
    if (s === "true") return true;
    if (s === "false") return false;
    if (/^-?\d+(\.\d+)?$/.test(s)) return Number(s);
    return s;
  }

  async function run(cmdline: string) {
    const raw = cmdline.trim();
    if (!raw) return;

    push("cmd", `${prompt} ${raw}`);

    const parts = raw.split(" ").filter(Boolean);
    const cmd = (parts[0] || "").toLowerCase();
    const args = parts.slice(1);

    try {
      if (cmd === "help" || cmd === "?") return printHelp();
      if (cmd === "clear" || cmd === "cls") return clear();

      if (cmd === "open") {
        push("out", `Frontend: http://127.0.0.1:5173/ (customer/operator)`);
        push("out", `Console:  http://127.0.0.1:5175/ (this console)`);
        push("out", `Backend:  http://127.0.0.1:5000/api/health`);
        return;
      }

      if (cmd === "store") {
        const next = (args[0] || "").toLowerCase();
        if (!["main", "dev", "sandbox"].includes(next)) {
          push("err", "Usage: store main|dev|sandbox");
          return;
        }
        setStore(next as StoreMode);
        push("out", `store set to ${next}`);
        return;
      }

      if (cmd === "flags") {
        push("out", JSON.stringify(flags, null, 2) || "{}");
        return;
      }

      if (cmd === "flag") {
        const k = args[0];
        const v = args.slice(1).join(" ");
        if (!k || !v) {
          push("err", "Usage: flag <key> <value>");
          return;
        }
        const val = parseValue(v);
        setFlags((prev) => ({ ...prev, [k]: val }));
        push("out", `flag set: ${k}=${String(val)}`);
        return;
      }

      if (cmd === "health") {
        const r = await apiGet("/api/health");
        if (!r.ok) push("err", `HTTP ${r.status}: /api/health`);
        push("out", JSON.stringify(r.data, null, 2));
        return;
      }

      if (cmd === "get") {
        const path = normalizePath(args.join(" "));
        const r = await apiGet(path);
        push(r.ok ? "out" : "err", `HTTP ${r.status}: ${path}`);
        push("out", JSON.stringify(r.data, null, 2));
        return;
      }

      push("err", `Unknown command: ${cmd}. Try 'help'.`);
    } catch (e: any) {
      push("err", e?.message ? String(e.message) : String(e));
    }
  }

  return (
    <div
      style={{
        minHeight: "100vh",
        background: "#070a0b",
        color: "rgba(255,255,255,0.92)",
        fontFamily: "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace",
        padding: 16,
      }}
    >
      <div style={{ maxWidth: 1100, margin: "0 auto" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 12 }}>
          <div style={{ fontSize: 18, fontWeight: 700 }}>WOLF CONSOLE</div>
          <div style={{ opacity: 0.75 }}>store={store}</div>
          <div style={{ marginLeft: "auto", opacity: 0.75 }}>API via /api/*</div>
        </div>

        <div
          style={{
            border: "1px solid rgba(255,255,255,0.12)",
            borderRadius: 12,
            padding: 12,
            background: "rgba(255,255,255,0.03)",
            height: "70vh",
            overflow: "auto",
          }}
        >
          {lines.map((l, i) => (
            <div key={i} style={{ whiteSpace: "pre-wrap", marginBottom: 6, opacity: l.kind === "sys" ? 0.8 : 1 }}>
              <span style={{ opacity: 0.65, marginRight: 10 }}>[{l.t}]</span>
              <span
                style={{
                  color:
                    l.kind === "err" ? "#ff6b6b" : l.kind === "cmd" ? "#7ee7ff" : l.kind === "sys" ? "#c7ffb2" : "#ffffff",
                }}
              >
                {l.msg}
              </span>
            </div>
          ))}
          <div ref={bottomRef} />
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            const v = input;
            setInput("");
            run(v);
          }}
          style={{ marginTop: 12, display: "flex", gap: 10, alignItems: "center" }}
        >
          <div style={{ opacity: 0.85 }}>{prompt}</div>
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            autoFocus
            spellCheck={false}
            style={{
              flex: 1,
              background: "rgba(0,0,0,0.55)",
              border: "1px solid rgba(255,255,255,0.18)",
              borderRadius: 10,
              padding: "10px 12px",
              color: "white",
              outline: "none",
            }}
            placeholder="help | health | get /api/health | store main | flags | flag safeMode true"
          />
          <button
            type="submit"
            style={{
              border: "1px solid rgba(255,255,255,0.18)",
              background: "rgba(255,255,255,0.06)",
              color: "white",
              padding: "10px 14px",
              borderRadius: 10,
              cursor: "pointer",
            }}
          >
            Run
          </button>
        </form>

        <div style={{ marginTop: 10, opacity: 0.6, fontSize: 12 }}>
          © 2026 Andrew Wolverton — Wolf Console
        </div>
      </div>
    </div>
  );
}