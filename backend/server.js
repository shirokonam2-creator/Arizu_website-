\
require("dotenv").config();

const path = require("path");
const crypto = require("crypto");
const express = require("express");
const session = require("express-session");
const PgSession = require("connect-pg-simple")(session);
const { Pool } = require("pg");
const helmet = require("helmet");
const { rateLimit } = require("express-rate-limit");

const app = express();
const isProduction = process.env.NODE_ENV === "production";
const port = Number(process.env.PORT || 3000);

const requiredEnv = [
  "SESSION_SECRET",
  "DATABASE_URL",
  "DISCORD_CLIENT_ID",
  "DISCORD_CLIENT_SECRET",
  "DISCORD_REDIRECT_URI"
];

const missingEnv = requiredEnv.filter((key) => !process.env[key]);
if (missingEnv.length) {
  console.error("Missing required environment variables:", missingEnv.join(", "));
  process.exit(1);
}

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: isProduction ? { rejectUnauthorized: false } : undefined
});

if (isProduction) app.set("trust proxy", 1);

app.disable("x-powered-by");
app.use(helmet({
  // The website's current login page uses a small inline script.
  // Move scripts to external files before tightening this CSP further.
  contentSecurityPolicy: {
    directives: {
      ...helmet.contentSecurityPolicy.getDefaultDirectives(),
      "script-src": ["'self'", "'unsafe-inline'"],
      "img-src": ["'self'", "data:", "https:"]
    }
  }
}));

app.use(express.json({ limit: "20kb" }));

app.use(session({
  store: new PgSession({
    pool,
    tableName: "arizu_sessions",
    createTableIfMissing: true
  }),
  name: "arizu.sid",
  secret: process.env.SESSION_SECRET,
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    secure: isProduction,
    sameSite: "lax",
    maxAge: 7 * 24 * 60 * 60 * 1000
  }
}));

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: "draft-7",
  legacyHeaders: false
});

const websitePath = path.resolve(__dirname, "..");
app.use(express.static(websitePath));

function configIsValid() {
  return Boolean(
    process.env.DISCORD_CLIENT_ID &&
    process.env.DISCORD_CLIENT_SECRET &&
    process.env.DISCORD_REDIRECT_URI
  );
}

function isAllowedGuild(guild) {
  // Discord permission bit 0x20 = MANAGE_GUILD.
  // Server owner is also allowed.
  try {
    const permissions = BigInt(guild.permissions || "0");
    const manageGuild = (permissions & 0x20n) === 0x20n;
    return Boolean(guild.owner || manageGuild);
  } catch {
    return false;
  }
}

async function refreshDiscordTokenIfNeeded(req) {
  const tokens = req.session.discordTokens;
  if (!tokens) return null;

  const expiresAt = Number(tokens.expiresAt || 0);
  if (Date.now() < expiresAt - 60_000) return tokens.accessToken;

  if (!tokens.refreshToken) return null;

  const body = new URLSearchParams({
    client_id: process.env.DISCORD_CLIENT_ID,
    client_secret: process.env.DISCORD_CLIENT_SECRET,
    grant_type: "refresh_token",
    refresh_token: tokens.refreshToken
  });

  const response = await fetch("https://discord.com/api/v10/oauth2/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body
  });

  if (!response.ok) {
    req.session.discordTokens = null;
    return null;
  }

  const refreshed = await response.json();
  req.session.discordTokens = {
    accessToken: refreshed.access_token,
    refreshToken: refreshed.refresh_token,
    expiresAt: Date.now() + Number(refreshed.expires_in || 0) * 1000
  };

  return refreshed.access_token;
}

async function requireLogin(req, res, next) {
  if (!req.session.discordUser) {
    return res.status(401).json({ error: "NOT_LOGGED_IN" });
  }
  next();
}

app.get("/auth/discord", authLimiter, (req, res) => {
  if (!configIsValid()) {
    return res.status(500).send("Discord OAuth2 chưa được cấu hình.");
  }

  const state = crypto.randomBytes(24).toString("hex");
  req.session.oauthState = state;

  const params = new URLSearchParams({
    client_id: process.env.DISCORD_CLIENT_ID,
    redirect_uri: process.env.DISCORD_REDIRECT_URI,
    response_type: "code",
    scope: "identify guilds",
    state
  });

  req.session.save((error) => {
    if (error) return res.status(500).send("Không thể tạo phiên đăng nhập.");
    res.redirect("https://discord.com/oauth2/authorize?" + params.toString());
  });
});

