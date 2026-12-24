module.exports = {
  poll() {
    if ($os.getenv("HOTTEST_LOCAL") === "1") return { skipped: "local rehearsal" };
    const g = require(`${__hooks}/lib/game.js`); const event = g.event(); const now = Date.now();
    const enabled = e => e.getBool("enabled") && e.getBool("feed_enabled") && e.getString("phase") !== "finished";
    if (!enabled(event)) return { skipped: "feed disabled" };
    // Worker and fallback cron may overlap: a transaction below deduplicates by ABC play ID.
    const response = $http.send({ url: "https://music.abcradio.net.au/api/v1/plays/triplej/now.json", method: "GET", timeout: 8 });
    if (response.statusCode !== 200 || !response.json) throw new Error("ABC metadata request failed.");
    const plays = [response.json.prev, response.json.now].filter(p => p?.recording?.title && p.played_time && Date.parse(p.played_time) <= now)
      .sort((a, b) => Date.parse(a.played_time) - Date.parse(b.played_time));
    let processed = 0;
    $app.runInTransaction(app => {
      const current = app.findRecordById("events", event.id);
      if (!current.getBool("active") || !enabled(current)) return;
      const start = Date.parse(current.getString("starts_at"));
      const end = Date.parse(current.getString("ends_at"));
      for (const p of plays) {
        const recording = p.recording;
        const key = p.arid || `${p.played_time}|${recording.arid || recording.title}`;
        const time = Date.parse(p.played_time);
        const rank = recording.countdown;
        const hottest = /hottest\s*100/i.test(rank?.title || "");
        const countdown = time >= start && time < end && (!rank?.title || hottest);
        const position = countdown && hottest && Number.isInteger(rank.count) && rank.count >= 1 && rank.count <= 100 ? rank.count : 0;
        g.ingest(current, { title: recording.title, artist: recording.artists?.map(a => a.name).join(" & ") || p.summary?.artist || "Unknown artist",
          event_key: key, played_at: p.played_time, countdown, position }, app);
        processed++;
      }
      current.set("feed_checked_at", new Date().toISOString());
      current.set("feed_error", "");
      app.save(current);
    });
    return { processed };
  }
};
