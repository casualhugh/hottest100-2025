module.exports = {
  poll() {
    if ($os.getenv("HOTTEST_LOCAL") === "1") return { skipped: "local rehearsal" };
    const g = require(`${__hooks}/lib/game.js`); const event = g.event(); const now = Date.now();
    if (!event.getBool("enabled") || !event.getBool("feed_enabled") || event.getString("phase") === "finished" ||
        (event.getString("phase") !== "live" && (now < Date.parse(event.getString("starts_at")) || now >= Date.parse(event.getString("ends_at"))))) return { skipped: "outside active countdown" };
    // Worker and fallback cron may overlap: a transaction below deduplicates by ABC play ID.
    const response = $http.send({ url: "https://music.abcradio.net.au/api/v1/plays/triplej/now.json", method: "GET", timeout: 8 });
    if (response.statusCode !== 200 || !response.json) throw new Error("ABC metadata request failed.");
    const plays = [response.json.prev, response.json.now].filter(p => p?.recording?.title && p.played_time && Date.parse(p.played_time) <= now)
      .sort((a, b) => Date.parse(a.played_time) - Date.parse(b.played_time));
    let inserted = 0;
    for (const p of plays) {
      if (Date.parse(p.played_time) < Date.parse(event.getString("starts_at")) || Date.parse(p.played_time) >= Date.parse(event.getString("ends_at"))) continue;
      const recording = p.recording; const rank = recording.countdown;
      // Never decrement a previous rank blindly, or reuse an unrelated countdown (e.g. Like A Version).
      const position = /hottest\s*100/i.test(rank?.title || "") && Number.isInteger(rank.count) && rank.count >= 1 && rank.count <= 100 ? rank.count : 0;
      $app.runInTransaction(app => {
        g.ingest(event, { title: recording.title, artist: recording.artists?.map(a => a.name).join(" & ") || p.summary?.artist || "Unknown artist",
          event_key: p.arid || `${p.played_time}|${recording.arid || recording.title}`, played_at: p.played_time, position }, app);
      }); inserted++;
    }
    event.set("feed_checked_at", new Date().toISOString()); event.set("feed_error", ""); $app.save(event);
    return { processed: inserted };
  }
};
