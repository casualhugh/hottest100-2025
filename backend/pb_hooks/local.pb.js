// Test-only endpoints are absent entirely unless the operator explicitly enables local mode.
if ($os.getenv("HOTTEST_LOCAL") === "1") {
  routerAdd("POST", "/api/hottest/local/host", (e) => {
    const g = require(`${__hooks}/lib/game.js`); const user = g.user(g.name(g.body(e).name || "Local host"), false);
    return e.json(200, { token: user.newAuthToken(), record: g.identity(user) });
  }, $apis.bodyLimit(4096));
  routerAdd("POST", "/api/hottest/local/catalogue", (e) => {
    if (e.auth.getBool("guest")) throw new ForbiddenError();
    const { songs: rows, overwrite_rules: overwrite } = e.requestInfo().body;
    if (!Array.isArray(rows) || rows.length > 100) throw new BadRequestError("Use batches of up to 100 songs.");
    $app.runInTransaction(app => { for (const row of rows) {
      let r; try { r = app.findRecordById("songs", row.id); } catch (_) { r = new Record(app.findCollectionByNameOrId("songs")); }
      const { game_rule, ...metadata } = row;
      if (!r.isNew() && r.getInt("year") !== row.year) throw new BadRequestError("Song belongs to a different year.");
      if (r.isNew() || overwrite === true) r.set("game_rule", game_rule || "");
      r.load(metadata); app.save(r);
    } }); return e.json(200, { count: rows.length });
  }, $apis.requireAuth("users"), $apis.bodyLimit(262144));
  routerAdd("POST", "/api/hottest/local/simulate", (e) => {
    if (e.auth.getBool("guest")) throw new ForbiddenError();
    const g = require(`${__hooks}/lib/game.js`); const event = g.event(); const b = g.body(e);
    if (b.reset) {
      for (const r of $app.findAllRecords("played", $dbx.hashExp({ event: event.id }))) $app.delete(r);
    }
    if (b.phase) event.set("phase", b.phase);
    if (b.phase) $app.save(event);
    if (b.song) {
      const song = $app.findRecordById("songs", b.song);
      const play = g.ingest(event, { song: song.id, title: song.getString("name"), artist: song.getString("artist"),
        event_key: b.key || $security.randomString(20), played_at: b.played_at || new Date().toISOString(), position: b.position || 100 });
      return e.json(200, { id: play.id });
    } return e.json(200, { success: true });
  }, $apis.requireAuth("users"), $apis.bodyLimit(4096));
}