app.get("/auth/discord/callback", authLimiter, async (req, res) => {
  try {
    const { code, state, error } = req.query;

    if (error) return res.redirect("/login.html?login=cancelled");
    if (!code || !state || !req.session.oauthState ||
        state !== req.session.oauthState) {
      return res.status(400).send("Yêu cầu đăng nhập không hợp lệ. Hãy thử lại.");
    }

    delete req.session.oauthState;

    const tokenBody = new URLSearchParams({
      client_id: process.env.DISCORD_CLIENT_ID,
      client_secret: process.env.DISCORD_CLIENT_SECRET,
      grant_type: "authorization_code",
      code: String(code),
      redirect_uri: process.env.DISCORD_REDIRECT_URI
    });

    const tokenResponse = await fetch("https://discord.com/api/v10/oauth2/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: tokenBody
    });

    if (!tokenResponse.ok) {
      return res.status(502).send("Discord không cấp được quyền đăng nhập. Hãy thử lại.");
    }

    const tokenData = await tokenResponse.json();

    const userResponse = await fetch("https://discord.com/api/v10/users/@me", {
      headers: { Authorization: `Bearer ${tokenData.access_token}` }
    });

    if (!userResponse.ok) {
      return res.status(502).send("Không thể lấy thông tin tài khoản Discord.");
    }

    const discordUser = await userResponse.json();

    // Regenerate session after authentication to reduce session-fixation risk.
    req.session.regenerate((sessionError) => {
      if (sessionError) return res.status(500).send("Không thể tạo phiên đăng nhập.");

      req.session.discordUser = {
        id: discordUser.id,
        username: discordUser.username,
        globalName: discordUser.global_name || discordUser.username,
        avatar: discordUser.avatar || null
      };
      req.session.discordTokens = {
        accessToken: tokenData.access_token,
        refreshToken: tokenData.refresh_token,
        expiresAt: Date.now() + Number(tokenData.expires_in || 0) * 1000
      };

      req.session.save((saveError) => {
        if (saveError) return res.status(500).send("Không thể lưu phiên đăng nhập.");
        res.redirect("/dashboard.html");
      });
    });
  } catch (error) {
    console.error("Discord callback error:", error.message);
    res.status(500).send("Đăng nhập gặp lỗi. Vui lòng thử lại.");
  }
});

app.get("/api/me", requireLogin, (req, res) => {
  res.json({ user: req.session.discordUser });
});

app.get("/api/guilds", requireLogin, async (req, res) => {
  try {
    const accessToken = await refreshDiscordTokenIfNeeded(req);
    if (!accessToken) {
      return res.status(401).json({ error: "DISCORD_SESSION_EXPIRED" });
    }

    const response = await fetch("https://discord.com/api/v10/users/@me/guilds", {
      headers: { Authorization: `Bearer ${accessToken}` }
    });

    if (!response.ok) {
      return res.status(502).json({ error: "DISCORD_GUILDS_UNAVAILABLE" });
    }

    const guilds = await response.json();
    const manageableGuilds = guilds
      .filter(isAllowedGuild)
      .map((guild) => ({
        id: guild.id,
        name: guild.name,
        icon: guild.icon,
        owner: Boolean(guild.owner)
      }));

    res.json({ guilds: manageableGuilds });
  } catch (error) {
    console.error("Guild list error:", error.message);
    res.status(500).json({ error: "SERVER_ERROR" });
  }
});

app.post("/api/logout", (req, res) => {
  req.session.destroy((error) => {
    if (error) return res.status(500).json({ error: "LOGOUT_FAILED" });
    res.clearCookie("arizu.sid", {
      httpOnly: true,
      secure: isProduction,
      sameSite: "lax"
    });
    res.json({ success: true });
  });
});

app.get("/api/health", (req, res) => {
  res.json({ status: "ok", service: "ArizuBot API", version: "1.0.0" });
});

app.get("/dashboard.html", (req, res, next) => {
  if (!req.session.discordUser) return res.redirect("/login.html");
  next();
});

app.use((error, req, res, next) => {
  console.error("Unhandled server error:", error);
  res.status(500).json({ error: "INTERNAL_SERVER_ERROR" });
});

app.listen(port, () => {
  console.log(`ArizuBot is running at http://localhost:${port}`);
});
