// Operators grant access on an existing record. Every signup starts without it.
onRecordCreate(e => {
  e.record.set("rule_admin", false);
  return e.next();
}, "users");

routerAdd("GET", "/api/hottest/admin/rules", e => {
  const rules = require(`${__hooks}/lib/admin_rules.js`);
  rules.authorize($app, e.auth);
  const event = $app.findFirstRecordByFilter("events", "active = true");
  const year = event.getInt("year");
  const rows = $app.findRecordsByFilter("songs", "year = {:year}", "id", 0, 0, { year });
  const pending = $app.findRecordsByFilter("rule_suggestions", "event = {:event} && status = 'pending'", "submitted_at,id", 0, 0, { event: event.id });
  return e.json(200, { event: event.id, year, songs: rows.map(rules.song), suggestions: pending.map(rules.suggestion) });
}, $apis.requireAuth("users"));

routerAdd("PATCH", "/api/hottest/admin/rules/{id}", e => {
  const rules = require(`${__hooks}/lib/admin_rules.js`);
  let result;
  $app.runInTransaction(app => {
    rules.authorize(app, e.auth);
    result = rules.update(app, e.request.pathValue("id"), e.requestInfo().body || {});
  });
  return e.json(200, result);
}, $apis.requireAuth("users"), $apis.bodyLimit(32768));
