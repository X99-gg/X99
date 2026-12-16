-- X99 사용자 정보
CREATE TABLE IF NOT EXISTS users (
  uid TEXT PRIMARY KEY,
  coins INTEGER NOT NULL DEFAULT 0,
  unlocked_games JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- X99 게임 방
CREATE TABLE IF NOT EXISTS rooms (
  code VARCHAR(12) PRIMARY KEY,
  host_uid TEXT NOT NULL,
  players JSONB NOT NULL DEFAULT '[]'::jsonb,
  spectators JSONB NOT NULL DEFAULT '[]'::jsonb,
  status TEXT NOT NULL DEFAULT 'waiting',
  selected_game TEXT,
  game_state JSONB NOT NULL DEFAULT '{}'::jsonb,
  max_players INTEGER NOT NULL DEFAULT 10,
  room_title TEXT NOT NULL DEFAULT '새로운 방',
  visibility TEXT NOT NULL DEFAULT 'public',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_active_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ
);

-- X99 채팅 메시지
CREATE TABLE IF NOT EXISTS messages (
  id BIGSERIAL PRIMARY KEY,
  room_code VARCHAR(12) NOT NULL
    REFERENCES rooms(code) ON DELETE CASCADE,
  uid TEXT NOT NULL,
  player_name VARCHAR(12) NOT NULL,
  message TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 검색 및 정리용 인덱스
CREATE INDEX IF NOT EXISTS idx_rooms_expires_at
  ON rooms(expires_at);

CREATE INDEX IF NOT EXISTS idx_messages_room_created
  ON messages(room_code, created_at);
