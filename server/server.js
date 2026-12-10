
import express from "express";
import cors from "cors";
import http from "http";
import { Server } from "socket.io";
import pg from "pg";
import "dotenv/config";

const { Pool } = pg;
const app = express();
const server = http.createServer(app);

const PORT = process.env.PORT || 10000;
const FRONTEND_URL = "https://x99-gg.github.io";
const MAX_PLAYERS = 10;
const IDLE_TTL = 3 * 60 * 60 * 1000;
const END_TTL = 2 * 60 * 60 * 1000;

app.use(cors({ origin: FRONTEND_URL }));
app.use(express.json({ limit: "1mb" }));

const io = new Server(server, {
  cors: {
    origin: FRONTEND_URL,
    methods: ["GET", "POST"]
  }
});

const db = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false }
});

const now = () => Date.now();

function roomShape(row) {
  if (!row) return null;

  const players = row.players || [];
  const spectators = row.spectators || [];

  return {
    hostUid: row.host_uid,
    players,
    spectators,
    memberUids: [...players, ...spectators].map(p => p.uid),
    status: row.status,
    selectedGame: row.selected_game === null
      ? null
      : Number(row.selected_game),
    selectedGameAt: row.selected_game_at,
    game: row.game_state || null,
    maxPlayers: row.max_players,
    createdAt: row.created_at,
    lastActiveAt: row.last_active_at,
    expiresAt: row.expires_at
  };
}

async function getRoom(code, client = db) {
  const result = await client.query(
    "SELECT * FROM rooms WHERE code = $1",
    [code]
  );
  return roomShape(result.rows[0]);
}

async function publishRoom(code) {
  const room = await getRoom(code);
  if (room) io.to(`room:${code}`).emit("room:update", room);
  return room;
}

app.get("/", (req, res) => {
  res.json({
    name: "X99 Server",
    status: "online"
  });
});

app.get("/health", async (req, res) => {
  try {
    await db.query("SELECT 1");
    res.json({ status: "healthy", database: "connected" });
  } catch (error) {
    console.error(error);
    res.status(503).json({
      status: "error",
      database: "disconnected"
    });
  }
});

// 방 생성
app.post("/api/rooms", async (req, res) => {
  const { uid, name } = req.body || {};

  if (!uid || !name) {
    return res.status(400).json({ error: "INVALID_USER" });
  }

  const client = await db.connect();

  try {
    await client.query("BEGIN");

    let code = null;

    for (let i = 0; i < 12; i++) {
      const candidate = String(
        Math.floor(100000 + Math.random() * 900000)
      );

      const exists = await client.query(
        "SELECT 1 FROM rooms WHERE code = $1",
        [candidate]
      );

      if (!exists.rowCount) {
        code = candidate;
        break;
      }
    }

    if (!code) throw new Error("ROOM_CODE_RETRY");

    const players = [{
      uid,
      name: String(name).slice(0, 12),
      joinedAt: now()
    }];

    await client.query(
      `INSERT INTO rooms
       (code, host_uid, players, spectators, status,
        selected_game, game_state, max_players,
        created_at, last_active_at, expires_at)
       VALUES ($1, $2, $3, '[]', 'waiting',
               NULL, 'null', $4, NOW(), NOW(), $5)`,
      [
        code,
        uid,
        JSON.stringify(players),
        MAX_PLAYERS,
        new Date(now() + IDLE_TTL)
      ]
    );

    await client.query("COMMIT");

    const room = await getRoom(code);
    res.json({ code, room });
  } catch (error) {
    await client.query("ROLLBACK");
    console.error(error);
    res.status(500).json({ error: error.message });
  } finally {
    client.release();
  }
});

