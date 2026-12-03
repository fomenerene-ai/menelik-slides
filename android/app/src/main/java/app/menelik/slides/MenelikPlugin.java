package app.menelik.slides;

import android.content.ActivityNotFoundException;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.database.Cursor;
import android.net.Uri;
import android.provider.OpenableColumns;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import java.util.Arrays;
import java.util.HashSet;
import java.util.Set;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

/**
 * Fonctions natives de Menelik Slides : coffre de clés (Android Keystore, AES-GCM),
 * lecture des fichiers partagés par d'autres applications (content://), ouverture de liens.
 */
@CapacitorPlugin(name = "Menelik")
public class MenelikPlugin extends Plugin {

    private static final String KEY_ALIAS = "menelik_slides_secrets";
    private static final String PREFS = "menelik_slides_secrets";
    private static final Set<String> NAMES = new HashSet<>(Arrays.asList("apiKey", "unsplashKey", "openaiKey"));
    private static final long MAX_FILE = 300L * 1024 * 1024;

    private SecretKey key() throws Exception {
        KeyStore ks = KeyStore.getInstance("AndroidKeyStore");
        ks.load(null);
        if (ks.containsAlias(KEY_ALIAS)) {
            return ((KeyStore.SecretKeyEntry) ks.getEntry(KEY_ALIAS, null)).getSecretKey();
        }
        KeyGenerator kg = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
        kg.init(
            new KeyGenParameterSpec.Builder(KEY_ALIAS, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setKeySize(256)
                .build()
        );
        return kg.generateKey();
    }

    private SharedPreferences prefs() {
        return getContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    @PluginMethod
    public void getSecret(PluginCall call) {
        String name = call.getString("name", "");
        JSObject ret = new JSObject();
        ret.put("value", "");
        if (!NAMES.contains(name)) {
            call.resolve(ret);
            return;
        }
        String stored = prefs().getString(name, null);
        if (stored == null) {
            call.resolve(ret);
            return;
        }
        try {
            byte[] all = Base64.decode(stored, Base64.NO_WRAP);
            Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
            c.init(Cipher.DECRYPT_MODE, key(), new GCMParameterSpec(128, all, 0, 12));
            byte[] plain = c.doFinal(all, 12, all.length - 12);
            ret.put("value", new String(plain, StandardCharsets.UTF_8));
        } catch (Exception e) {
            // Clé du coffre perdue (restauration sur un autre appareil) : la valeur est illisible.
            prefs().edit().remove(name).apply();
        }
        call.resolve(ret);
    }

    @PluginMethod
    public void setSecret(PluginCall call) {
        String name = call.getString("name", "");
        String value = call.getString("value", "");
        if (!NAMES.contains(name)) {
            call.reject("Nom de clé inconnu");
            return;
        }
        if (value == null || value.isEmpty()) {
            prefs().edit().remove(name).apply();
            call.resolve();
            return;
        }
        try {
            Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
            c.init(Cipher.ENCRYPT_MODE, key());
            byte[] iv = c.getIV();
            byte[] ct = c.doFinal(value.getBytes(StandardCharsets.UTF_8));
            byte[] all = new byte[iv.length + ct.length];
            System.arraycopy(iv, 0, all, 0, iv.length);
            System.arraycopy(ct, 0, all, iv.length, ct.length);
            prefs().edit().putString(name, Base64.encodeToString(all, Base64.NO_WRAP)).apply();
            call.resolve();
        } catch (Exception e) {
            call.reject("Chiffrement impossible", e);
        }
    }

    @PluginMethod
    public void readUri(PluginCall call) {
        String raw = call.getString("uri", "");
        Uri uri = Uri.parse(raw);
        String scheme = uri.getScheme();
        if (!"content".equals(scheme) && !"file".equals(scheme)) {
            call.reject("Adresse non prise en charge");
            return;
        }
        String name = "presentation.menelik";
        try (Cursor cur = getContext().getContentResolver().query(uri, new String[] { OpenableColumns.DISPLAY_NAME }, null, null, null)) {
            if (cur != null && cur.moveToFirst()) {
                String n = cur.getString(0);
                if (n != null && !n.isEmpty()) name = n;
            }
        } catch (Exception ignored) {
            String last = uri.getLastPathSegment();
            if (last != null) name = last;
        }
        try (InputStream in = getContext().getContentResolver().openInputStream(uri)) {
            if (in == null) throw new Exception("Fichier illisible");
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buf = new byte[64 * 1024];
            long total = 0;
            int n;
            while ((n = in.read(buf)) > 0) {
                total += n;
                if (total > MAX_FILE) throw new Exception("Fichier trop volumineux");
                out.write(buf, 0, n);
            }
            JSObject ret = new JSObject();
            ret.put("text", out.toString(StandardCharsets.UTF_8.name()));
            ret.put("name", name);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject(e.getMessage() != null ? e.getMessage() : "Lecture impossible", e);
        }
    }

    @PluginMethod
    public void openUrl(PluginCall call) {
        String url = call.getString("url", "");
        if (url == null || !url.startsWith("https://")) {
            call.reject("Lien refusé");
            return;
        }
        try {
            Intent i = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(i);
            call.resolve();
        } catch (ActivityNotFoundException e) {
            call.reject("Aucun navigateur disponible");
        }
    }
}
