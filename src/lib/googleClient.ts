export type OAuthToken = {
  accessToken: string;
  tokenType?: string | null;
  expiresIn?: number | null;
};

export function openGoogleOAuth(
  clientId: string,
  scope = "https://www.googleapis.com/auth/calendar.events"
): Promise<OAuthToken | null> {
  return new Promise((resolve) => {
    const redirectUri = `${location.origin}/oauth_callback.html`;
    const params = new URLSearchParams({
      client_id: clientId,
      redirect_uri: redirectUri,
      response_type: "token",
      scope,
      include_granted_scopes: "true",
      prompt: "consent"
    });
    const url = `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
    const popup = window.open(url, "google_oauth", "width=500,height=700");

    function onMessage(ev: MessageEvent) {
      if (ev.origin !== location.origin) return;
      if (ev.data && ev.data.type === "google_oauth") {
        window.removeEventListener("message", onMessage);
        resolve({
          accessToken: ev.data.access_token || ev.data.accessToken,
          tokenType: ev.data.token_type || null,
          expiresIn: ev.data.expires_in ? Number(ev.data.expires_in) : null
        });
      }
    }

    window.addEventListener("message", onMessage);

    const interval = setInterval(() => {
      if (!popup || popup.closed) {
        clearInterval(interval);
        window.removeEventListener("message", onMessage);
        resolve(null);
      }
    }, 500);
  });
}
