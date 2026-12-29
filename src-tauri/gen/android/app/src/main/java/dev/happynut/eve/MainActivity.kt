package dev.happynut.eve

import android.content.Intent
import android.os.Bundle
import android.view.View
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import android.webkit.JavascriptInterface
import android.view.inputmethod.InputMethodManager
import android.webkit.WebView
import androidx.activity.enableEdgeToEdge
import dev.happynut.eve.sync.PullJob
import dev.happynut.eve.widget.NotesWidget

class MainActivity : TauriActivity() {
  companion object {
    /** on screen: the background pull stands aside, the page syncs itself */
    @Volatile var inFront = false
  }

  /** What the home-screen widget asked for ("note:<id>" or "new"), until the page takes it. */
  @Volatile private var pending = ""
  private var webView: WebView? = null
  @Volatile private var keyboardInset = 0

  override fun onCreate(savedInstanceState: Bundle?) {
    enableEdgeToEdge()
    // A task begun by the reminder (or the widget) keeps that tap as the intent it starts from: reopened from
    // Recents, or brought back after Android let the app go, it would be asked again — today's note on every
    // launch. Only a fresh tap asks.
    val replayed = savedInstanceState != null || (intent.flags and Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0
    if (!replayed) remember(intent)
    super.onCreate(savedInstanceState)
    // Edge to edge, the keyboard no longer shrinks the window: the page would be scrolled up under the
    // status bar to show the caret instead. Shrink the content by the keyboard's height ourselves; the
    // status and navigation bars stay the page's to handle (CSS safe-area insets).
    val content = findViewById<View>(android.R.id.content)
    ViewCompat.setOnApplyWindowInsetsListener(content) { v, insets ->
      val ime = insets.getInsets(WindowInsetsCompat.Type.ime()).bottom
      v.setPadding(0, 0, 0, ime)
      if (ime != keyboardInset) {
        keyboardInset = ime
        webView?.evaluateJavascript("window.dispatchEvent(new CustomEvent('eve-keyboard', { detail: $ime }))", null)
      }
      insets
    }
  }

  override fun onWebViewCreate(webView: WebView) {
    this.webView = webView
    webView.addJavascriptInterface(Bridge(), "EveAndroid")
  }

  override fun onNewIntent(intent: Intent) {
    super.onNewIntent(intent)
    if (remember(intent)) webView?.evaluateJavascript("window.dispatchEvent(new Event('eve-intent'))", null)
  }

  override fun onStart() {
    super.onStart()
    inFront = true
  }

  /** leaving for the home screen: the widget shows what was just written */
  override fun onStop() {
    super.onStop()
    inFront = false
    NotesWidget.refreshSoon(applicationContext)
  }

  private fun remember(intent: Intent?): Boolean {
    if (Opened.wants(intent)) { open(intent!!); return false }
    // the widget's extra, or the phone-setup page's eve://signin?… link (eve://connect?… from older pages)
    val ask = intent?.getStringExtra(NotesWidget.EXTRA_OPEN)
      ?: intent?.dataString?.takeIf { it.startsWith("eve://signin?") || it.startsWith("eve://connect?") }
      ?: return false
    pending = ask
    return true
  }

  /** A file opened with Eve or shared to it: copied (Opened.kt) on a thread of its own, a provider may be slow
   *  (Drive downloads it first), then "open:<path>\n<path>…" for the page, which imports the copies. */
  private fun open(intent: Intent) {
    val app = applicationContext
    Thread {
      val paths = try { Opened.copy(app, intent) } catch (e: Exception) { android.util.Log.w("eve", "open failed", e); emptyList() }
      if (paths.isEmpty()) return@Thread
      pending = "open:" + paths.joinToString("\n")
      // a page not loaded yet takes it with its first takeIntent
      runOnUiThread { webView?.evaluateJavascript("window.dispatchEvent(new Event('eve-intent'))", null) }
    }.start()
  }

  /** window.EveAndroid in the page. */
  inner class Bridge {
    @JavascriptInterface
    fun takeIntent(): String = pending.also { pending = "" }

    @JavascriptInterface
    fun keyboardInset(): Int = this@MainActivity.keyboardInset

    /** A presentation on the whole screen: the status and navigation bars hidden (a swipe from an edge shows them a moment). */
    @JavascriptInterface
    fun immersive(on: Boolean) = runOnUiThread {
      val bars = WindowCompat.getInsetsController(window, window.decorView)
      bars.systemBarsBehavior = WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
      if (on) bars.hide(WindowInsetsCompat.Type.systemBars()) else bars.show(WindowInsetsCompat.Type.systemBars())
    }

    /**
     * Put the caret in the note and bring the keyboard up — a script alone can do neither while the
     * activity is still coming to the front (the webview then hands focus back to whatever had it).
     */
    @JavascriptInterface
    fun showKeyboard() = runOnUiThread {
      val view = webView ?: return@runOnUiThread
      view.postDelayed({
        view.requestFocus()
        view.evaluateJavascript("document.querySelector('.card .tiptap, .page .tiptap')?.focus()") {
          (getSystemService(INPUT_METHOD_SERVICE) as InputMethodManager).showSoftInput(view, InputMethodManager.SHOW_IMPLICIT)
        }
      }, 250)
    }

    /**
     * Export the open note: "md" (body is the Markdown), "pdf", or "png" (printed from the page).
     * Ends in the share sheet; the page hears back through window.dispatchEvent('eve-exported').
     */
    @JavascriptInterface
    fun export(kind: String, title: String, body: String) = runOnUiThread {
      val view = webView ?: return@runOnUiThread
      val done = { ok: Boolean -> view.evaluateJavascript("window.dispatchEvent(new CustomEvent('eve-exported', { detail: $ok }))", null); Unit }
      when (kind) {
        "md" -> { Exporter.markdown(this@MainActivity, title, body); done(true) }
        "pdf" -> Exporter.pdf(this@MainActivity, view, title, done)
        "png" -> Exporter.png(this@MainActivity, view, title, done)
      }
    }

    /** Download a release APK and open the system installer; progress as 'eve-update' events. */
    @JavascriptInterface
    fun installUpdate(url: String) = runOnUiThread {
      Updater.install(this@MainActivity, url) { state, progress ->
        webView?.evaluateJavascript("window.dispatchEvent(new CustomEvent('eve-update', { detail: { state: '$state', progress: $progress } }))", null)
      }
    }

    /** Put a widget pinned to this note on the home screen (the launcher asks where). False if it can't. */
    @JavascriptInterface
    fun pinWidget(noteId: String): Boolean = NotesWidget.requestPin(applicationContext, noteId)

    /** the daily note reminder (Reminder.kt); turned on, it asks for the permission to notify */
    @JavascriptInterface
    fun setReminder(on: Boolean, at: String, template: String) {
      Reminder.set(applicationContext, on, at, template)
      if (on && android.os.Build.VERSION.SDK_INT >= 33 &&
        checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS) != android.content.pm.PackageManager.PERMISSION_GRANTED) {
        runOnUiThread { requestPermissions(arrayOf(android.Manifest.permission.POST_NOTIFICATIONS), 11) }
      }
    }

    /** Settings → Daily notes → Show in widget */
    @JavascriptInterface
    fun widgetDaily(on: Boolean) = NotesWidget.setShowDaily(applicationContext, on)

    /** the notes pinned to the top of the widget, comma-separated (the page shows the pin as on) */
    @JavascriptInterface
    fun widgetTop(): String = NotesWidget.top(applicationContext).joinToString(",")

    /** the GitHub sign-in, so the background pull can run while the app is closed ("" = signed out) */
    @JavascriptInterface
    fun account(repo: String, token: String, host: String) = PullJob.account(applicationContext, repo, token, host)

    @JavascriptInterface
    fun synced(known: String) = PullJob.synced(applicationContext, known)

    /** a note was written: the widget reads the folder again, and the reminders in notes are read again */
    @JavascriptInterface
    fun notesChanged() {
      NotesWidget.refreshSoon(applicationContext)
      LineReminders.scheduleSoon(applicationContext)
    }

    /** a reminder set in a note (`@remind`): the permission to notify, asked then and there */
    @JavascriptInterface
    fun askNotify() {
      if (android.os.Build.VERSION.SDK_INT >= 33 &&
        checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS) != android.content.pm.PackageManager.PERMISSION_GRANTED) {
        runOnUiThread { requestPermissions(arrayOf(android.Manifest.permission.POST_NOTIFICATIONS), 12) }
      }
    }
  }
}