// 방 참가
app.post("/api/rooms/:code/join", async (req, res) => {
  const { uid, name, role = "player" } = req.body || {};
  const code = req.params.code;

  if (!uid || !name || !["player", "spectator"].includes(role)) {
    return res.status(400).json({ error: "INVALID_USER" });
  }

  const client = await db.connect();

  try {
    await client.query("BEGIN");

    const result = await client.query(
      "SELECT * FROM rooms WHERE code = $1 FOR UPDATE",
      [code]
    );

    if (!result.rowCount) throw new Error("ROOM_NOT_FOUND");

    const room = roomShape(result.rows[0]);
    if (room.memberUids.includes(uid)) {
      await client.query("COMMIT");
      return res.json({ room });
    }

    const entry = {
      uid,
      name: String(name).slice(0, 12),
      joinedAt: now()
    };

    const players = [...room.players];
    const spectators = [...room.spectators];

    if (role === "spectator") {
      spectators.push(entry);
    } else {
      if (players.length >= room.maxPlayers) {
        throw new Error("ROOM_FULL");
      }
      players.push(entry);
    }

    await client.query(
      `UPDATE rooms
       SET players = $2, spectators = $3,
           last_active_at = NOW(), expires_at = $4
       WHERE code = $1`,
      [
        code,
        JSON.stringify(players),
        JSON.stringify(spectators),
        new Date(now() + IDLE_TTL)
      ]
    );

    await client.query("COMMIT");

    const updated = await publishRoom(code);
    res.json({ room: updated });
  } catch (error) {
    await client.query("ROLLBACK");
    res.status(400).json({ error: error.message });
  } finally {
    client.release();
  }
});

// 방 데이터 변경
app.patch("/api/rooms/:code", async (req, res) => {
  const code = req.params.code;
  const { uid, changes } = req.body || {};

  if (!uid || !changes || typeof changes !== "object") {
    return res.status(400).json({ error: "INVALID_REQUEST" });
  }

  const client = await db.connect();

  try {
    await client.query("BEGIN");

    const result = await client.query(
      "SELECT * FROM rooms WHERE code = $1 FOR UPDATE",
      [code]
    );

    if (!result.rowCount) throw new Error("ROOM_NOT_FOUND");

    const room = roomShape(result.rows[0]);

    if (!room.memberUids.includes(uid)) {
      throw new Error("NOT_A_MEMBER");
    }

    const allowed = [
      "players",
      "spectators",
      "status",
      "selectedGame",
      "selectedGameAt",
      "game",
      "hostUid"
    ];

    const patch = {};
    for (const key of allowed) {
      if (Object.hasOwn(changes, key)) patch[key] = changes[key];
    }

    if (patch.hostUid && room.hostUid !== uid) {
      throw new Error("HOST_ONLY");
    }

    if (patch.selectedGame !== undefined && room.hostUid !== uid) {
      throw new Error("HOST_ONLY");
    }

    const players = patch.players ?? room.players;
    const spectators = patch.spectators ?? room.spectators;

    if (!Array.isArray(players) || !Array.isArray(spectators)) {
      throw new Error("INVALID_MEMBERS");
    }

    const memberUids = [...players, ...spectators].map(p => p.uid);

    if (!memberUids.includes(uid)) {
      throw new Error("CANNOT_REMOVE_SELF");
    }

    const status = patch.status ?? room.status;
    const ttl = status === "finished" ? END_TTL : IDLE_TTL;

    await client.query(
      `UPDATE rooms
       SET host_uid = $2,
           players = $3,
           spectators = $4,
           status = $5,
           selected_game = $6,
           selected_game_at = $7,
           game_state = $8,
           last_active_at = NOW(),
           expires_at = $9
       WHERE code = $1`,
      [
        code,
        patch.hostUid ?? room.hostUid,
        JSON.stringify(players),
        JSON.stringify(spectators),
        status,
        patch.selectedGame === undefined
          ? room.selectedGame
          : patch.selectedGame,
        patch.selectedGameAt ?? room.selectedGameAt,
        JSON.stringify(patch.game === undefined ? room.game : patch.game),
        new Date(now() + ttl)
      ]
    );

    await client.query("COMMIT");

    const updated = await publishRoom(code);
    res.json({ room: updated });
  } catch (error) {
    await client.query("ROLLBACK");
    res.status(400).json({ error: error.message });
  } finally {
    client.release();
  }
});

