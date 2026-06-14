/**
 * Seeds a local SQLite database (sports.db) with a small basketball dataset:
 * teams, players, games, and per-game player stats.
 *
 * Run with:  npm run seed
 */
import Database from "better-sqlite3";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const __dirname = dirname(fileURLToPath(import.meta.url));
const DB_PATH = join(__dirname, "..", "sports.db");

const db = new Database(DB_PATH);
db.pragma("journal_mode = WAL");

// --- Schema ---------------------------------------------------------------
db.exec(`
  DROP TABLE IF EXISTS player_stats;
  DROP TABLE IF EXISTS games;
  DROP TABLE IF EXISTS players;
  DROP TABLE IF EXISTS teams;

  CREATE TABLE teams (
    id          INTEGER PRIMARY KEY,
    name        TEXT NOT NULL,
    city        TEXT NOT NULL,
    conference  TEXT NOT NULL CHECK (conference IN ('East', 'West'))
  );

  CREATE TABLE players (
    id        INTEGER PRIMARY KEY,
    name      TEXT NOT NULL,
    team_id   INTEGER NOT NULL REFERENCES teams(id),
    position  TEXT NOT NULL
  );

  CREATE TABLE games (
    id            INTEGER PRIMARY KEY,
    season        TEXT NOT NULL,
    game_date     TEXT NOT NULL,
    home_team_id  INTEGER NOT NULL REFERENCES teams(id),
    away_team_id  INTEGER NOT NULL REFERENCES teams(id),
    home_score    INTEGER NOT NULL,
    away_score    INTEGER NOT NULL
  );

  CREATE TABLE player_stats (
    id         INTEGER PRIMARY KEY,
    player_id  INTEGER NOT NULL REFERENCES players(id),
    game_id    INTEGER NOT NULL REFERENCES games(id),
    points     INTEGER NOT NULL,
    assists    INTEGER NOT NULL,
    rebounds   INTEGER NOT NULL
  );
`);

// --- Data -----------------------------------------------------------------
const teams = [
  [1, "Falcons", "Atlanta", "East"],
  [2, "Pioneers", "Boston", "East"],
  [3, "Surge", "Denver", "West"],
  [4, "Mariners", "Seattle", "West"],
];

const players = [
  // id, name, team_id, position
  [1, "Marcus Reed", 1, "PG"],
  [2, "Andre Cole", 1, "SF"],
  [3, "Tyrese Jackson", 1, "C"],
  [4, "Liam O'Brien", 2, "PG"],
  [5, "Devin Park", 2, "SG"],
  [6, "Noah Bennett", 2, "PF"],
  [7, "Carlos Mendez", 3, "SG"],
  [8, "Jalen Ford", 3, "SF"],
  [9, "Owen Wright", 3, "C"],
  [10, "Ravi Patel", 4, "PG"],
  [11, "Kai Tanaka", 4, "SF"],
  [12, "Eli Novak", 4, "PF"],
];

const games = [
  // id, season, date, home, away, home_score, away_score
  [1, "2024-25", "2025-01-04", 1, 2, 112, 105],
  [2, "2024-25", "2025-01-07", 3, 4, 98, 101],
  [3, "2024-25", "2025-01-11", 2, 3, 120, 117],
  [4, "2024-25", "2025-01-14", 4, 1, 95, 108],
  [5, "2024-25", "2025-01-18", 1, 3, 103, 99],
  [6, "2024-25", "2025-01-21", 2, 4, 110, 113],
];

// Per-game stats: spread across players and games.
const stats: number[][] = [];
let sid = 1;
function addStat(playerId: number, gameId: number, pts: number, ast: number, reb: number) {
  stats.push([sid++, playerId, gameId, pts, ast, reb]);
}
// Game 1 (ATL vs BOS)
addStat(1, 1, 28, 9, 4); addStat(2, 1, 22, 3, 7); addStat(3, 1, 14, 1, 12);
addStat(4, 1, 25, 11, 3); addStat(5, 1, 19, 4, 5); addStat(6, 1, 16, 2, 9);
// Game 2 (DEN vs SEA)
addStat(7, 2, 31, 5, 4); addStat(8, 2, 18, 6, 8); addStat(9, 2, 12, 1, 14);
addStat(10, 2, 27, 12, 3); addStat(11, 2, 21, 4, 6); addStat(12, 2, 15, 2, 10);
// Game 3 (BOS vs DEN)
addStat(4, 3, 33, 10, 4); addStat(5, 3, 24, 5, 5); addStat(6, 3, 18, 3, 11);
addStat(7, 3, 29, 6, 5); addStat(8, 3, 26, 7, 9); addStat(9, 3, 10, 2, 13);
// Game 4 (SEA vs ATL)
addStat(10, 4, 22, 9, 4); addStat(11, 4, 17, 3, 7); addStat(12, 4, 14, 2, 8);
addStat(1, 4, 30, 8, 5); addStat(2, 4, 24, 4, 6); addStat(3, 4, 16, 1, 11);
// Game 5 (ATL vs DEN)
addStat(1, 5, 26, 11, 3); addStat(2, 5, 20, 3, 8); addStat(3, 5, 12, 0, 13);
addStat(7, 5, 28, 4, 5); addStat(8, 5, 19, 5, 7); addStat(9, 5, 9, 1, 12);
// Game 6 (BOS vs SEA)
addStat(4, 6, 27, 13, 4); addStat(5, 6, 22, 4, 6); addStat(6, 6, 15, 2, 10);
addStat(10, 6, 31, 10, 3); addStat(11, 6, 23, 5, 7); addStat(12, 6, 18, 3, 9);

const insertTeam = db.prepare("INSERT INTO teams (id, name, city, conference) VALUES (?, ?, ?, ?)");
const insertPlayer = db.prepare("INSERT INTO players (id, name, team_id, position) VALUES (?, ?, ?, ?)");
const insertGame = db.prepare("INSERT INTO games (id, season, game_date, home_team_id, away_team_id, home_score, away_score) VALUES (?, ?, ?, ?, ?, ?, ?)");
const insertStat = db.prepare("INSERT INTO player_stats (id, player_id, game_id, points, assists, rebounds) VALUES (?, ?, ?, ?, ?, ?)");

const seed = db.transaction(() => {
  for (const t of teams) insertTeam.run(...t);
  for (const p of players) insertPlayer.run(...p);
  for (const g of games) insertGame.run(...g);
  for (const s of stats) insertStat.run(...s);
});
seed();

const counts = {
  teams: (db.prepare("SELECT COUNT(*) c FROM teams").get() as any).c,
  players: (db.prepare("SELECT COUNT(*) c FROM players").get() as any).c,
  games: (db.prepare("SELECT COUNT(*) c FROM games").get() as any).c,
  player_stats: (db.prepare("SELECT COUNT(*) c FROM player_stats").get() as any).c,
};

db.close();
console.error(`Seeded sports.db ->`, counts);
