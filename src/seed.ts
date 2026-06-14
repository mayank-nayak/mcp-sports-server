/**
 * Seeds a local SQLite database (sports.db) with REAL NBA game data from
 * FiveThirtyEight's historical Elo dataset (every NBA/BAA game, 1946–2015).
 *
 * Source: https://github.com/fivethirtyeight/data/tree/master/nba-elo
 *
 * The CSV stores two rows per game (one per team, flagged by `_iscopy`).
 * We keep only the primary row (`_iscopy = 0`) and derive home/away from
 * the `game_location` field, producing one clean row per game.
 *
 * Run with:  npm run seed
 */
import Database from "better-sqlite3";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { existsSync, readFileSync, writeFileSync, rmSync } from "node:fs";

const __dirname = dirname(fileURLToPath(import.meta.url));
const DB_PATH = join(__dirname, "..", "sports.db");
const CSV_PATH = join(__dirname, "..", "nbaallelo.csv");
const CSV_URL =
  "https://raw.githubusercontent.com/fivethirtyeight/data/master/nba-elo/nbaallelo.csv";

// --- Load the CSV (cache locally so re-seeding works offline) --------------
async function loadCsv(): Promise<string> {
  if (existsSync(CSV_PATH)) {
    console.error("Using cached nbaallelo.csv");
    return readFileSync(CSV_PATH, "utf8");
  }
  console.error("Downloading real NBA dataset from FiveThirtyEight...");
  const res = await fetch(CSV_URL);
  if (!res.ok) throw new Error(`Download failed: HTTP ${res.status}`);
  const text = await res.text();
  writeFileSync(CSV_PATH, text);
  console.error(`Cached dataset -> nbaallelo.csv (${(text.length / 1e6).toFixed(1)} MB)`);
  return text;
}

/** "11/1/1946" -> "1946-11-01" for clean sorting. */
function toIsoDate(d: string): string {
  const [m, day, y] = d.split("/");
  return `${y}-${m.padStart(2, "0")}-${day.padStart(2, "0")}`;
}

async function main() {
  const csv = await loadCsv();
  const lines = csv.trim().split("\n");
  const header = lines[0].split(",");

  // Resolve column positions by name (robust to column reordering).
  const col = (name: string) => {
    const i = header.indexOf(name);
    if (i === -1) throw new Error(`Missing column: ${name}`);
    return i;
  };
  const C = {
    iscopy: col("_iscopy"),
    game_id: col("game_id"),
    year: col("year_id"),
    date: col("date_game"),
    playoffs: col("is_playoffs"),
    team: col("team_id"),
    fran: col("fran_id"),
    pts: col("pts"),
    opp: col("opp_id"),
    oppFran: col("opp_fran"),
    oppPts: col("opp_pts"),
    loc: col("game_location"), // H / A / N (from this team's perspective)
  };

  // Start from a clean slate so stale tables/foreign keys can't block re-seeding.
  for (const ext of ["", "-wal", "-shm"]) rmSync(DB_PATH + ext, { force: true });

  const db = new Database(DB_PATH);
  db.pragma("journal_mode = WAL");
  db.exec(`
    DROP TABLE IF EXISTS games;
    DROP TABLE IF EXISTS teams;

    CREATE TABLE teams (
      id         TEXT PRIMARY KEY,   -- team abbreviation, e.g. 'LAL'
      franchise  TEXT NOT NULL       -- franchise name,    e.g. 'Lakers'
    );

    CREATE TABLE games (
      id            TEXT PRIMARY KEY,
      season        INTEGER NOT NULL,
      game_date     TEXT NOT NULL,
      is_playoffs   INTEGER NOT NULL,
      neutral       INTEGER NOT NULL,
      home_team_id  TEXT NOT NULL REFERENCES teams(id),
      away_team_id  TEXT NOT NULL REFERENCES teams(id),
      home_score    INTEGER NOT NULL,
      away_score    INTEGER NOT NULL
    );

    CREATE INDEX idx_games_season ON games(season);
    CREATE INDEX idx_games_home   ON games(home_team_id);
    CREATE INDEX idx_games_away   ON games(away_team_id);
  `);

  const upsertTeam = db.prepare("INSERT OR IGNORE INTO teams (id, franchise) VALUES (?, ?)");
  const insertGame = db.prepare(`
    INSERT OR IGNORE INTO games
      (id, season, game_date, is_playoffs, neutral, home_team_id, away_team_id, home_score, away_score)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  let games = 0;
  const load = db.transaction(() => {
    for (let i = 1; i < lines.length; i++) {
      const f = lines[i].split(",");
      if (f[C.iscopy] !== "0") continue; // keep one row per game

      const team = f[C.team], opp = f[C.opp];
      const pts = parseInt(f[C.pts], 10), oppPts = parseInt(f[C.oppPts], 10);
      if (!team || !opp || Number.isNaN(pts) || Number.isNaN(oppPts)) continue;

      upsertTeam.run(team, f[C.fran] || team);
      upsertTeam.run(opp, f[C.oppFran] || opp);

      const loc = f[C.loc];
      const neutral = loc === "N" ? 1 : 0;
      // game_location is from THIS team's perspective.
      const teamIsHome = loc !== "A"; // 'H' or 'N' -> treat team as home slot
      const [homeId, awayId, homeScore, awayScore] = teamIsHome
        ? [team, opp, pts, oppPts]
        : [opp, team, oppPts, pts];

      insertGame.run(
        f[C.game_id],
        parseInt(f[C.year], 10),
        toIsoDate(f[C.date]),
        parseInt(f[C.playoffs], 10),
        neutral,
        homeId,
        awayId,
        homeScore,
        awayScore
      );
      games++;
    }
  });
  load();

  const counts = {
    teams: (db.prepare("SELECT COUNT(*) c FROM teams").get() as any).c,
    games: (db.prepare("SELECT COUNT(*) c FROM games").get() as any).c,
    seasons: (db.prepare("SELECT COUNT(DISTINCT season) c FROM games").get() as any).c,
  };
  const span = db
    .prepare("SELECT MIN(season) lo, MAX(season) hi FROM games")
    .get() as any;

  db.close();
  console.error(`Seeded sports.db ->`, counts, `(seasons ${span.lo}–${span.hi})`);
}

main().catch((e) => {
  console.error("Seed failed:", e.message);
  process.exit(1);
});
