routerAdd("GET", "/api/hottest/rule-suggestions", e => {
  const event = require(`${__hooks}/lib/game.js`).event();
  return e.json(200, require(`${__hooks}/lib/suggestions.js`).state(event));
});
routerAdd("POST", "/api/hottest/rule-suggestions", e => {
  // Public submissions are moderated; never change a live song rule here.
  let accepted = false;
  $app.runInTransaction(app => {
    const event = app.findFirstRecordByFilter("events", "active = true");
    if (!require(`${__hooks}/lib/suggestions.js`).state(event).open) throw new ForbiddenError("Rule suggestions have closed for this countdown.");
    const body = e.requestInfo().body || {};
    if (typeof body.rule !== "string" || !body.rule.trim() || body.rule.trim().length > 500) throw new BadRequestError("Enter a rule of 1-500 characters.");
    if (typeof body.song !== "string" || !/^[a-zA-Z0-9_]{1,100}$/.test(body.song)) throw new BadRequestError("Choose a song from the official list.");
    const songs = app.findRecordsByFilter("songs", "id = {:id} && year = {:year}", "", 1, 0, { id: body.song, year: event.getInt("year") });
    if (!songs.length) throw new BadRequestError("Choose a song from this year's official list.");
    const rule = body.rule.trim();
    const existing = app.findRecordsByFilter("rule_suggestions", "event = {:event} && song = {:song} && rule = {:rule}", "", 1, 0, { event: event.id, song: body.song, rule });
    if (!existing.length) {
      const suggestion = new Record(app.findCollectionByNameOrId("rule_suggestions"));
      suggestion.load({ event: event.id, song: body.song, rule, status: "pending", submitted_at: new Date().toISOString() });
      app.save(suggestion);
    }
    accepted = true;
  });
  return e.json(200, { accepted });
}, $apis.bodyLimit(4096));
