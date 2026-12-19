const GOOGLE_OIDC_CLIENT_ID = "204469363762-bcp9hm6uhual8ol5r6l7upj2usic5u8i.apps.googleusercontent.com";
const AUTH_SESSION_KEY = "aqua_ninjas_oidc_session_v1";
const AUTH_NONCE_KEY = "aqua_ninjas_oidc_nonce_v1";
const ROLES_STORAGE_KEY = "aqua_ninjas_roles_overrides_v1";

function getHomeRedirectUri() {
  if (window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1") {
    return `${window.location.origin}/`;
  }
  return "https://pareshdash.github.io/aqua-ninjas-trend-detective/";
}

function getBasePath() {
  if (window.location.pathname.includes("/admin")) {
    return "../";
  }
  return "";
}

function decodeJwtPayload(token) {
  const parts = token.split(".");
  if (parts.length !== 3) throw new Error("Invalid ID token format");
  const base64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
  const padded = base64 + "=".repeat((4 - (base64.length % 4)) % 4);
  const json = decodeURIComponent(
    atob(padded)
      .split("")
      .map((c) => `%${(`00${c.charCodeAt(0).toString(16)}`).slice(-2)}`)
      .join("")
  );
  return JSON.parse(json);
}

function randomNonce() {
  const arr = new Uint8Array(16);
  crypto.getRandomValues(arr);
  return Array.from(arr, (b) => b.toString(16).padStart(2, "0")).join("");
}

function startGoogleOidcLogin() {
  const nonce = randomNonce();
  sessionStorage.setItem(AUTH_NONCE_KEY, nonce);
  const params = new URLSearchParams({
    client_id: GOOGLE_OIDC_CLIENT_ID,
    redirect_uri: getHomeRedirectUri(),
    response_type: "id_token",
    scope: "openid email profile",
    nonce,
    prompt: "select_account"
  });
  window.location.assign(`https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`);
}

function handleOidcHashCallback() {
  if (!window.location.hash || !window.location.hash.includes("id_token=")) return null;
  const hashParams = new URLSearchParams(window.location.hash.slice(1));
  const idToken = hashParams.get("id_token");
  if (!idToken) return null;

  try {
    const payload = decodeJwtPayload(idToken);
    const expectedNonce = sessionStorage.getItem(AUTH_NONCE_KEY);
    const nowSec = Math.floor(Date.now() / 1000);
    if (payload.aud !== GOOGLE_OIDC_CLIENT_ID) throw new Error("Invalid audience");
    if (!["https://accounts.google.com", "accounts.google.com"].includes(payload.iss)) {
      throw new Error("Invalid issuer");
    }
    if (payload.exp && payload.exp < nowSec) throw new Error("Token expired");
    if (expectedNonce && payload.nonce !== expectedNonce) throw new Error("Invalid nonce");

    const session = {
      email: String(payload.email || "").toLowerCase(),
      name: payload.name || payload.email || "Google User",
      picture: payload.picture || "",
      exp: payload.exp || nowSec + 3600
    };
    localStorage.setItem(AUTH_SESSION_KEY, JSON.stringify(session));
    sessionStorage.removeItem(AUTH_NONCE_KEY);
    window.history.replaceState(null, "", window.location.pathname + window.location.search);
    return session;
  } catch (err) {
    console.error("OIDC login error:", err);
    window.history.replaceState(null, "", window.location.pathname + window.location.search);
    return null;
  }
}

function getAuthSession() {
  const fromHash = handleOidcHashCallback();
  if (fromHash) return fromHash;

  try {
    const raw = localStorage.getItem(AUTH_SESSION_KEY);
    if (!raw) return null;
    const session = JSON.parse(raw);
    const nowSec = Math.floor(Date.now() / 1000);
    if (session.exp && session.exp < nowSec) {
      localStorage.removeItem(AUTH_SESSION_KEY);
      return null;
    }
    return session;
  } catch {
    return null;
  }
}

function logoutOidc() {
  localStorage.removeItem(AUTH_SESSION_KEY);
  window.location.reload();
}

async function loadRoleMap() {
  let baseRoles = {};
  try {
    const res = await fetch(`${getBasePath()}data/roles.json`);
    if (res.ok) {
      const json = await res.json();
      baseRoles = json.roles || {};
    }
  } catch {
    baseRoles = {};
  }

  let overrides = {};
  try {
    const raw = localStorage.getItem(ROLES_STORAGE_KEY);
    if (raw) overrides = JSON.parse(raw);
  } catch {
    overrides = {};
  }

  const merged = {};
  Object.entries({ ...baseRoles, ...overrides }).forEach(([email, role]) => {
    merged[email.trim().toLowerCase()] = role;
  });
  return { baseRoles, overrides, merged };
}

function saveRoleOverride(email, role) {
  const cleanEmail = email.trim().toLowerCase();
  if (!cleanEmail) return;
  let overrides = {};
  try {
    const raw = localStorage.getItem(ROLES_STORAGE_KEY);
    if (raw) overrides = JSON.parse(raw);
  } catch {
    overrides = {};
  }
  overrides[cleanEmail] = role;
  localStorage.setItem(ROLES_STORAGE_KEY, JSON.stringify(overrides));
}

function removeRoleOverride(email) {
  const cleanEmail = email.trim().toLowerCase();
  let overrides = {};
  try {
    const raw = localStorage.getItem(ROLES_STORAGE_KEY);
    if (raw) overrides = JSON.parse(raw);
  } catch {
    overrides = {};
  }
  delete overrides[cleanEmail];
  localStorage.setItem(ROLES_STORAGE_KEY, JSON.stringify(overrides));
}

function formatRoleLabel(role) {
  if (role === "site_admin") return "Site Admin";
  if (role === "contributor") return "Contributor";
  return "User";
}

function canAddDrives(role) {
  return role === "site_admin" || role === "contributor";
}

async function initAuthContext() {
  const session = getAuthSession();
  const { merged } = await loadRoleMap();
  const role = session ? merged[session.email] || "user" : "anonymous";
  return { session, role, roleMap: merged };
}
