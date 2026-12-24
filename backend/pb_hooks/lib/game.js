// Required inside handlers: PocketBase callbacks run in separate JS contexts.
module.exports = {
  event() { return $app.findFirstRecordByFilter("events", "active = true"); },
  body(e) { return e.requestInfo().body || {}; },
  name(value) {
    if (typeof value !== "string") throw new BadRequestError("Enter a name of 1-60 characters.");
    const name = String(value || "").trim();
    if (!name || name.length > 60) throw new BadRequestError("Enter a name of 1–60 characters.");
    return name;
  },
  game(code) {
    const records = $app.findRecordsByFilter("games", "game_code = {:code}", "", 1, 0, { code: String(code).trim().toLowerCase() });
    if (!records.length) throw new NotFoundError("This game has closed or the code is incorrect.");
    return records[0];
  },
  member(game, auth) { return !!auth && (game.getString("owner") === auth.id || game.getStringSlice("players").includes(auth.id)); },
  owner(game, auth) { if (!auth || game.getString("owner") !== auth.id) throw new ForbiddenError("Only the host can do that."); },
  user(name, guest) { const user = new Record($app.findCollectionByNameOrId("users")); user.set("name", name); user.set("guest", guest); user.setRandomPassword(); $app.save(user); return user; },
  identity(user) { return { id: user.id, name: user.getString("name"), guest: user.getBool("guest"), rule_admin: !user.getBool("guest") && user.getBool("rule_admin"), collectionId: user.collection().id, collectionName: "users" }; },
  active() { const event = this.event(); if (!event.getBool("enabled")) throw new ForbiddenError("The game is unavailable."); return event; },
  state(game) {
    const players = game.getStringSlice("players").map(id => {
      const user = $app.findRecordById("users", id);
      let songs = [];
      try { songs = $app.findFirstRecordByFilter("votes", "game = {:g} && user = {:u}", { g: game.id, u: id }).getStringSlice("songs"); } catch (_) {}
      return { id, name: user.getString("name"), songs };
    });
    return { id: game.id, game_code: game.getString("game_code"), owner: game.getString("owner"), event: game.getString("event"), delay: game.getInt("delay"), players };
  },
  normalise(value) { return String(value || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]/g, ""); },
  ingest(event, item, app = $app) {
    const title = String(item.title || ""); const artist = String(item.artist || "");
    if (!title || !artist || !item.event_key || !Number.isFinite(Date.parse(item.played_at))) throw new BadRequestError("Invalid play event.");
    const existing = app.findRecordsByFilter("played", "event = {:e} && session = {:s} && event_key = {:k}", "", 1, 0,
      { e: event.id, s: event.getString("session"), k: item.event_key });
    if (existing.length) return existing[0];
    let song = item.song ? app.findRecordById("songs", item.song) : null;
    if (song && song.getInt("year") !== event.getInt("year")) throw new BadRequestError("Wrong catalogue year.");
    if (!song) {
      const canonTitle = v => this.normalise(String(v).replace(/\s*\[(?:ft\.?|feat\.?).*?\]/ig, ""));
      const candidates = app.findRecordsByFilter("songs", "year = {:year}", "", 2000, 0,
        { year: event.getInt("year") }).filter(s => canonTitle(s.getString("name")) === canonTitle(title));
      const matches = candidates.filter(s => s.getString("searchable_artist") === this.normalise(artist) ||
        (s.get("aliases") || []).some(a => this.normalise(a) === this.normalise(artist)));
      if (matches.length === 1) song = matches[0];
    }
    // Only a new feed play consumes a position. The caller saves the event in this transaction.
    let position = item.position || 0;
    if (item.countdown) {
      const next = event.getInt("next_position");
      if (!position && next >= 1 && next <= 100) position = next;
      if (position) event.set("next_position", position - 1);
    }
    const play = new Record(app.findCollectionByNameOrId("played"));
    play.load({ event: event.id, session: event.getString("session"), song: song?.id || "", title, artist,
      event_key: String(item.event_key), played_at: new Date(item.played_at).toISOString(), countdown_position: position });
    app.save(play); return play;
  }
};
