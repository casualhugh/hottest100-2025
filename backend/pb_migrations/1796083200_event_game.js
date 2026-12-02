// Fresh annual deployment schema. Do not apply to the previous year's live DB.
migrate((app) => {
  const text = (name, max = 200) => ({ name, type: "text", max });
  const date = (name) => ({ name, type: "date" });
  const number = (name, max) => ({ name, type: "number", min: 0, max, onlyInt: true });
  const relation = (name, id, maxSelect = 1) => ({ name, type: "relation", collectionId: id, maxSelect, cascadeDelete: false });
  const locked = { listRule: null, viewRule: null, createRule: null, updateRule: null, deleteRule: null };
  let users;
  try { users = app.findCollectionByNameOrId("users"); } catch (_) { users = new Collection({ name: "users", type: "auth" }); }
  users.listRule = null; users.viewRule = "id = @request.auth.id";
  users.createRule = null; users.updateRule = null; users.deleteRule = null;
  users.passwordAuth.enabled = false;
  users.fields.add(new TextField({ name: "name", max: 60 }));
  users.fields.add(new BoolField({ name: "guest", hidden: true }));
  app.save(users);

  const events = new Collection({ name: "events", type: "base", ...locked,
    listRule: "", viewRule: "", fields: [text("title"), number("year", 2100), date("starts_at"), date("ends_at"),
      { name: "enabled", type: "bool" }, { name: "active", type: "bool" },
      { name: "phase", type: "select", values: ["auto", "upcoming", "live", "finished"], maxSelect: 1 },
      text("finished_message", 500), number("default_delay", 120), text("session", 80),
      { name: "feed_enabled", type: "bool" }, number("next_position", 200), date("feed_checked_at"), text("feed_error", 300)] });
  app.save(events);
  const songs = new Collection({ name: "songs", type: "base", ...locked, listRule: "", viewRule: "",
    fields: [text("source_key", 300), text("name", 300), text("artist", 300), text("game_rule", 2000),
      text("searchable_name", 300), text("searchable_artist", 300), { name: "aliases", type: "json" },
      number("year", 2100)], indexes: ["CREATE UNIQUE INDEX idx_song_source_year ON songs (source_key, year)"] });
  app.save(songs);
  songs.fields.getByName("id").max = 100; songs.fields.getByName("id").min = 1;
  songs.fields.getByName("id").pattern = "^[a-zA-Z0-9_]+$";
  app.save(songs);
  const games = new Collection({ name: "games", type: "base", ...locked,
    listRule: "owner = @request.auth.id || players.id ?= @request.auth.id",
    viewRule: "owner = @request.auth.id || players.id ?= @request.auth.id",
    fields: [relation("owner", users.id), relation("players", users.id, 500), relation("event", events.id),
      text("game_code", 30), number("delay", 120), { ...text("display_key", 100), hidden: true }],
    indexes: ["CREATE UNIQUE INDEX idx_game_code ON games (game_code)"] });
  app.save(games);
  const votes = new Collection({ name: "votes", type: "base", ...locked,
    listRule: "game.owner = @request.auth.id || game.players.id ?= @request.auth.id",
    viewRule: "game.owner = @request.auth.id || game.players.id ?= @request.auth.id",
    fields: [relation("game", games.id), relation("user", users.id), relation("songs", songs.id, 10)],
    indexes: ["CREATE UNIQUE INDEX idx_votes_game_user ON votes (game, user)"] });
  app.save(votes);
  const played = new Collection({ name: "played", type: "base", ...locked, listRule: "", viewRule: "",
    fields: [relation("event", events.id), relation("song", songs.id), text("session", 80),
      text("event_key", 200), date("played_at"), number("countdown_position", 200), text("title", 300), text("artist", 300)],
    indexes: ["CREATE UNIQUE INDEX idx_play_key ON played (event, session, event_key)", "CREATE INDEX idx_play_time ON played (event, session, played_at)"] });
  app.save(played);
  app.save(new Collection({ name: "feedback", type: "base", ...locked,
    fields: [relation("user", users.id), text("category", 30), text("message", 2000), text("version", 80), date("submitted_at")] }));
  // Capability tokens for display pairing are never exposed through the collections API.
  app.save(new Collection({ name: "pairings", type: "base", ...locked,
    fields: [text("code", 10), { ...text("secret", 100), hidden: true }, relation("game", games.id), date("expires_at")],
    indexes: ["CREATE UNIQUE INDEX idx_pair_code ON pairings (code)"] }));
  const event = new Record(events);
  event.load({ title: "Hottest 100 The Game", year: 2026, starts_at: "2027-01-23 01:00:00Z", ends_at: "2027-01-23 10:00:00Z",
    enabled: true, active: true, phase: "auto", finished_message: "Cya next year!", default_delay: 30,
    session: "hottest100-2026", feed_enabled: false, next_position: 100 });
  app.save(event);
}, () => { throw new Error("Annual schema rollback is intentionally manual: restore a backup instead."); });
