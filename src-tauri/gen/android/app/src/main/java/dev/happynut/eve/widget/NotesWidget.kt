package dev.happynut.eve.widget

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.os.Handler
import android.os.Looper
import android.text.format.DateUtils
import android.view.View
import android.widget.RemoteViews
import android.widget.Toast
import androidx.core.widget.RemoteViewsCompat
import dev.happynut.eve.MainActivity
import dev.happynut.eve.R
import dev.happynut.eve.sync.PullJob
import java.io.File

/**
 * Home-screen widget, in one of two modes picked when it is added (and again from a long-press):
 * the newest notes, or one note pinned and shown whole. A tap opens the note in Eve ready to write,
 * + starts a new one, ↻ pulls from GitHub. The widget only reads the note files; every edit goes
 * through the app, which is what pushes it.
 */
class NotesWidget : AppWidgetProvider() {
  companion object {
    const val EXTRA_OPEN = "dev.happynut.eve.OPEN"
    private const val ACTION_PULL = "dev.happynut.eve.PULL"

    /**
     * The note's pin button: the note goes to the top of the widget's list (pressed again, back into
     * date order). Pins belong to the phone, not to one widget. With no Eve widget on the home screen
     * yet, the launcher is asked to add one. False = none there and the launcher cannot add one.
     */
    fun requestPin(context: Context, noteId: String): Boolean {
      val mgr = AppWidgetManager.getInstance(context)
      val now = top(context).toMutableList()
      val on = noteId !in now
      if (on) now.add(0, noteId) else now.remove(noteId)
      context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString("top", now.joinToString(",")).apply()
      if (mgr.getAppWidgetIds(ComponentName(context, NotesWidget::class.java)).isEmpty()) {
        if (!on) return true
        if (!mgr.isRequestPinAppWidgetSupported) return false
        return mgr.requestPinAppWidget(ComponentName(context, NotesWidget::class.java), null, null)
      }
      refresh(context)
      val said = if (on) "Pinned to the top of the widget" else "Unpinned from the widget"
      // called from the page's bridge thread, which has no looper for a toast
      Handler(Looper.getMainLooper()).post { Toast.makeText(context, said, Toast.LENGTH_SHORT).show() }
      return true
    }

    /** The notes pinned to the top of the list, most recently pinned first. */
    fun top(context: Context): List<String> =
      context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString("top", "").orEmpty().split(',').filter { it.isNotEmpty() }

    /** the list widget shows this many of the newest notes */
    private const val MAX = 40
    private const val MAX_LINES = 150
    private const val PREFS = "widgets"

    /** The note a widget is pinned to; null = the newest notes. */
    fun pinned(context: Context, widgetId: Int): String? =
      context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString("note_$widgetId", null)

    fun pin(context: Context, widgetId: Int, noteId: String?) =
      context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().apply {
        if (noteId == null) remove("note_$widgetId") else putString("note_$widgetId", noteId)
      }.apply()

    fun notesDir(context: Context) = File(context.applicationInfo.dataDir, "notes")

    /** Settings → Daily notes → Show in widget (off by default): the page sets it, the widget follows. */
    fun showDaily(context: Context) = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getBoolean("daily", false)
    fun setShowDaily(context: Context, on: Boolean) {
      context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putBoolean("daily", on).apply()
      refreshSoon(context)
    }

    /** Redraw every Eve widget from the note files. The system keeps what it is handed and shows it
     *  when the home screen comes back, so a change made while Eve is in front is not lost. */
    private val worker = java.util.concurrent.Executors.newSingleThreadExecutor()
    private val queued = java.util.concurrent.atomic.AtomicBoolean(false)

    /**
     * refresh, on a thread of its own: it reads every note and lays out their markdown, which on the main thread
     * (leaving the app, the page's bridge, OK in the picker) made the phone stutter, an ANR with a big folder.
     * Several asked for while one waits are that one.
     */
    fun refreshSoon(context: Context) {
      val app = context.applicationContext
      if (!queued.compareAndSet(false, true)) return
      worker.execute {
        queued.set(false)
        try { refresh(app) } catch (e: Exception) { android.util.Log.w("eve", "widget refresh failed", e) }
      }
    }

    fun refresh(context: Context) {
      val mgr = AppWidgetManager.getInstance(context)
      val ids = mgr.getAppWidgetIds(ComponentName(context, NotesWidget::class.java))
      if (ids.isEmpty()) return
      val notes = readNotes(notesDir(context), showDaily(context))
      val full = markdown(context, sized = true)
      val compact = markdown(context, sized = false)
      for (id in ids) mgr.updateAppWidget(id, views(context, id, notes, if (pinned(context, id) == null) compact else full))
    }

    private fun markdown(context: Context, sized: Boolean) =
      Markdown(context.getColor(R.color.widget_accent), context.getColor(R.color.widget_dim), context.getColor(R.color.widget_code), sized)

    private fun views(context: Context, widgetId: Int, notes: List<Note>, md: Markdown): RemoteViews {
      val views = RemoteViews(context.packageName, R.layout.widget_notes)
      val items = RemoteViewsCompat.RemoteCollectionItems.Builder().setHasStableIds(true).setViewTypeCount(2)
      val pinnedId = pinned(context, widgetId)
      if (pinnedId == null) {
        views.setTextViewText(R.id.widget_empty, context.getString(R.string.widget_empty))
        views.setOnClickPendingIntent(R.id.widget_empty, open(context, "new", 3))
        val top = top(context)
        val pinnedFirst = top.mapNotNull { id -> notes.find { it.id == id } } + notes.filter { it.id !in top }
        for (n in pinnedFirst.filter { it.body.isNotBlank() }.take(MAX))
          items.addItem(n.id.hashCode().toLong(), card(context, n, md, n.id in top))
      } else {
        val note = notes.find { it.id == pinnedId }
        views.setTextViewText(R.id.widget_empty, context.getString(if (note == null) R.string.widget_gone else R.string.widget_blank))
        views.setOnClickPendingIntent(R.id.widget_empty, open(context, "note:$pinnedId", 100 + widgetId))
        // no header: the note's icon and title are its first line, the body right under it
        // as much as a widget can show: a very long note sent in whole could pass the size Android lets a
        // widget's update carry (the update then failed with an exception, on leaving the app)
        note?.let { md.blocks(it.body).take(MAX_LINES) }?.forEachIndexed { i, block ->
          val text = if (i == 0) android.text.SpannableStringBuilder("${note.icon.ifEmpty { "📝" }}  ").append(block) else block
          items.addItem(i.toLong(), line(context, text, pinnedId))
        }
      }
      RemoteViewsCompat.setRemoteAdapter(context, views, widgetId, R.id.widget_list, items.build())
      views.setEmptyView(R.id.widget_list, R.id.widget_empty)
      views.setOnClickPendingIntent(R.id.widget_new, open(context, "new", 1))
      // rows fill in "note:<id>" on this template
      views.setPendingIntentTemplate(R.id.widget_list, open(context, "", 4, mutable = true))
      return views
    }

    private fun card(context: Context, n: Note, md: Markdown, pinnedTop: Boolean): RemoteViews {
      val views = RemoteViews(context.packageName, R.layout.widget_note_row)
      val blocks = md.blocks(n.body)
      views.setTextViewText(R.id.row_icon, n.icon.ifEmpty { "📝" })
      views.setTextViewText(R.id.row_title, blocks.firstOrNull()?.toString()?.trim().orEmpty().ifEmpty { "Untitled" })
      val preview = android.text.SpannableStringBuilder()
      // up to five lines under the title (a short note takes only what it has)
      blocks.drop(1).take(5).forEachIndexed { i, b -> if (i > 0) preview.append('\n'); preview.append(b) }
      views.setTextViewText(R.id.row_preview, preview)
      views.setViewVisibility(R.id.row_preview, if (preview.isEmpty()) View.GONE else View.VISIBLE)
      val now = System.currentTimeMillis()
      // 0 is "not written yet", not a time
      val time = if (n.updated <= 0) "" else if (now - n.updated < DateUtils.MINUTE_IN_MILLIS) context.getString(R.string.widget_now)
        else DateUtils.getRelativeTimeSpanString(n.updated, now, DateUtils.MINUTE_IN_MILLIS, DateUtils.FORMAT_ABBREV_RELATIVE)
      views.setTextViewText(R.id.row_time, if (pinnedTop) "📌 $time" else time)
      views.setOnClickFillInIntent(R.id.row, Intent().putExtra(EXTRA_OPEN, "note:${n.id}"))
      return views
    }

    private fun line(context: Context, block: CharSequence, noteId: String): RemoteViews {
      val views = RemoteViews(context.packageName, R.layout.widget_line)
      views.setTextViewText(R.id.line, block)
      views.setOnClickFillInIntent(R.id.line, Intent().putExtra(EXTRA_OPEN, "note:$noteId"))
      return views
    }

    private fun open(context: Context, what: String, code: Int, mutable: Boolean = false): PendingIntent {
      val intent = Intent(context, MainActivity::class.java).apply {
        flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP
        if (what.isNotEmpty()) putExtra(EXTRA_OPEN, what)
      }
      val flag = if (mutable) PendingIntent.FLAG_MUTABLE else PendingIntent.FLAG_IMMUTABLE
      return PendingIntent.getActivity(context, code, intent, flag or PendingIntent.FLAG_UPDATE_CURRENT)
    }
  }

