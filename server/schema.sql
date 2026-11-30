-- Minutes Field schema. Safe to run repeatedly.

CREATE TABLE IF NOT EXISTS teams (
  id            text PRIMARY KEY,
  name          text NOT NULL,
  code          text NOT NULL,
  age_group     text NOT NULL,
  season        text NOT NULL,
  format        smallint NOT NULL CHECK (format IN (7, 11)),
  block_minutes smallint NOT NULL CHECK (block_minutes IN (10, 12)),
  block_count   smallint NOT NULL CHECK (block_count BETWEEN 1 AND 8),
  formation     text NOT NULL,
  sort_order    smallint NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS players (
  id                 text PRIMARY KEY,
  team_id            text NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
  name               text NOT NULL,
  number             smallint NOT NULL CHECK (number BETWEEN 0 AND 99),
  position           text NOT NULL,
  feeling            text NOT NULL DEFAULT 'good' CHECK (feeling IN ('good', 'tired', 'sore')),
  requested_position text,
  photo              text,
  active             boolean NOT NULL DEFAULT true
);

-- Shirt numbers are unique among players currently on the roster.
CREATE UNIQUE INDEX IF NOT EXISTS players_team_number
  ON players (team_id, number) WHERE active;

CREATE TABLE IF NOT EXISTS matches (
  id               text PRIMARY KEY,
  team_id          text NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
  opponent         text NOT NULL,
  played_on        date NOT NULL,
  kickoff          text NOT NULL DEFAULT '',
  venue            text NOT NULL DEFAULT '',
  home             boolean NOT NULL DEFAULT true,
  status           text NOT NULL CHECK (status IN ('planned', 'live', 'completed')),
  score_for        smallint NOT NULL DEFAULT 0 CHECK (score_for >= 0),
  score_against    smallint NOT NULL DEFAULT 0 CHECK (score_against >= 0),
  block_minutes    smallint NOT NULL CHECK (block_minutes IN (10, 12)),
  clock_seconds    integer NOT NULL DEFAULT 0 CHECK (clock_seconds >= 0),
  clock_started_at timestamptz,
  version          integer NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS match_blocks (
  match_id    text NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  block_index smallint NOT NULL,
  formation   text NOT NULL,
  slots       jsonb NOT NULL, -- spot positions, including custom layouts
  PRIMARY KEY (match_id, block_index)
);

-- One row per player per block. The two keys are the database's own guarantee that
-- a spot holds one player and a player holds one spot.
CREATE TABLE IF NOT EXISTS lineup_assignments (
  match_id    text NOT NULL,
  block_index smallint NOT NULL,
  slot_id     text NOT NULL,
  player_id   text NOT NULL REFERENCES players(id),
  PRIMARY KEY (match_id, block_index, slot_id),
  UNIQUE (match_id, block_index, player_id),
  FOREIGN KEY (match_id, block_index)
    REFERENCES match_blocks(match_id, block_index) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS match_events (
  match_id       text NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  id             text NOT NULL,
  seq            smallint NOT NULL,
  type           text NOT NULL CHECK (type IN ('injury', 'red_card')),
  minute         smallint NOT NULL CHECK (minute >= 0),
  block_index    smallint NOT NULL,
  player_id      text NOT NULL REFERENCES players(id),
  replacement_id text REFERENCES players(id),
  position_label text,
  zone           text CHECK (zone IN ('defense', 'midfield', 'attack')),
  blocks_before  jsonb NOT NULL, -- for undo
  PRIMARY KEY (match_id, id)
);
