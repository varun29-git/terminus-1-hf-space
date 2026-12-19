/**
 * Generates a self-hosted Google Apps Script (`Code.gs`) Web App bridge that runs under the user's
 * own Google account with zero Google Cloud Console setup, zero CASA OAuth verification, and zero expiry.
 */
export function generatePersonalGoogleBridgeScript(secret: string): string {
  const safeSecret = JSON.stringify(secret);
  return `// Compact Personal Google Bridge (Zero Cloud Console, Zero Expiry)
// Deploy at script.new -> Deploy -> New deployment -> Web app:
//   Execute as: Me | Who has access: Anyone
var BRIDGE_SECRET = ${safeSecret};

function jsonOut(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function doGet() {
  return jsonOut({ ok: true, service: "compact-google-bridge" });
}

function doPost(e) {
  try {
    var raw = e && e.postData && e.postData.contents ? e.postData.contents : "{}";
    var req = JSON.parse(raw);
    if (!req || req.secret !== BRIDGE_SECRET) {
      return jsonOut({ ok: false, error: "Invalid bridge secret" });
    }
    var svc = String(req.service || "");
    var act = String(req.action || "");
    var args = req.args || {};

    if (svc === "ping") {
      var email = "";
      try { email = Session.getActiveUser().getEmail() || Session.getEffectiveUser().getEmail() || ""; } catch (err) {}
      return jsonOut({ ok: true, email: email || "Google Personal Bridge" });
    }

    if (svc === "calendar") return handleCalendar(act, args);
    if (svc === "gmail") return handleGmail(act, args);
    if (svc === "drive") return handleDrive(act, args);
    if (svc === "contacts") return handleContacts(args);

    return jsonOut({ ok: false, error: "Unsupported bridge service: " + svc });
  } catch (err) {
    return jsonOut({ ok: false, error: String(err) });
  }
}

function handleCalendar(act, args) {
  var cal = CalendarApp.getDefaultCalendar();
  if (act === "list" || act === "free_slots") {
    var start = args.timeMin ? new Date(args.timeMin) : new Date();
    var end = args.timeMax ? new Date(args.timeMax) : new Date(start.getTime() + 7 * 86400000);
    var q = args.filterText ? String(args.filterText).toLowerCase() : "";
    var events = cal.getEvents(start, end)
      .filter(function (ev) {
        if (!q) return true;
        return (ev.getTitle() + " " + ev.getLocation()).toLowerCase().indexOf(q) >= 0;
      })
      .slice(0, 15)
      .map(function (ev) {
        return {
          id: ev.getId(),
          summary: ev.getTitle() || "(Untitled)",
          location: ev.getLocation() || "",
          start: { dateTime: ev.getStartTime().toISOString() },
          end: { dateTime: ev.getEndTime().toISOString() }
        };
      });
    return jsonOut({ ok: true, items: events });
  }
  if (act === "create") {
    var ev = cal.createEvent(
      args.title || "New Event",
      new Date(args.startIso),
      new Date(args.endIso),
      { location: args.location || "", description: args.description || "" }
    );
    return jsonOut({ ok: true, id: ev.getId(), summary: ev.getTitle() });
  }
  if (act === "update") {
    var target = cal.getEventById(args.eventId);
    if (!target) return jsonOut({ ok: false, error: "Event not found: " + args.eventId });
    if (args.title) target.setTitle(args.title);
    if (args.location) target.setLocation(args.location);
    if (args.startIso && args.endIso) target.setTime(new Date(args.startIso), new Date(args.endIso));
    return jsonOut({ ok: true, id: target.getId(), summary: target.getTitle() });
  }
  if (act === "delete") {
    var toDel = cal.getEventById(args.eventId);
    if (!toDel) return jsonOut({ ok: false, error: "Event not found: " + args.eventId });
    toDel.deleteEvent();
    return jsonOut({ ok: true, eventId: args.eventId });
  }
  return jsonOut({ ok: false, error: "Unsupported calendar action: " + act });
}

function handleGmail(act, args) {
  if (act === "search") {
    var threads = GmailApp.search(String(args.query || "in:inbox"), 0, 5);
    var msgs = threads.map(function (th) {
      var m = th.getMessages()[0];
      return {
        id: m.getId(),
        from: m.getFrom(),
        subject: m.getSubject() || "(No Subject)",
        date: m.getDate().toISOString(),
        snippet: (m.getPlainBody() || "").slice(0, 140)
      };
    });
    return jsonOut({ ok: true, messages: msgs });
  }
  if (act === "read") {
    var m = GmailApp.getMessageById(String(args.messageId || ""));
    if (!m) return jsonOut({ ok: false, error: "Message not found" });
    return jsonOut({
      ok: true,
      id: m.getId(),
      from: m.getFrom(),
      to: m.getTo(),
      subject: m.getSubject() || "(No Subject)",
      date: m.getDate().toISOString(),
      body: m.getPlainBody() || ""
    });
  }
  if (act === "draft") {
    var d = GmailApp.createDraft(String(args.to || ""), String(args.subject || "Follow-up"), String(args.body || ""));
    return jsonOut({ ok: true, draftId: d.getId() });
  }
  return jsonOut({ ok: false, error: "Unsupported gmail action: " + act });
}

function handleDrive(act, args) {
  if (act === "search") {
    var q = String(args.query || "").replace(/'/g, "\\\\'");
    var iter = q ? DriveApp.searchFiles("trashed = false and title contains '" + q + "'") : DriveApp.getFiles();
    var files = [];
    while (iter.hasNext() && files.length < 10) {
      var f = iter.next();
      files.push({ id: f.getId(), name: f.getName(), mimeType: f.getMimeType(), modifiedTime: f.getLastUpdated().toISOString() });
    }
    return jsonOut({ ok: true, files: files });
  }
  if (act === "read") {
    var f = DriveApp.getFileById(String(args.fileId || ""));
    var mime = f.getMimeType();
    var text = "";
    var ext = "txt";
    if (mime === MimeType.GOOGLE_DOCS) {
      ext = "md";
      text = DocumentApp.openById(f.getId()).getBody().getText();
    } else if (mime === MimeType.GOOGLE_SHEETS) {
      ext = "csv";
      var rows = SpreadsheetApp.openById(f.getId()).getSheets()[0].getDataRange().getValues();
      text = rows.map(function (r) { return r.join(","); }).join("\\n");
    } else {
      text = f.getBlob().getDataAsString();
    }
    return jsonOut({ ok: true, name: f.getName(), ext: ext, content: text });
  }
  return jsonOut({ ok: false, error: "Unsupported drive action: " + act });
}

function handleContacts(args) {
  var q = String(args.query || "").toLowerCase();
  var seen = {};
  var contacts = [];
  var threads = GmailApp.search(q, 0, 10);
  threads.forEach(function (th) {
    th.getMessages().forEach(function (m) {
      var from = m.getFrom();
      if (from && !seen[from] && contacts.length < 8) {
        seen[from] = true;
        contacts.push({ name: from, email: (from.match(/<([^>]+)>/) || [null, from])[1] });
      }
    });
  });
  return jsonOut({ ok: true, contacts: contacts });
}
`;
}
