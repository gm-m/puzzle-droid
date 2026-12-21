package com.puzzledroid.chess;

import android.content.ContentResolver;
import android.content.Intent;
import android.net.Uri;
import androidx.core.content.IntentCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;

/** Forwards PGN text or files sent by other apps. The event is retained until the web app listens. */
@CapacitorPlugin(name = "SharedPgn")
public class SharedPgnPlugin extends Plugin {
    private static final int MAX_BYTES = 5 * 1024 * 1024;

    @Override
    protected void handleOnNewIntent(Intent intent) {
        super.handleOnNewIntent(intent);
        String action = intent.getAction();
        boolean isSend = Intent.ACTION_SEND.equals(action);
        // Reopening the app from the recents list delivers the original intent again.
        boolean isReplay = (intent.getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0;
        if (isReplay || (!isSend && !Intent.ACTION_VIEW.equals(action))) return;

        Uri uri = isSend ? IntentCompat.getParcelableExtra(intent, Intent.EXTRA_STREAM, Uri.class) : intent.getData();
        CharSequence text = isSend ? intent.getCharSequenceExtra(Intent.EXTRA_TEXT) : null;
        getBridge().execute(() -> {
            String pgn = text == null ? "" : text.toString();
            if (uri != null) {
                try {
                    pgn = read(uri);
                } catch (IOException | RuntimeException error) {
                    // Keep the text sent along with the file, if any; empty text is reported by the web app.
                }
            }
            notifyListeners("received", new JSObject().put("text", pgn), true);
        });
    }

    private String read(Uri uri) throws IOException {
        // Other schemes could point another app at our private files.
        if (!ContentResolver.SCHEME_CONTENT.equals(uri.getScheme())) throw new IOException("Origine non supportata");
        try (InputStream in = getContext().getContentResolver().openInputStream(uri)) {
            if (in == null) throw new IOException("Documento non disponibile");
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buffer = new byte[8192];
            for (int count; (count = in.read(buffer)) != -1; ) {
                if (out.size() + count > MAX_BYTES) throw new IOException("Documento troppo grande");
                out.write(buffer, 0, count);
            }
            return new String(out.toByteArray(), StandardCharsets.UTF_8);
        }
    }
}
