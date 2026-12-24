// Never register upload routes: screenshots are processed only in the browser.
routerUse((e) => { e.response.header().set("Cache-Control", "no-store"); return e.next(); });
routerAdd("GET", "/api/hottest/config", (e) => {
  const g = require(`${__hooks}/lib/game.js`);
  return e.json(200, { event: g.event(), local: $os.getenv("HOTTEST_LOCAL") === "1", server_time: new Date().toISOString() });
});
routerAdd("GET", "/api/hottest/history", (e) => {
  const g = require(`${__hooks}/lib/game.js`); const event = g.event();
  const local = $os.getenv("HOTTEST_LOCAL") === "1";
  const upcoming = !local && Date.now() < Date.parse(event.getString("starts_at"));
  // Include the previous track for listeners using a radio delay. Keep warm-up plays out of live history.
  const window = local || upcoming ? "" : " && played_at >= {:start} && played_at < {:end}";
  const records = $app.findRecordsByFilter("played", "event = {:e} && session = {:s}" + window, "-played_at", upcoming ? 2 : 250, 0,
    { e: event.id, s: event.getString("session"), start: event.getString("starts_at"), end: event.getString("ends_at") });
  return e.json(200, records.map(r => {
    let song = null; try { song = $app.findRecordById("songs", r.getString("song")); } catch (_) {}
    return { id: r.id, song: r.getString("song"), played_at: r.getString("played_at"),
      position: r.getInt("countdown_position"), title: r.getString("title"), artist: r.getString("artist"), rule: song?.getString("game_rule") || "" };
  }));
});
routerAdd("POST", "/api/hottest/guest", (e) => {
  const g = require(`${__hooks}/lib/game.js`); g.active();
  const user = g.user(g.name(g.body(e).name), true);
  return e.json(200, { token: user.newAuthToken(), record: g.identity(user) });
}, $apis.bodyLimit(4096));
routerAdd("GET", "/api/hottest/me", (e) => {
  const g = require(`${__hooks}/lib/game.js`);
  return e.json(200, g.identity($app.findRecordById("users", e.auth.id)));
}, $apis.requireAuth("users"));
routerAdd("PATCH", "/api/hottest/me", (e) => {
  const g = require(`${__hooks}/lib/game.js`); const body = g.body(e);
  if (Object.keys(body).some(key => key !== "name")) throw new BadRequestError("Only your display name can be changed here.");
  const name = g.name(body.name);
  // Re-read the authenticated record; clients cannot choose the target user or change ownership.
  const user = $app.findRecordById("users", e.auth.id); user.set("name", name); $app.save(user);
  return e.json(200, g.identity(user));
}, $apis.requireAuth("users"), $apis.bodyLimit(4096));
routerAdd("GET", "/api/hottest/my-games", (e) => {
  const g = require(`${__hooks}/lib/game.js`); const event = g.event();
  const games = $app.findAllRecords("games", $dbx.exp("event = {:event} AND (owner = {:user} OR players LIKE {:member})",
    { event: event.id, user: e.auth.id, member: '%"' + e.auth.id + '"%' }));
  return e.json(200, games.map(game => ({ id: game.id, game_code: game.getString("game_code"), owner: game.getString("owner") })));
}, $apis.requireAuth("users"));
routerAdd("POST", "/api/hottest/games", (e) => {
  const g = require(`${__hooks}/lib/game.js`); const event = g.active();
  if (e.auth.getBool("guest")) throw new ForbiddenError("Sign in to host a joinable game.");
  // The users creation rule allows OAuth only; raw records API signup stays blocked.
  let game;
  $app.runInTransaction(app => {
    try { game = app.findFirstRecordByFilter("games", "owner = {:u} && event = {:e}", { u: e.auth.id, e: event.id }); } catch (_) {}
    if (!game) {
      const codes = require(`${__hooks}/lib/codes.js`);
      const code = codes.generate(
        value => app.findRecordsByFilter("games", "game_code = {:code}", "", 1, 0, { code: value }).length > 0,
        length => parseInt($security.randomStringWithAlphabet(8, "0123456789abcdef"), 16) % length);
      game = new Record(app.findCollectionByNameOrId("games"));
      game.load({ owner: e.auth.id, players: [e.auth.id], event: event.id, delay: event.getInt("default_delay"),
        game_code: code, display_key: $security.randomString(48) });
      app.save(game);
    }
  });
  return e.json(200, g.state(game));
}, $apis.requireAuth("users"), $apis.bodyLimit(4096));
routerAdd("POST", "/api/hottest/games/{code}/join", (e) => {
  const g = require(`${__hooks}/lib/game.js`); g.active(); let game = g.game(e.request.pathValue("code"));
  $app.runInTransaction(app => {
    game = app.findRecordById("games", game.id);
    if (game.getStringSlice("players").length >= 500 && !g.member(game, e.auth)) throw new BadRequestError("This party is full.");
    game.set("players+", e.auth.id); app.save(game);
  });
  return e.json(200, g.state(game));
}, $apis.requireAuth("users"), $apis.bodyLimit(4096));
routerAdd("GET", "/api/hottest/games/{code}", (e) => {
  const g = require(`${__hooks}/lib/game.js`); const game = g.game(e.request.pathValue("code"));
  if (!g.member(game, e.auth)) throw new ForbiddenError("Join this game first.");
  return e.json(200, g.state(game));
}, $apis.requireAuth("users"));
routerAdd("PATCH", "/api/hottest/games/{code}", (e) => {
  const g = require(`${__hooks}/lib/game.js`); let game = g.game(e.request.pathValue("code")); g.owner(game, e.auth);
  const body = g.body(e);
  $app.runInTransaction(app => {
    game = app.findRecordById("games", game.id);
    if (body.delay !== undefined) {
      if (!Number.isInteger(body.delay) || body.delay < 0 || body.delay > 120) throw new BadRequestError("Delay must be 0–120 seconds.");
      game.set("delay", body.delay);
    }
    if (body.remove) {
      if (body.remove === e.auth.id) throw new BadRequestError("The host cannot be removed.");
      game.set("players-", String(body.remove));
      for (const vote of app.findRecordsByFilter("votes", "game = {:g} && user = {:u}", "", 1, 0, { g: game.id, u: body.remove })) app.delete(vote);
    }
    app.save(game);
  });
  return e.json(200, g.state(game));
}, $apis.requireAuth("users"), $apis.bodyLimit(4096));
routerAdd("POST", "/api/hottest/games/{code}/player", (e) => {
  const g = require(`${__hooks}/lib/game.js`); let game = g.game(e.request.pathValue("code")); g.owner(game, e.auth);
  const name = g.name(g.body(e).name);
  $app.runInTransaction(app => {
    game = app.findRecordById("games", game.id);
    if (game.getStringSlice("players").length >= 500) throw new BadRequestError("Party is full.");
    const user = new Record(app.findCollectionByNameOrId("users")); user.set("name", name); user.set("guest", true); user.setRandomPassword(); app.save(user);
    game.set("players+", user.id); app.save(game);
  });
  return e.json(200, g.state(game));
}, $apis.requireAuth("users"), $apis.bodyLimit(4096));
routerAdd("PUT", "/api/hottest/games/{code}/votes/{user}", (e) => {
  const g = require(`${__hooks}/lib/game.js`); const game = g.game(e.request.pathValue("code")); const user = e.request.pathValue("user");
  if (!g.member(game, e.auth) || !game.getStringSlice("players").includes(user) || (user !== e.auth.id && game.getString("owner") !== e.auth.id)) throw new ForbiddenError("You cannot edit these votes.");
  const ids = g.body(e).songs;
  if (!Array.isArray(ids) || ids.length > 10 || new Set(ids).size !== ids.length) throw new BadRequestError("Choose up to ten different songs.");
  const event = $app.findRecordById("events", game.getString("event"));
  for (const id of ids) { const song = $app.findRecordById("songs", String(id)); if (song.getInt("year") !== event.getInt("year")) throw new BadRequestError("Song is from a different year."); }
  $app.runInTransaction(app => {
    let vote; try { vote = app.findFirstRecordByFilter("votes", "game = {:g} && user = {:u}", { g: game.id, u: user }); }
    catch (_) { vote = new Record(app.findCollectionByNameOrId("votes")); vote.load({ game: game.id, user }); }
    vote.set("songs", ids); app.save(vote);
  });
  return e.json(200, { success: true });
}, $apis.requireAuth("users"), $apis.bodyLimit(4096));
routerAdd("POST", "/api/hottest/games/{code}/leave", (e) => {
  const g = require(`${__hooks}/lib/game.js`); const game = g.game(e.request.pathValue("code"));
  if (!g.member(game, e.auth)) throw new ForbiddenError();
  if (game.getString("owner") === e.auth.id) throw new BadRequestError("Host must close the game instead.");
  $app.runInTransaction(app => {
    const fresh = app.findRecordById("games", game.id); fresh.set("players-", e.auth.id); app.save(fresh);
    for (const v of app.findRecordsByFilter("votes", "game = {:g} && user = {:u}", "", 1, 0, { g: game.id, u: e.auth.id })) app.delete(v);
  }); return e.json(200, { success: true });
}, $apis.requireAuth("users"));
routerAdd("DELETE", "/api/hottest/games/{code}", (e) => {
  const g = require(`${__hooks}/lib/game.js`); const game = g.game(e.request.pathValue("code")); g.owner(game, e.auth);
  $app.runInTransaction(app => {
    for (const v of app.findAllRecords("votes", $dbx.hashExp({ game: game.id }))) app.delete(v);
    for (const p of app.findAllRecords("pairings", $dbx.hashExp({ game: game.id }))) app.delete(p);
    app.delete(game);
  }); return e.json(200, { success: true });
}, $apis.requireAuth("users"));
routerAdd("POST", "/api/hottest/feedback", (e) => {
  const g = require(`${__hooks}/lib/game.js`); g.active(); const b = g.body(e);
  if (!["problem", "suggestion"].includes(b.category) || typeof b.message !== "string" || b.message.trim().length < 3 || b.message.length > 2000) throw new BadRequestError("Enter a message of 3–2000 characters.");
  const r = new Record($app.findCollectionByNameOrId("feedback"));
  r.load({ user: e.auth.id, category: b.category, message: b.message.trim(), version: String(b.version || "").slice(0, 80), submitted_at: new Date().toISOString() }); $app.save(r);
  return e.json(200, { success: true });
}, $apis.requireAuth("users"), $apis.bodyLimit(8192));

