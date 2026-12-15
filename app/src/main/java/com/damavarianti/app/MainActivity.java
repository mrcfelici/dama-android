package com.damavarianti.app;

import android.Manifest;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.webkit.JavascriptInterface;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

import java.io.File;

public class MainActivity extends Activity {
    static final String EXTRA_UPDATE = "update";

    private WebView web;
    private Updater.Release pendingInstall;
    private boolean busy;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        web = new WebView(this);
        web.setBackgroundColor(Color.parseColor("#1d1611"));
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(true);
        s.setTextZoom(100);
        web.setWebViewClient(new WebViewClient());
        web.addJavascriptInterface(new Bridge(), "DamaApp");
        setContentView(web);
        if (state != null) web.restoreState(state);
        else web.loadUrl("file:///android_asset/index.html");

        if (Build.VERSION.SDK_INT >= 33
                && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED)
            requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, 1);
        try { Updater.schedule(this); } catch (Exception ignored) { }  // il gioco deve partire comunque
        if (state == null) checkForUpdate(getIntent().getBooleanExtra(EXTRA_UPDATE, false));
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        if (intent.getBooleanExtra(EXTRA_UPDATE, false)) checkForUpdate(true);
    }

    @Override
    protected void onResume() {
        super.onResume();
        // ritorno dalle impostazioni "Installa app sconosciute"
        if (pendingInstall != null && getPackageManager().canRequestPackageInstalls()) {
            Updater.Release r = pendingInstall;
            pendingInstall = null;
            downloadAndInstall(r);
        }
    }

    private void checkForUpdate(boolean manual) {
        if (busy) return;
        busy = true;
        new Thread(() -> {
            Updater.Release r = null;
            boolean failed = false;
            try { r = Updater.fetchLatest(); } catch (Exception e) { failed = true; }
            final Updater.Release rel = r;
            final boolean err = failed;
            runOnUiThread(() -> {
                busy = false;
                if (isFinishing()) return;
                if (Updater.isNewer(rel)) askUpdate(rel);
                else if (manual) toast(err ? "Impossibile controllare gli aggiornamenti" : "Hai già l'ultima versione");
            });
        }).start();
    }

    private void askUpdate(Updater.Release r) {
        String msg = "È disponibile la build " + r.build + " (tu hai la " + BuildConfig.VERSION_CODE + ").";
        if (r.notes != null && !r.notes.isEmpty()) msg += "\n\n" + r.notes.replace("**", "");
        new AlertDialog.Builder(this)
                .setTitle("Nuova versione disponibile")
                .setMessage(msg)
                .setPositiveButton("Aggiorna", (d, w) -> startUpdate(r))
                .setNegativeButton("Più tardi", null)
                .show();
    }

    private void startUpdate(Updater.Release r) {
        if (!getPackageManager().canRequestPackageInstalls()) {
            new AlertDialog.Builder(this)
                    .setTitle("Permesso necessario")
                    .setMessage("Per installare l'aggiornamento consenti a Dama di installare app, poi torna indietro.")
                    .setPositiveButton("Apri impostazioni", (d, w) -> {
                        pendingInstall = r;
                        startActivity(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                                Uri.parse("package:" + getPackageName())));
                    })
                    .setNegativeButton("Annulla", null)
                    .show();
            return;
        }
        downloadAndInstall(r);
    }

    private void downloadAndInstall(Updater.Release r) {
        AlertDialog dlg = new AlertDialog.Builder(this)
                .setTitle("Aggiornamento")
                .setMessage("Download in corso…")
                .setCancelable(false)
                .show();
        new Thread(() -> {
            try {
                File apk = Updater.download(this, r, pc -> runOnUiThread(() -> dlg.setMessage("Download in corso… " + pc + "%")));
                runOnUiThread(() -> { dlg.dismiss(); Updater.install(this, apk); });
            } catch (Exception e) {
                runOnUiThread(() -> { dlg.dismiss(); toast("Download non riuscito, riprova più tardi"); });
            }
        }).start();
    }

    private void toast(String t) {
        Toast.makeText(this, t, Toast.LENGTH_LONG).show();
    }

    @Override
    protected void onSaveInstanceState(Bundle out) {
        super.onSaveInstanceState(out);
        web.saveState(out);
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        web.evaluateJavascript("window.damaBack ? window.damaBack() : false", value -> {
            if (!"true".equals(value)) MainActivity.super.onBackPressed();
        });
    }

    /** Funzioni richiamabili dal gioco (JavaScript). */
    class Bridge {
        @JavascriptInterface
        public String version() {
            return BuildConfig.VERSION_NAME;
        }

        @JavascriptInterface
        public void checkUpdates() {
            runOnUiThread(() -> checkForUpdate(true));
        }
    }
}
