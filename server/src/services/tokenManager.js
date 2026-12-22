const axios = require('axios');

/**
 * OpenSky OAuth2 client-credentials token manager.
 *
 * Since March 18, 2026 OpenSky no longer accepts HTTP Basic auth. Instead an
 * API client (client_id/client_secret created on the OpenSky account page) is
 * exchanged for a Bearer access token at the auth server's token endpoint.
 * Tokens live ~30 minutes, so we cache one in-process and refresh it
 * proactively TOKEN_REFRESH_MARGIN_SECONDS before expiry (avoids the
 * 401-then-retry round trip on the hot path).
 *
 * When credentials are absent, OpenSky still serves anonymous requests with
 * reduced quotas (400 credits/day, 10s data resolution) — see
 * services/opensky.service.js for how headers stay empty in that mode.
 */
const TOKEN_REFRESH_MARGIN_SECONDS = 30;
const DEFAULT_EXPIRES_IN_SECONDS = 1800;

class TokenManager {
  constructor({ tokenUrl, clientId, clientSecret }) {
    this.tokenUrl = tokenUrl;
    this.clientId = clientId;
    this.clientSecret = clientSecret;
    this.token = null;
    this.expiresAt = 0;
  }

  get isEnabled() {
    return Boolean(this.tokenUrl && this.clientId && this.clientSecret);
  }

  async getAccessToken() {
    if (!this.isEnabled) return null;
    if (this.token && Date.now() < this.expiresAt - TOKEN_REFRESH_MARGIN_SECONDS * 1000) {
      return this.token;
    }
    return this.refresh();
  }

  async refresh() {
    const body = new URLSearchParams({
      grant_type: 'client_credentials',
      client_id: this.clientId,
      client_secret: this.clientSecret,
    });

    const res = await axios.post(this.tokenUrl, body.toString(), {
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'User-Agent': 'AeroNavigator-Live/1.0 (https://aero-navigator.vercel.app)',
      },
      timeout: 15_000,
    });

    this.token = res.data.access_token;
    const expiresIn = Number(res.data.expires_in) || DEFAULT_EXPIRES_IN_SECONDS;
    this.expiresAt = Date.now() + expiresIn * 1000;
    console.log(`[opensky-auth] token refreshed, expires in ${expiresIn}s`);
    return this.token;
  }

  /** Called after an unexpected 401 so the next request re-authenticates. */
  invalidate() {
    this.token = null;
    this.expiresAt = 0;
  }
}

module.exports = TokenManager;
