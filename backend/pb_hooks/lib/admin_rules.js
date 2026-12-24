function conflict(message) {
  throw new ApiError(409, message);
}

function song(record) {
  return {
    id: record.id, year: record.getInt("year"), source_key: record.getString("source_key"),
    name: record.getString("name"), artist: record.getString("artist"),
    aliases: record.get("aliases") || [], game_rule: record.getString("game_rule"),
  };
}

function suggestion(record) {
  return { id: record.id, song: record.getString("song"), rule: record.getString("rule"), status: record.getString("status") };
}

function authorize(app, auth) {
  if (!auth || auth.collection().name !== "users") throw new ForbiddenError("Rule editor access is required.");
  const user = app.findRecordById("users", auth.id);
  if (user.getBool("guest") || !user.getBool("rule_admin")) throw new ForbiddenError("Rule editor access is required.");
}

function update(app, id, body) {
  const allowed = ["event", "year", "rule", "expected_rule", "clear", "mode", "suggestion"];
  if (Object.keys(body).some(key => !allowed.includes(key)) || !/^[a-zA-Z0-9_]{1,100}$/.test(id)) {
    throw new BadRequestError("Only a single song rule can be changed.");
  }
  const event = app.findFirstRecordByFilter("events", "active = true");
  if (body.event !== event.id || body.year !== event.getInt("year")) conflict("The active event changed. Reload the catalogue.");
  const record = app.findRecordById("songs", id);
  if (record.getInt("year") !== body.year) throw new BadRequestError("Choose a song from the active event.");
  const mode = body.mode === undefined ? "edit" : body.mode;
  if (!["edit", "copy", "accept", "undo"].includes(mode) ||
      typeof body.rule !== "string" || typeof body.expected_rule !== "string" ||
      [...body.rule].length > 2000 || [...body.expected_rule].length > 2000 ||
      (body.clear !== undefined && typeof body.clear !== "boolean")) {
    throw new BadRequestError("Enter a rule of up to 2,000 characters.");
  }
  if (record.getString("game_rule") !== body.expected_rule) conflict("The saved rule changed. Reload it before trying again.");
  const rule = mode === "edit" ? body.rule.trim().replace(/(^|[^.])\.$/, "$1").trimEnd() : body.rule;
  if (!rule.trim() && body.clear !== true) throw new BadRequestError("Use Clear rule to remove a rule.");
  if (body.clear && rule.trim()) throw new BadRequestError("A cleared rule must be empty.");

  let submitted;
  if (mode === "accept" || body.suggestion !== undefined) {
    if (!["accept", "undo"].includes(mode) || typeof body.suggestion !== "string") {
      throw new BadRequestError("Choose a valid suggestion.");
    }
    submitted = app.findRecordById("rule_suggestions", body.suggestion);
    if (submitted.getString("event") !== event.id || submitted.getString("song") !== id) {
      throw new BadRequestError("This suggestion belongs to a different song or event.");
    }
    const accepting = mode === "accept";
    if (submitted.getString("status") !== (accepting ? "pending" : "accepted")) conflict("This suggestion has changed. Reload the catalogue.");
    if (submitted.getString("rule") !== (accepting ? rule : body.expected_rule)) conflict("The rule does not match this suggestion.");
    submitted.set("status", accepting ? "accepted" : "pending");
    app.save(submitted);
  }
  record.set("game_rule", rule);
  app.save(record);
  return { song: song(record), suggestion: submitted ? suggestion(submitted) : null };
}

module.exports = { authorize, song, suggestion, update };
