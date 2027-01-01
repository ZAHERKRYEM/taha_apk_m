package com.masjidtaha.taha_teacher_app;

import android.Manifest;
import android.content.ClipData;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.media.MediaScannerConnection;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Base64;
import android.view.View;
import android.view.Window;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;
import androidx.core.content.FileProvider;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;
import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;
import java.util.Locale;
import org.json.JSONObject;

public class MainActivity extends BridgeActivity {

    private static final String PREFS_NAME = "taha_theme";
    private static final String KEY_BG = "bg_hex";
    private static final String KEY_LIGHT = "is_light";
    private static final String DEFAULT_BG_HEX = "#FAF7F2";
    private static final int REQ_STORAGE_LEGACY = 1042;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        final SharedPreferences prefs = getSharedPreferences(PREFS_NAME, MODE_PRIVATE);
        final String savedBg = prefs.getString(KEY_BG, DEFAULT_BG_HEX);
        final boolean savedLight = prefs.getBoolean(KEY_LIGHT, true);
        applySystemBars(savedBg, savedLight);
        applySystemBarInsets();
        registerBridges();
    }

    private void registerBridges() {
        if (this.bridge == null) return;
        final WebView webView = this.bridge.getWebView();
        if (webView == null) return;
        webView.addJavascriptInterface(new ThemeBridge(), "TahaTheme");
        webView.addJavascriptInterface(new FilesBridge(), "TahaFiles");
    }

    private void applySystemBarInsets() {
        final Window window = getWindow();
        WindowCompat.setDecorFitsSystemWindows(window, false);

        final View content = findViewById(android.R.id.content);
        if (content != null) {
            ViewCompat.setOnApplyWindowInsetsListener(content, (v, windowInsets) -> {
                final Insets bars = windowInsets.getInsets(
                        WindowInsetsCompat.Type.systemBars()
                                | WindowInsetsCompat.Type.displayCutout()
                                | WindowInsetsCompat.Type.ime()
                );
                v.setPadding(bars.left, bars.top, bars.right, bars.bottom);
                return WindowInsetsCompat.CONSUMED;
            });
            ViewCompat.requestApplyInsets(content);
        }
    }

    private void applySystemBars(String bgHex, boolean isLight) {
        if (bgHex == null || !bgHex.matches("^#[0-9a-fA-F]{6}$")) {
            bgHex = DEFAULT_BG_HEX;
        }
        final int color = Color.parseColor(bgHex);
        final Window window = getWindow();
        window.getDecorView().setBackgroundColor(color);
        applyLegacyBarColors(window, color);

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            window.setStatusBarContrastEnforced(false);
            window.setNavigationBarContrastEnforced(false);
        }

        final WindowInsetsControllerCompat controller =
                WindowCompat.getInsetsController(window, window.getDecorView());
        controller.setAppearanceLightStatusBars(isLight);
        controller.setAppearanceLightNavigationBars(isLight);

        final View content = findViewById(android.R.id.content);
        if (content != null) {
            content.setBackgroundColor(color);
        }
    }

    @SuppressWarnings("deprecation")
    private void applyLegacyBarColors(Window window, int color) {
        if (Build.VERSION.SDK_INT < 35) {
            window.addFlags(WindowManager.LayoutParams.FLAG_DRAWS_SYSTEM_BAR_BACKGROUNDS);
            window.clearFlags(WindowManager.LayoutParams.FLAG_TRANSLUCENT_STATUS);
            window.clearFlags(WindowManager.LayoutParams.FLAG_TRANSLUCENT_NAVIGATION);
            window.setStatusBarColor(color);
            window.setNavigationBarColor(color);
        }
    }

    private static String sanitizePngName(String filename) {
        String base = filename == null ? "" : filename.trim().replaceAll("[^a-zA-Z0-9._-]", "_");
        base = base.replace("..", "_");
        if (base.isEmpty() || base.equals(".")) {
            base = "report-" + System.currentTimeMillis() + ".png";
        }
        if (!base.toLowerCase(Locale.ROOT).endsWith(".png")) {
            base = base + ".png";
        }
        return base;
    }

    private static String sanitizeGenericFilename(String filename, String defaultExt) {
        String base = filename == null ? "" : filename.trim().replaceAll("[^a-zA-Z0-9._-]", "_");
        base = base.replace("..", "_");
        if (base.isEmpty() || base.equals(".")) {
            base = "export-" + System.currentTimeMillis() + defaultExt;
        }
        return base;
    }

    private static byte[] decodeBase64Png(String base64Data) {
        if (base64Data == null || base64Data.isEmpty()) {
            throw new IllegalArgumentException("Empty image data");
        }
        String clean = base64Data;
        final int comma = clean.indexOf(',');
        if (comma >= 0) {
            clean = clean.substring(comma + 1);
        }
        return Base64.decode(clean, Base64.DEFAULT);
    }

    private static String jsonResult(boolean ok, String key, String value) {
        try {
            final JSONObject obj = new JSONObject();
            obj.put("ok", ok);
            if (key != null && value != null) {
                obj.put(key, value);
            }
            return obj.toString();
        } catch (Exception e) {
            return ok ? "{\"ok\":true}" : "{\"ok\":false}";
        }
    }

    private final class ThemeBridge {
        @JavascriptInterface
        public void setSystemBars(String bgHex, boolean isLight) {
            if (bgHex == null || !bgHex.matches("^#[0-9a-fA-F]{6}$")) return;
            getSharedPreferences(PREFS_NAME, MODE_PRIVATE)
                    .edit()
                    .putString(KEY_BG, bgHex)
                    .putBoolean(KEY_LIGHT, isLight)
                    .apply();
            runOnUiThread(() -> applySystemBars(bgHex, isLight));
        }
    }

    private final class FilesBridge {
        @JavascriptInterface
        public String savePng(String base64Data, String filename) {
            final String safeName = sanitizePngName(filename);
            final byte[] bytes;
            try {
                bytes = decodeBase64Png(base64Data);
            } catch (Exception e) {
                return jsonResult(false, "error", "تعذّرت قراءة بيانات الصورة.");
            }

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                final ContentResolver resolver = getContentResolver();
                final ContentValues values = new ContentValues();
                values.put(MediaStore.Images.Media.DISPLAY_NAME, safeName);
                values.put(MediaStore.Images.Media.MIME_TYPE, "image/png");
                values.put(MediaStore.Images.Media.RELATIVE_PATH, Environment.DIRECTORY_PICTURES + "/MasjidTaha");
                values.put(MediaStore.Images.Media.IS_PENDING, 1);

                Uri uri = null;
                try {
                    uri = resolver.insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, values);
                    if (uri == null) {
                        return jsonResult(false, "error", "تعذّر إنشاء ملف الصورة في المعرض.");
                    }
                    try (OutputStream out = resolver.openOutputStream(uri)) {
                        if (out == null) {
                            resolver.delete(uri, null, null);
                            return jsonResult(false, "error", "تعذّر فتح ملف الصورة للحفظ.");
                        }
                        out.write(bytes);
                        out.flush();
                    }
                    values.clear();
                    values.put(MediaStore.Images.Media.IS_PENDING, 0);
                    resolver.update(uri, values, null, null);
                    return jsonResult(true, "location", "Pictures/MasjidTaha/" + safeName);
                } catch (Exception e) {
                    if (uri != null) {
                        try {
                            resolver.delete(uri, null, null);
                        } catch (Exception ignored) {
                        }
                    }
                    return jsonResult(false, "error", "تعذّر حفظ الصورة في المعرض.");
                }
            } else {
                if (ContextCompat.checkSelfPermission(MainActivity.this, Manifest.permission.WRITE_EXTERNAL_STORAGE)
                        != PackageManager.PERMISSION_GRANTED) {
                    ActivityCompat.requestPermissions(
                            MainActivity.this,
                            new String[]{Manifest.permission.WRITE_EXTERNAL_STORAGE},
                            REQ_STORAGE_LEGACY
                    );
                    return jsonResult(false, "error", "امنح صلاحية التخزين ثم اضغط حفظ مرة أخرى.");
                }
                try {
                    final File dir = new File(
                            Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_PICTURES),
                            "MasjidTaha"
                    );
                    if (!dir.exists() && !dir.mkdirs()) {
                        return jsonResult(false, "error", "تعذّر إنشاء مجلد الصور.");
                    }
                    final File outFile = new File(dir, safeName);
                    try (FileOutputStream fos = new FileOutputStream(outFile)) {
                        fos.write(bytes);
                        fos.flush();
                    }
                    MediaScannerConnection.scanFile(
                            MainActivity.this,
                            new String[]{outFile.getAbsolutePath()},
                            new String[]{"image/png"},
                            null
                    );
                    return jsonResult(true, "location", "Pictures/MasjidTaha/" + safeName);
                } catch (Exception e) {
                    return jsonResult(false, "error", "تعذّر حفظ الصورة في المعرض.");
                }
            }
        }

        @JavascriptInterface
        public String sharePng(String base64Data, String filename, String text) {
            final String safeName = sanitizePngName(filename);
            final byte[] bytes;
            try {
                bytes = decodeBase64Png(base64Data);
            } catch (Exception e) {
                return jsonResult(false, "error", "تعذّرت قراءة بيانات الصورة.");
            }

            try {
                final File dir = new File(getCacheDir(), "reports");
                if (!dir.exists() && !dir.mkdirs()) {
                    return jsonResult(false, "error", "تعذّر تجهيز ملف المشاركة.");
                }
                final File outFile = new File(dir, safeName);
                try (FileOutputStream fos = new FileOutputStream(outFile)) {
                    fos.write(bytes);
                    fos.flush();
                }

                final Uri contentUri = FileProvider.getUriForFile(
                        MainActivity.this,
                        getPackageName() + ".fileprovider",
                        outFile
                );

                final Intent shareIntent = new Intent(Intent.ACTION_SEND);
                shareIntent.setType("image/png");
                shareIntent.putExtra(Intent.EXTRA_STREAM, contentUri);
                if (text != null && !text.isEmpty()) {
                    shareIntent.putExtra(Intent.EXTRA_TEXT, text);
                }
                shareIntent.setClipData(ClipData.newRawUri(safeName, contentUri));
                shareIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);

                final Intent chooser = Intent.createChooser(shareIntent, "مشاركة التقرير اليومي");
                chooser.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);

                runOnUiThread(() -> {
                    try {
                        startActivity(chooser);
                    } catch (Exception ignored) {
                    }
                });
                return jsonResult(true, null, null);
            } catch (Exception e) {
                return jsonResult(false, "error", "تعذّر فتح نافذة المشاركة.");
            }
        }

        @JavascriptInterface
        public String sharePngToPhone(String base64Data, String filename, String phone, String text) {
            final String safeName = sanitizePngName(filename);
            String digits = phone == null ? "" : phone.replaceAll("[^0-9]", "");
            if (digits.startsWith("00")) {
                digits = digits.substring(2);
            }
            if (digits.isEmpty()) {
                return jsonResult(false, "error", "رقم هاتف ولي الأمر غير صالح.");
            }

            final byte[] bytes;
            try {
                bytes = decodeBase64Png(base64Data);
            } catch (Exception e) {
                return jsonResult(false, "error", "تعذّرت قراءة بيانات الصورة.");
            }

            try {
                final File dir = new File(getCacheDir(), "reports");
                if (!dir.exists() && !dir.mkdirs()) {
                    return jsonResult(false, "error", "تعذّر تجهيز ملف المشاركة.");
                }
                final File outFile = new File(dir, safeName);
                try (FileOutputStream fos = new FileOutputStream(outFile)) {
                    fos.write(bytes);
                    fos.flush();
                }

                final Uri contentUri = FileProvider.getUriForFile(
                        MainActivity.this,
                        getPackageName() + ".fileprovider",
                        outFile
                );

                final String jid = digits + "@s.whatsapp.net";
                final Intent waIntent = new Intent(Intent.ACTION_SEND);
                waIntent.setType("image/png");
                waIntent.putExtra(Intent.EXTRA_STREAM, contentUri);
                if (text != null && !text.isEmpty()) {
                    waIntent.putExtra(Intent.EXTRA_TEXT, text);
                }
                waIntent.putExtra("jid", jid);
                waIntent.setClipData(ClipData.newRawUri(safeName, contentUri));
                waIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);

                String targetPkg = null;
                waIntent.setPackage("com.whatsapp");
                if (waIntent.resolveActivity(getPackageManager()) != null) {
                    targetPkg = "com.whatsapp";
                } else {
                    waIntent.setPackage("com.whatsapp.w4b");
                    if (waIntent.resolveActivity(getPackageManager()) != null) {
                        targetPkg = "com.whatsapp.w4b";
                    }
                }

                final Intent launchIntent;
                if (targetPkg != null) {
                    waIntent.setPackage(targetPkg);
                    launchIntent = waIntent;
                } else {
                    waIntent.setPackage(null);
                    waIntent.removeExtra("jid");
                    final Intent chooser = Intent.createChooser(waIntent, "مشاركة التقرير مع ولي الأمر");
                    chooser.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                    launchIntent = chooser;
                }

                runOnUiThread(() -> {
                    try {
                        startActivity(launchIntent);
                    } catch (Exception ignored) {
                    }
                });
                return jsonResult(true, "mode", targetPkg != null ? "whatsapp" : "chooser");
            } catch (Exception e) {
                return jsonResult(false, "error", "تعذّر فتح واتساب لإرسال التقرير.");
            }
        }

        @JavascriptInterface
        public String saveTextFile(String base64Data, String filename, String mimeType) {
            final String safeMime = (mimeType == null || mimeType.trim().isEmpty()) ? "text/plain" : mimeType.trim();
            final String safeName = sanitizeGenericFilename(filename, safeMime.contains("vcard") ? ".vcf" : ".txt");
            final byte[] bytes;
            try {
                bytes = decodeBase64Png(base64Data);
            } catch (Exception e) {
                return jsonResult(false, "error", "تعذّرت قراءة بيانات الملف.");
            }

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                final ContentResolver resolver = getContentResolver();
                final ContentValues values = new ContentValues();
                values.put(MediaStore.Downloads.DISPLAY_NAME, safeName);
                values.put(MediaStore.Downloads.MIME_TYPE, safeMime);
                values.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/MasjidTaha");
                values.put(MediaStore.Downloads.IS_PENDING, 1);

                Uri uri = null;
                try {
                    uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
                    if (uri == null) {
                        return jsonResult(false, "error", "تعذّر إنشاء الملف في التنزيلات.");
                    }
                    try (OutputStream out = resolver.openOutputStream(uri)) {
                        if (out == null) {
                            resolver.delete(uri, null, null);
                            return jsonResult(false, "error", "تعذّر فتح الملف للحفظ.");
                        }
                        out.write(bytes);
                        out.flush();
                    }
                    values.clear();
                    values.put(MediaStore.Downloads.IS_PENDING, 0);
                    resolver.update(uri, values, null, null);
                    return jsonResult(true, "location", "Downloads/MasjidTaha/" + safeName);
                } catch (Exception e) {
                    if (uri != null) {
                        try {
                            resolver.delete(uri, null, null);
                        } catch (Exception ignored) {
                        }
                    }
                    return jsonResult(false, "error", "تعذّر حفظ الملف في التنزيلات.");
                }
            } else {
                if (ContextCompat.checkSelfPermission(MainActivity.this, Manifest.permission.WRITE_EXTERNAL_STORAGE)
                        != PackageManager.PERMISSION_GRANTED) {
                    ActivityCompat.requestPermissions(
                            MainActivity.this,
                            new String[]{Manifest.permission.WRITE_EXTERNAL_STORAGE},
                            REQ_STORAGE_LEGACY
                    );
                    return jsonResult(false, "error", "امنح صلاحية التخزين ثم اضغط تصدير مرة أخرى.");
                }
                try {
                    final File dir = new File(
                            Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS),
                            "MasjidTaha"
                    );
                    if (!dir.exists() && !dir.mkdirs()) {
                        return jsonResult(false, "error", "تعذّر إنشاء مجلد التنزيلات.");
                    }
                    final File outFile = new File(dir, safeName);
                    try (FileOutputStream fos = new FileOutputStream(outFile)) {
                        fos.write(bytes);
                        fos.flush();
                    }
                    MediaScannerConnection.scanFile(
                            MainActivity.this,
                            new String[]{outFile.getAbsolutePath()},
                            new String[]{safeMime},
                            null
                    );
                    return jsonResult(true, "location", "Downloads/MasjidTaha/" + safeName);
                } catch (Exception e) {
                    return jsonResult(false, "error", "تعذّر حفظ الملف في التنزيلات.");
                }
            }
        }
    }
}
