import { api } from "@/api";

/**
 * One-time sign-in codes for the games' web view. The Games list asks for one ahead, so a tap opens
 * the game without waiting on it. Codes live 60 s on the server and work once; a code older than
 * 45 s is thrown away and a fresh one asked for.
 */
let ahead: { code: Promise<string>; at: number } | null = null;

const ask = () => api<{ code: string }>("/api/auth/handoff", { method: "POST" }).then((r) => r.code);

export function prefetchHandoff() {
  if (ahead && Date.now() - ahead.at < 45_000) return;
  const code = ask();
  code.catch(() => {
    if (ahead?.code === code) ahead = null;
  });
  ahead = { code, at: Date.now() };
}

export function takeHandoff(): Promise<string> {
  const a = ahead;
  ahead = null;
  return a && Date.now() - a.at < 45_000 ? a.code.catch(ask) : ask();
}