// Display pairing works in either order; public game codes never grant host rights.
routerAdd("POST", "/api/hottest/pair", (e) => {
  const p = new Record($app.findCollectionByNameOrId("pairings"));
  const secret = $security.randomString(48);
  p.load({ code: $security.randomStringWithAlphabet(6, "23456789ABCDEFGHJKLMNPQRSTUVWXYZ"), secret,
    expires_at: new Date(Date.now() + 10 * 60000).toISOString() }); $app.save(p);
  return e.json(200, { code: p.getString("code"), secret, expires_at: p.getString("expires_at") });
}, $apis.bodyLimit(4096));
routerAdd("POST", "/api/hottest/pair/status", (e) => {
  const b = e.requestInfo().body; const p = $app.findFirstRecordByFilter("pairings", "code = {:c} && secret = {:s} && expires_at > {:now}",
    { c: String(b.code), s: String(b.secret), now: new Date().toISOString().replace("T", " ") });
  if (!p.getString("game")) return e.json(200, { waiting: true });
  const game = $app.findRecordById("games", p.getString("game"));
  const result = { code: game.getString("game_code"), key: game.getString("display_key") };
  $app.delete(p); return e.json(200, result);
}, $apis.bodyLimit(4096));
routerAdd("POST", "/api/hottest/games/{code}/pair", (e) => {
  const g = require(`${__hooks}/lib/game.js`); const game = g.game(e.request.pathValue("code"));
  if (!g.member(game, e.auth)) throw new ForbiddenError("Join this game before connecting a TV.");
  const p = $app.findFirstRecordByFilter("pairings", "code = {:c} && expires_at > {:now} && game = ''",
    { c: String(g.body(e).code).trim().toUpperCase(), now: new Date().toISOString().replace("T", " ") });
  p.set("game", game.id); $app.save(p); return e.json(200, { success: true });
}, $apis.requireAuth("users"), $apis.bodyLimit(4096));
routerAdd("POST", "/api/hottest/display/{code}", (e) => {
  const g = require(`${__hooks}/lib/game.js`); const game = g.game(e.request.pathValue("code"));
  if (!g.body(e).key || g.body(e).key !== game.getString("display_key")) throw new ForbiddenError("Pair this screen first.");
  return e.json(200, g.state(game));
}, $apis.bodyLimit(4096));
routerAdd("POST", "/api/hottest/transfer", (e) => {
  const g = require(`${__hooks}/lib/game.js`);
  if (e.auth.getBool("guest")) throw new ForbiddenError("Sign in first.");
  const token = String(g.body(e).guest_token || "");
  if (!token) throw new BadRequestError("Guest recovery proof is missing.");
  const hash = $security.sha256(token);
  $app.runInTransaction(app => {
    const receipts = app.findRecordsByFilter("guest_transfers", "proof_hash = {:hash}", "", 1, 0, { hash });
    if (receipts.length) {
      if (receipts[0].getString("user") !== e.auth.id) throw new ForbiddenError("This guest was already moved to another account.");
      return; // Retrying after a lost successful response is safe.
    }
    let old;
    try { old = app.findAuthRecordByToken(token, "auth"); } catch (_) { throw new BadRequestError("Guest recovery has expired. Your local vote drafts are still on this device."); }
    if (!old.getBool("guest") || old.id === e.auth.id) throw new BadRequestError("Invalid guest account.");
    for (const game of app.findAllRecords("games", $dbx.exp("players LIKE {:u}", { u: '%"' + old.id + '"%' }))) {
      game.set("players-", old.id); game.set("players+", e.auth.id); app.save(game);
      let previous; try { previous = app.findFirstRecordByFilter("votes", "game = {:g} && user = {:u}", { g: game.id, u: old.id }); } catch (_) {}
      let target; try { target = app.findFirstRecordByFilter("votes", "game = {:g} && user = {:u}", { g: game.id, u: e.auth.id }); } catch (_) {}
      if (previous && !target) { previous.set("user", e.auth.id); app.save(previous); }
      else if (previous) app.delete(previous); // Existing signed-in votes win; communicated in sign-in UI.
    }
    const receipt = new Record(app.findCollectionByNameOrId("guest_transfers"));
    receipt.load({ proof_hash: hash, user: e.auth.id }); app.save(receipt);
    app.delete(old);
  }); return e.json(200, { success: true });
}, $apis.requireAuth("users"), $apis.bodyLimit(8192));
cronAdd("cleanup_pairings", "*/10 * * * *", () => {
  for (const p of $app.findRecordsByFilter("pairings", "expires_at < {:now}", "", 500, 0, { now: new Date().toISOString().replace("T", " ") })) $app.delete(p);
});
