package dev.happynut.eve.sync

import java.security.MessageDigest

/** git's blob id, as the tree listing reports it */
fun blobSha(data: ByteArray): String {
  val md = MessageDigest.getInstance("SHA-1")
  md.update("blob ${data.size}\u0000".toByteArray())
  return md.digest(data).joinToString("") { "%02x".format(it) }
}

/** `agreed`: the blob this phone and GitHub last both had, "" for none. */
fun takesRemote(local: ByteArray?, agreed: String): Boolean = local == null || blobSha(local) == agreed
