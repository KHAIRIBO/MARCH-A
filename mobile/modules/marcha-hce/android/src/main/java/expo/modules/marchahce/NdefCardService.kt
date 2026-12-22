package expo.modules.marchahce

import android.nfc.cardemulation.HostApduService
import android.os.Bundle

/**
 * Emulates an NFC Forum Type 4 tag holding one NDEF URI record (the receive link).
 * Readers select the NDEF application, the Capability Container (E103), then read the NDEF file (E104).
 */
class NdefCardService : HostApduService() {
  private enum class Selected { NONE, CC, NDEF }
  private var selected = Selected.NONE

  override fun processCommandApdu(command: ByteArray, extras: Bundle?): ByteArray {
    val file = ndefFile ?: return FILE_NOT_FOUND
    if (command.size < 4) return WRONG_INSTRUCTION
    val ins = command[1].toInt() and 0xFF
    val p1 = command[2].toInt() and 0xFF
    val p2 = command[3].toInt() and 0xFF

    return when {
      // SELECT by name (the NDEF application)
      ins == 0xA4 && p1 == 0x04 -> {
        selected = Selected.NONE
        if (command.size >= 5 + NDEF_AID.size && command.copyOfRange(5, 5 + NDEF_AID.size).contentEquals(NDEF_AID)) OK else FILE_NOT_FOUND
      }
      // SELECT by file id
      ins == 0xA4 && p1 == 0x00 && command.size >= 7 -> {
        val id = ((command[5].toInt() and 0xFF) shl 8) or (command[6].toInt() and 0xFF)
        selected = when (id) { 0xE103 -> Selected.CC; 0xE104 -> Selected.NDEF; else -> Selected.NONE }
        if (selected == Selected.NONE) FILE_NOT_FOUND else OK
      }
      // READ BINARY
      ins == 0xB0 -> {
        val data = when (selected) { Selected.CC -> capabilityContainer(file.size); Selected.NDEF -> file; Selected.NONE -> return FILE_NOT_FOUND }
        val offset = (p1 shl 8) or p2
        val requested = if (command.size >= 5) (command[4].toInt() and 0xFF).let { if (it == 0) 256 else it } else 256
        if (offset > data.size) return WRONG_OFFSET
        data.copyOfRange(offset, minOf(data.size, offset + requested)) + OK
      }
      else -> WRONG_INSTRUCTION
    }
  }

  override fun onDeactivated(reason: Int) {
    selected = Selected.NONE
  }

  companion object {
    private val NDEF_AID = byteArrayOf(0xD2.toByte(), 0x76, 0x00, 0x00, 0x85.toByte(), 0x01, 0x01)
    private val OK = byteArrayOf(0x90.toByte(), 0x00)
    private val FILE_NOT_FOUND = byteArrayOf(0x6A, 0x82.toByte())
    private val WRONG_OFFSET = byteArrayOf(0x6B, 0x00)
    private val WRONG_INSTRUCTION = byteArrayOf(0x6D, 0x00)

    /** NLEN (2 bytes) + NDEF message, or null when nothing is emitted. */
    @Volatile
    var ndefFile: ByteArray? = null
      private set

    private val prefixes = listOf("", "http://www.", "https://www.", "http://", "https://")

    /** Same bytes as encodeNdefUriMessage() in src/nfc/ndef.ts: one short well-known URI record. */
    fun setUrl(url: String?) {
      if (url == null) {
        ndefFile = null
        return
      }
      val code = (prefixes.size - 1 downTo 1).firstOrNull { url.startsWith(prefixes[it]) } ?: 0
      val rest = url.substring(prefixes[code].length).toByteArray(Charsets.UTF_8)
      require(rest.size + 1 <= 255) { "URL too long for a short NDEF record" }
      val message = byteArrayOf(0xD1.toByte(), 0x01, (rest.size + 1).toByte(), 0x55, code.toByte()) + rest
      ndefFile = byteArrayOf((message.size shr 8).toByte(), message.size.toByte()) + message
    }

    private fun capabilityContainer(ndefFileSize: Int): ByteArray {
      val maxSize = maxOf(ndefFileSize, 0x0100)
      return byteArrayOf(
        0x00, 0x0F, // CC length
        0x20, // mapping version 2.0
        0x00, 0x3B, // max R-APDU data size
        0x00, 0x34, // max C-APDU data size
        0x04, 0x06, // NDEF File Control TLV
        0xE1.toByte(), 0x04, // NDEF file id
        (maxSize shr 8).toByte(), maxSize.toByte(),
        0x00, // read access: free
        0xFF.toByte(), // write access: none
      )
    }
  }
}
