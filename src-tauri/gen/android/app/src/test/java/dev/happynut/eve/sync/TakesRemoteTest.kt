package dev.happynut.eve.sync

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class TakesRemoteTest {
  private fun note(updated: Int, words: String) = "---\nid: a\nupdated: $updated\n---\n$words".toByteArray()
  private val agreed = note(1, "# Plan")

  @Test
  fun wordsWrittenHereAndNotYetPushedAreNeverWrittenOver() =
    assertFalse(takesRemote(note(2, "# Plan\nwritten on the train"), blobSha(agreed)))

  @Test
  fun aNoteUntouchedSinceTheLastSyncTakesTheRemoteVersion() = assertTrue(takesRemote(agreed, blobSha(agreed)))

  @Test
  fun aNoteNotHereYetComesDown() {
    assertTrue(takesRemote(null, ""))
    assertTrue(takesRemote(null, blobSha(agreed)))
  }

  @Test
  fun aNoteMadeHereAndThereBeforeEitherSyncedIsLeftForTheApp() = assertFalse(takesRemote(agreed, ""))

  @Test
  fun aBlobsIdIsGits() = assertEquals("e69de29bb2d1d6434b8b29ae775ad8c2e48c5391", blobSha(ByteArray(0)))
}
