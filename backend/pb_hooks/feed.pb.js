cronAdd("abc_feed_fallback", "* * * * *", () => {
  try { require(`${__hooks}/lib/feed.js`).poll(); }
  catch (err) {
    console.error("ABC feed poll failed", String(err));
    try { const e = require(`${__hooks}/lib/game.js`).event(); e.set("feed_error", "Metadata feed unavailable; retrying."); $app.save(e); } catch (_) {}
  }
});
routerAdd("POST", "/api/hottest/feed/poll", (e) => {
  const key = $os.getenv("HOTTEST_FEED_KEY");
  if (key.length < 32 || e.request.header.get("X-Feed-Key") !== key) throw new ForbiddenError();
  return e.json(200, require(`${__hooks}/lib/feed.js`).poll());
}, $apis.bodyLimit(4096));
