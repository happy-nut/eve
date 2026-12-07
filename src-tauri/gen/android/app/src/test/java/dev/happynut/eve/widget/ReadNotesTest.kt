package dev.happynut.eve.widget

import org.junit.Assert.assertEquals
import org.junit.Test
import java.nio.file.Files

class ReadNotesTest {
  @Test
  fun leavesOutTheCalendarsScheduleAndItsEvents() {
    val dir = Files.createTempDirectory("notes").toFile()
    fun note(id: String, body: String, parent: String? = null) =
      dir.resolve("$id.md").writeText("---\nid: $id\nupdated: 5\ndeleted: false\norder: 0${parent?.let { "\nparent: $it" } ?: ""}\n---\n$body")
    note("daily-calendar", "# Daily notes\n")
    note("sched", "# Schedule\n\n```database\n{\"title\":\"Schedule\",\"props\":[]}\n```\n", "daily-calendar")
    note("trip", "# Trip\n", "sched")
    note("reading", "# Reading\n\n```database\n{\"title\":\"Reading\",\"props\":[]}\n```\n")
    note("book", "# A book\n", "reading")
    assertEquals(setOf("reading", "book"), readNotes(dir).map { it.id }.toSet())
  }
}
