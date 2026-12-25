"use client";

import { useEffect, useState } from "react";

// ai_epigraphy_editor, for correcting the AI-extracted data. It sits behind a
// login (Cloudflare Access) that the editor itself enforces; showing or hiding
// links here is a convenience, not access control.
const EDITOR_ORIGIN = "https://editor.epigratlas.com";

// Set in .env.local to always show the link in local development, where the
// sign-in check cannot work (the editor only answers epigratlas.com).
const LOCAL_EDITOR_URL = process.env.NEXT_PUBLIC_EDITOR_URL;

export const EDITOR_SIGN_IN_URL = `${EDITOR_ORIGIN}/api/signin`;

// Set once someone returns from signing in. Without it we never contact the
// editor, so ordinary visitors make no request to it.
const FLAG = "epigratlas:editor";

function isEditorBrowser(): boolean {
  try {
    const url = new URL(window.location.href);
    if (url.searchParams.get("editor") === "1") {
      localStorage.setItem(FLAG, "1");
      url.searchParams.delete("editor");
      window.history.replaceState(window.history.state, "", url);
    }
    return localStorage.getItem(FLAG) === "1";
  } catch {
    return false; // storage is blocked
  }
}

/** Base URL of the editor if this person may use it now, otherwise null. */
export function useEditorUrl(): string | null {
  const [url, setUrl] = useState<string | null>(LOCAL_EDITOR_URL || null);

  useEffect(() => {
    if (LOCAL_EDITOR_URL || !isEditorBrowser()) return;
    let cancelled = false;
    // Signed out, the login redirect fails the CORS check; with the editor
    // offline the request fails too. Either way there is nothing to link to.
    fetch(`${EDITOR_ORIGIN}/api/me`, { credentials: "include" })
      .then((r) => (r.ok ? r.json() : null))
      .then((me) => {
        if (!cancelled && me?.editor) setUrl(`${EDITOR_ORIGIN}/`);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  return url;
}
