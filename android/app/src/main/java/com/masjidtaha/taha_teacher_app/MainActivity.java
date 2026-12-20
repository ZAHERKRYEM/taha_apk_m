package com.masjidtaha.taha_teacher_app;

import android.content.SharedPreferences;
import android.graphics.Color;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.Window;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    private static final String PREFS_NAME = "taha_theme";
    private static final String KEY_BG = "bg_hex";
    private static final String KEY_LIGHT = "is_light";
    private static final String DEFAULT_BG_HEX = "#FAF7F2";

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        final SharedPreferences prefs = getSharedPreferences(PREFS_NAME, MODE_PRIVATE);
        final String savedBg = prefs.getString(KEY_BG, DEFAULT_BG_HEX);
        final boolean savedLight = prefs.getBoolean(KEY_LIGHT, true);
        applySystemBars(savedBg, savedLight);
        applySystemBarInsets();
        registerThemeBridge();
    }

    private void registerThemeBridge() {
        if (this.bridge == null) return;
        final WebView webView = this.bridge.getWebView();
        if (webView == null) return;
        webView.addJavascriptInterface(new ThemeBridge(), "TahaTheme");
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
}


