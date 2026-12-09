import express from "express";
import cors from "cors";
import http from "http";
import { Server } from "socket.io";
import pg from "pg";
import "dotenv/config";

const { Pool } = pg;

const app = express();
const httpServer = http.createServer(app);

const PORT = process.env.PORT || 10000;
const FRONTEND_URL = "https://x99-gg.github.io";

app.use(cors({
  origin: FRONTEND_URL
}));

app.use(express.json());

const io = new Server(httpServer, {
  cors: {
    origin: FRONTEND_URL,
    methods: ["GET", "POST"]
  }
});

// PostgreSQL 연결
const db = process.env.DATABASE_URL
  ? new Pool({
      connectionString: process.env.DATABASE_URL,
      ssl: { rejectUnauthorized: false }
    })
  : null;

// 서버 상태 확인
app.get("/", (req, res) => {
  res.json({
    name: "X99 Server",
    status: "online",
    database: db ? "configured" : "not configured"
  });
});

// 데이터베이스 연결 확인
app.get("/health", async (req, res) => {
  try {
    if (!db) {
      return res.status(503).json({
        status: "waiting",
        database: "not configured"
      });
    }

    await db.query("SELECT 1");

    res.json({
      status: "healthy",
      database: "connected"
    });
  } catch (error) {
    console.error("Database error:", error);
    res.status(503).json({
      status: "error",
      database: "disconnected"
    });
  }
});

// 실시간 접속 확인
io.on("connection", (socket) => {
  console.log("X99 사용자 접속:", socket.id);

  socket.on("disconnect", () => {
    console.log("X99 사용자 연결 종료:", socket.id);
  });
});

// 서버 실행
httpServer.listen(PORT, "0.0.0.0", () => {
  console.log(`X99 Server running on port ${PORT}`);
});
