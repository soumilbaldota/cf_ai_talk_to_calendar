import { useEffect, useState } from "react";
import type { OAuthToken } from "../../lib/googleClient";

export default function GoogleAuthButton({
  clientId,
  onToken
}: {
  clientId: string;
  onToken: (t: OAuthToken | null) => void;
}) {
  const [loading, setLoading] = useState(false);
  const [isSignedIn, setIsSignedIn] = useState(false);

  // Check session status on mount and after sign in
  useEffect(() => {
    async function checkSession() {
      try {
        const s = await fetch("/api/session");
        setIsSignedIn(s.ok);
      } catch (e) {
        setIsSignedIn(false);
      }
    }
    checkSession();
  }, []);

  useEffect(() => {
    function onMessage(ev: MessageEvent) {
      if (ev.origin !== window.location.origin) return;
      if (ev.data && ev.data.type === "google_oauth_server") {
        // server-side flow completed; we intentionally don't receive tokens client-side
        window.removeEventListener("message", onMessage);
        setLoading(false);
        onToken(null);
        // Check session status after sign in
        (async () => {
          try {
            const s = await fetch("/api/session");
            setIsSignedIn(s.ok);
          } catch (e) {
            setIsSignedIn(false);
          }
        })();
      }
    }
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [onToken]);

  const handleClick = async () => {
    setLoading(true);
    // Open server endpoint that redirects to Google consent screen and will write a session cookie
    const popup = window.open(
      "/auth/google/start",
      "google_oauth",
      "width=500,height=700"
    );
    // The callback page will postMessage { type: 'google_oauth_server', success: true } to the opener
    const interval = setInterval(() => {
      if (!popup || popup.closed) {
        clearInterval(interval);
        setLoading(false);
      }
    }, 500);
  };

  const handleSignOut = async () => {
    try {
      await fetch("/api/session", { method: "DELETE" });
      setIsSignedIn(false);
      onToken(null);
    } catch (e) {
      console.error("Failed to sign out:", e);
    }
  };

  return (
    <button
      onClick={isSignedIn ? handleSignOut : handleClick}
      disabled={loading}
      className={`px-3 py-1 rounded ${isSignedIn ? "bg-red-600" : "bg-sky-600"} text-white`}
    >
      {loading
        ? "Signing in..."
        : isSignedIn
          ? "Sign Out"
          : "Sign in with Google"}
    </button>
  );
}