  // the system's own update arrives on the main thread too: the reading is done on the worker, the broadcast
  // kept alive (goAsync) until it is
  override fun onUpdate(context: Context, mgr: AppWidgetManager, ids: IntArray) {
    val pending = goAsync()
    val app = context.applicationContext
    Thread {
      try { refresh(app) } catch (e: Exception) { android.util.Log.w("eve", "widget update failed", e) } finally { pending.finish() }
    }.start()
  }

  override fun onReceive(context: Context, intent: Intent) {
    super.onReceive(context, intent)
    if (intent.action == ACTION_PULL) PullJob.now(context)
  }

  override fun onDeleted(context: Context, ids: IntArray) { for (id in ids) pin(context, id, null) }
}

data class Note(val id: String, val icon: String, val body: String, val updated: Long, val parent: String = "")

/**
 * The notes folder, newest first. Same files the app writes: `---` frontmatter, then markdown.
 * Daily notes (daily-2026-09-28) are left out unless the settings put them in the widget; the calendar's Schedule
 * (a note under daily-calendar) and its events are the calendar's, never cards of their own.
 */
fun readNotes(dir: File, daily: Boolean = false): List<Note> {
  val all = (dir.listFiles { f -> f.extension == "md" } ?: emptyArray())
    .mapNotNull { runCatching { parseNote(it.readText()) }.getOrNull() }
    .filter { !it.second }
    .map { it.first }
  val calendars = all.filter { it.parent == "daily-calendar" }.map { it.id }.toSet()
  return all
    .filter { it.id != "daily-template" && it.id != "daily-calendar" } // the calendar's own notes (lib/daily.ts)
    .filter { it.parent != "daily-calendar" && it.parent !in calendars }
    // a day opened but not written in yet holds only the template and is dated 0 (notes.svelte.ts UNWRITTEN):
    // listed, it sank to the bottom as "Jan 1, 1970"
    .filter { !Regex("^daily-\\d{4}-\\d{2}-\\d{2}$").matches(it.id) || (daily && it.updated > 0) }
    .sortedByDescending { it.updated }
}

/** The note and whether it is a tombstone. */
fun parseNote(text: String): Pair<Note, Boolean>? {
  val meta = frontmatter(text) ?: return null
  val id = meta["id"] ?: return null
  val end = text.indexOf("\n---", 4)
  val body = text.substring(end + 4).removePrefix("\n")
  return Note(id, meta["icon"].orEmpty(), body, meta["updated"]?.toLongOrNull() ?: 0, meta["parent"].orEmpty()) to (meta["deleted"] == "true")
}

fun frontmatter(text: String): Map<String, String>? {
  if (!text.startsWith("---\n")) return null
  val end = text.indexOf("\n---", 4).takeIf { it > 0 } ?: return null
  return text.substring(4, end).lines().mapNotNull { l ->
    val i = l.indexOf(':'); if (i <= 0) null else l.substring(0, i).trim() to l.substring(i + 1).trim()
  }.toMap()
}
