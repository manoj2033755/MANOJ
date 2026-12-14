import express from "express";
import dotenv from "dotenv";
import OpenAI from "openai";
import pg from "pg";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import cookieParser from "cookie-parser";
import path from "path";
import { fileURLToPath } from "url";

dotenv.config();

const { Pool } = pg;
const app = express();
const port = process.env.PORT || 3000;
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const pool = process.env.DATABASE_URL ? new Pool({ connectionString: process.env.DATABASE_URL }) : null;

app.use(express.json({ limit: "1mb" }));
app.use(cookieParser());
app.use(express.static(path.join(__dirname, "public")));

function sign(user) {
  return jwt.sign({ id: user.id, email: user.email }, process.env.JWT_SECRET || "dev-only-secret", { expiresIn: "7d" });
}

function auth(req, res, next) {
  try {
    const token = req.cookies.super_health_session;
    if (!token) return res.status(401).json({ error: "Login required." });
    req.user = jwt.verify(token, process.env.JWT_SECRET || "dev-only-secret");
    next();
  } catch {
    return res.status(401).json({ error: "Session expired. Please log in again." });
  }
}

function requireDb(res) {
  if (!pool) {
    res.status(503).json({ error: "DATABASE_URL is not configured." });
    return false;
  }
  return true;
}

app.post("/api/auth/register", async (req, res) => {
  if (!requireDb(res)) return;
  const { name, email, password } = req.body || {};
  if (!name || !email || !password || String(password).length < 8) {
    return res.status(400).json({ error: "Name, email and password (8+ characters) are required." });
  }
  try {
    const normalized = String(email).trim().toLowerCase();
    const hash = await bcrypt.hash(password, 12);
    const result = await pool.query(
      "INSERT INTO users (name,email,password_hash) VALUES ($1,$2,$3) RETURNING id,name,email,created_at",
      [String(name).trim(), normalized, hash]
    );
    res.cookie("super_health_session", sign(result.rows[0]), {
      httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production",
      maxAge: 7 * 24 * 60 * 60 * 1000
    });
    res.json({ user: result.rows[0] });
  } catch (e) {
    if (e.code === "23505") return res.status(409).json({ error: "Email is already registered." });
    console.error(e);
    res.status(500).json({ error: "Registration failed." });
  }
});

app.post("/api/auth/login", async (req, res) => {
  if (!requireDb(res)) return;
  const { email, password } = req.body || {};
  try {
    const normalized = String(email || "").trim().toLowerCase();
    const r = await pool.query("SELECT id,name,email,password_hash,created_at FROM users WHERE email=$1", [normalized]);
    if (!r.rows[0] || !(await bcrypt.compare(String(password || ""), r.rows[0].password_hash))) {
      return res.status(401).json({ error: "Invalid email or password." });
    }
    const u = { id:r.rows[0].id, name:r.rows[0].name, email:r.rows[0].email, created_at:r.rows[0].created_at };
    res.cookie("super_health_session", sign(u), {
      httpOnly:true, sameSite:"lax", secure:process.env.NODE_ENV === "production",
      maxAge:7*24*60*60*1000
    });
    res.json({ user:u });
  } catch (e) {
    console.error(e); res.status(500).json({ error: "Login failed." });
  }
});

app.post("/api/auth/logout", (req,res) => {
  res.clearCookie("super_health_session");
  res.json({ ok:true });
});

app.get("/api/me", auth, async (req,res) => {
  if (!requireDb(res)) return;
  const r = await pool.query("SELECT id,name,email,created_at FROM users WHERE id=$1", [req.user.id]);
  res.json({ user:r.rows[0] || null });
});

app.post("/api/measurements", auth, async (req,res) => {
  if (!requireDb(res)) return;
  const p = req.body || {};
  const r = await pool.query(`
    INSERT INTO measurements
    (user_id,age,sex,height_cm,weight_kg,heart_rate_bpm,breathing_rate,systolic_mmhg,diastolic_mmhg,spo2_percent,temperature_c,symptoms)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
    RETURNING *`,
    [
      req.user.id, p.age || null, p.sex || null, p.height_cm || null, p.weight_kg || null,
      p.heart_rate_bpm || null, p.breathing_rate || null, p.systolic || null, p.diastolic || null,
      p.spo2 || null, p.temperature_c || null, p.symptoms || null
    ]
  );
  res.json({ measurement:r.rows[0] });
});

app.get("/api/measurements", auth, async (req,res) => {
  if (!requireDb(res)) return;
  const limit = Math.min(Math.max(Number(req.query.limit || 100), 1), 500);
  const r = await pool.query(
    `SELECT id,recorded_at,age,sex,height_cm,weight_kg,heart_rate_bpm,breathing_rate,
            systolic_mmhg,diastolic_mmhg,spo2_percent,temperature_c,symptoms
     FROM measurements WHERE user_id=$1 ORDER BY recorded_at ASC LIMIT $2`,
    [req.user.id, limit]
  );
  res.json({ measurements:r.rows });
});

app.get("/api/report", auth, async (req,res) => {
  if (!requireDb(res)) return;
  const r = await pool.query(
    `SELECT recorded_at,weight_kg,heart_rate_bpm,breathing_rate,systolic_mmhg,diastolic_mmhg,spo2_percent,temperature_c,symptoms
     FROM measurements WHERE user_id=$1 ORDER BY recorded_at ASC`,
    [req.user.id]
  );
  res.json({ measurements:r.rows });
});

function safetyPrompt() {
  return `
You are the AI health-information assistant inside SUPER HEALTH.
Provide general educational information only. Do not diagnose, prescribe medicines, or claim certainty.
Do not claim that a browser or phone camera can reliably measure blood pressure, SpO2, or circulation without validated hardware.
Use user-provided readings as context, not as proof of a diagnosis.
For severe or persistent symptoms, recommend professional medical evaluation.
For emergency warning signs such as severe chest pain, severe breathing difficulty, fainting, new one-sided weakness, confusion, or severe bleeding, advise immediate emergency care.
Nutrition advice must be general and educational.
Keep answers simple and practical.
`;
}

app.post("/api/health-assistant", async (req,res) => {
  try {
    if (!process.env.OPENAI_API_KEY) return res.status(503).json({ error:"OpenAI API key is not configured." });
    const client = new OpenAI({ apiKey:process.env.OPENAI_API_KEY });
    const response = await client.responses.create({
      model: process.env.OPENAI_MODEL || "gpt-5.6-luna",
      instructions: safetyPrompt(),
      input: String(req.body?.prompt || "").slice(0,12000)
    });
    res.json({ answer:response.output_text });
  } catch(e) {
    console.error(e);
    res.status(500).json({ error:"The AI assistant could not respond right now." });
  }
});

app.get("*", (req,res) => res.sendFile(path.join(__dirname,"public","index.html")));

app.listen(port,()=>console.log(`SUPER HEALTH running on http://localhost:${port}`));