// 방 나가기
app.post("/api/rooms/:code/leave", async (req, res) => {
  const { uid } = req.body || {};
  const code = req.params.code;

  if (!uid) return res.status(400).json({ error: "INVALID_USER" });

  const client = await db.connect();

  try {
    await client.query("BEGIN");

    const result = await client.query(
      "SELECT * FROM rooms WHERE code = $1 FOR UPDATE",
      [code]
    );

    if (!result.rowCount) throw new Error("ROOM_NOT_FOUND");

    const room = roomShape(result.rows[0]);

    let players = room.players.filter(p => p.uid !== uid);
    const spectators = room.spectators.filter(p => p.uid !== uid);

    if (room.hostUid === uid && players.length) {
      const newHost = players[0].uid;

      await client.query(
        `UPDATE rooms
         SET host_uid = $2, players = $3, spectators = $4,
             last_active_at = NOW(), expires_at = $5
         WHERE code = $1`,
        [
          code,
          newHost,
          JSON.stringify(players),
          JSON.stringify(spectators),
          new Date(now() + IDLE_TTL)
        ]
      );
    } else if (!players.length && !spectators.length) {
      await client.query("DELETE FROM rooms WHERE code = $1", [code]);
    } else {
      await client.query(
        `UPDATE rooms
         SET players = $2, spectators = $3,
             last_active_at = NOW(), expires_at = $4
         WHERE code = $1`,
        [
          code,
          JSON.stringify(players),
          JSON.stringify(spectators),
          new Date(now() + IDLE_TTL)
        ]
      );
    }

    await client.query("COMMIT");

    const updated = await publishRoom(code);
    res.json({ room: updated });
  } catch (error) {
    await client.query("ROLLBACK");
    res.status(400).json({ error: error.message });
  } finally {
    client.release();
  }
});

// 채팅 보내기
app.post("/api/rooms/:code/messages", async (req, res) => {
  const { uid, name, text } = req.body || {};
  const code = req.params.code;

  if (!uid || !name || !text || String(text).length > 120) {
    return res.status(400).json({ error: "INVALID_MESSAGE" });
  }

  try {
    const room = await getRoom(code);
    if (!room || !room.memberUids.includes(uid)) {
      return res.status(403).json({ error: "NOT_A_MEMBER" });
    }

    const result = await db.query(
      `INSERT INTO messages
       (room_code, uid, player_name, message)
       VALUES ($1, $2, $3, $4)
       RETURNING id, uid, player_name AS name,
                 message AS text, created_at AS at`,
      [code, uid, String(name).slice(0, 12), String(text).slice(0, 120)]
    );

    io.to(`room:${code}`).emit("chat:new", result.rows[0]);
    res.json({ message: result.rows[0] });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "CHAT_FAILED" });
  }
});

// 최근 채팅 불러오기
app.get("/api/rooms/:code/messages", async (req, res) => {
  try {
    const result = await db.query(
      `SELECT uid, player_name AS name, message AS text,
              created_at AS at
       FROM messages
       WHERE room_code = $1
       ORDER BY created_at DESC
       LIMIT 40`,
      [req.params.code]
    );

    res.json({ messages: result.rows.reverse() });
  } catch (error) {
    res.status(500).json({ error: "CHAT_LOAD_FAILED" });
  }
});

// 실시간 연결
io.on("connection", socket => {
  socket.on("room:watch", async ({ code, uid } = {}) => {
    try {
      const room = await getRoom(code);
      if (!room || !room.memberUids.includes(uid)) {
        socket.emit("room:error", { error: "NOT_A_MEMBER" });
        return;
      }

      socket.join(`room:${code}`);
      socket.emit("room:update", room);
    } catch (error) {
      socket.emit("room:error", { error: "ROOM_LOAD_FAILED" });
    }
  });

  socket.on("room:unwatch", code => {
    socket.leave(`room:${code}`);
  });
});

// 만료된 방 정리
async function cleanupRooms() {
  try {
    await db.query(
      "DELETE FROM rooms WHERE expires_at IS NOT NULL AND expires_at < NOW()"
    );
  } catch (error) {
    console.error("방 정리 실패:", error);
  }
}

setInterval(cleanupRooms, 10 * 60 * 1000);
cleanupRooms();

server.listen(PORT, "0.0.0.0", () => {
  console.log(`X99 Server running on port ${PORT}`);
});
