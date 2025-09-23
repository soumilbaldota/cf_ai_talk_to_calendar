import { useEffect, useState } from 'react';
import type { OAuthToken } from '../../lib/googleClient';

export default function GoogleAuthButton({ clientId, onToken }: { clientId: string; onToken: (t: OAuthToken | null) => void; }) {
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    function onMessage(ev: MessageEvent) {
      if (ev.origin !== window.location.origin) return;
      if (ev.data && ev.data.type === 'google_oauth_server') {
        // server-side flow completed; we intentionally don't receive tokens client-side
        window.removeEventListener('message', onMessage);
        setLoading(false);
        onToken(null);
      }
    }
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [onToken]);

  const handleClick = async () => {
    setLoading(true);
    // Open server endpoint that redirects to Google consent screen and will write a session cookie
    const popup = window.open('/auth/google/start', 'google_oauth', 'width=500,height=700');
    // The callback page will postMessage { type: 'google_oauth_server', success: true } to the opener
    const interval = setInterval(() => {
      if (!popup || popup.closed) {
        clearInterval(interval);
        setLoading(false);
      }
    }, 500);
  };

  return (
    <button onClick={handleClick} disabled={loading} className="px-3 py-1 rounded bg-sky-600 text-white">
      {loading ? 'Signing in...' : 'Sign in with Google'}
    </button>
  );
}
