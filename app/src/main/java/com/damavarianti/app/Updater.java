package com.damavarianti.app;

import android.app.Activity;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.job.JobInfo;
import android.app.job.JobScheduler;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;

import androidx.core.content.FileProvider;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;

/** Controlla le Release su GitHub e installa le nuove versioni dell'APK. */
public final class Updater {
    static final String API = "https://api.github.com/repos/mrcfelici/dama-android/releases/latest";
    static final String CHANNEL = "aggiornamenti";
    static final int JOB_ID = 1;
    static final long PERIOD_MS = 12L * 60 * 60 * 1000;

    public static final class Release {
        int build;
        String url, name, notes;
    }

    private Updater() {}

    static HttpURLConnection open(String url) throws Exception {
        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
        c.setConnectTimeout(10000);
        c.setReadTimeout(20000);
        c.setInstanceFollowRedirects(true);
        c.setRequestProperty("User-Agent", "Dama-Android");
        return c;
    }

    /** Ultima release pubblicata, o null se non disponibile. */
    static Release fetchLatest() throws Exception {
        HttpURLConnection c = open(API);
        c.setRequestProperty("Accept", "application/vnd.github+json");
        try {
            if (c.getResponseCode() != 200) return null;
            ByteArrayOutputStream bo = new ByteArrayOutputStream();
            copy(c.getInputStream(), bo);
            JSONObject o = new JSONObject(bo.toString("UTF-8"));
            String tag = o.optString("tag_name", "");
            if (!tag.startsWith("build-")) return null;
            Release r = new Release();
            r.build = Integer.parseInt(tag.substring(6));
            r.name = o.optString("name", tag);
            r.notes = o.optString("body", "");
            JSONArray as = o.optJSONArray("assets");
            if (as != null) for (int i = 0; i < as.length(); i++) {
                JSONObject a = as.getJSONObject(i);
                if (a.optString("name").endsWith(".apk")) r.url = a.optString("browser_download_url");
            }
            return r.url == null ? null : r;
        } finally {
            c.disconnect();
        }
    }

    static boolean isNewer(Release r) {
        return r != null && r.build > BuildConfig.VERSION_CODE;
    }

    interface Progress { void on(int percent); }

    static File download(Context ctx, Release r, Progress p) throws Exception {
        File dir = new File(ctx.getCacheDir(), "updates");
        if (!dir.exists()) dir.mkdirs();
        File[] old = dir.listFiles();
        if (old != null) for (File f : old) f.delete();
        File out = new File(dir, "Dama-" + r.build + ".apk");
        HttpURLConnection c = open(r.url);
        try {
            if (c.getResponseCode() != 200) throw new Exception("HTTP " + c.getResponseCode());
            long total = c.getContentLengthLong(), done = 0;
            try (InputStream in = c.getInputStream(); OutputStream os = new FileOutputStream(out)) {
                byte[] buf = new byte[16384];
                int n, last = -1;
                while ((n = in.read(buf)) > 0) {
                    os.write(buf, 0, n);
                    done += n;
                    if (total > 0 && p != null) {
                        int pc = (int) (done * 100 / total);
                        if (pc != last) { last = pc; p.on(pc); }
                    }
                }
            }
        } finally {
            c.disconnect();
        }
        return out;
    }

    static void install(Activity a, File apk) {
        Uri uri = FileProvider.getUriForFile(a, a.getPackageName() + ".files", apk);
        Intent i = new Intent(Intent.ACTION_VIEW);
        i.setDataAndType(uri, "application/vnd.android.package-archive");
        i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
        a.startActivity(i);
    }

    static void schedule(Context ctx) {
        JobScheduler js = ctx.getSystemService(JobScheduler.class);
        if (js == null || js.getPendingJob(JOB_ID) != null) return;
        js.schedule(new JobInfo.Builder(JOB_ID, new ComponentName(ctx, UpdateJobService.class))
                .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
                .setPeriodic(PERIOD_MS)
                .setPersisted(true)
                .build());
    }

    /** Notifica una nuova versione, una sola volta per build. */
    static void notifyOnce(Context ctx, Release r) {
        SharedPreferences sp = ctx.getSharedPreferences("updater", Context.MODE_PRIVATE);
        if (sp.getInt("notified", 0) >= r.build) return;
        NotificationManager nm = ctx.getSystemService(NotificationManager.class);
        if (nm == null || !nm.areNotificationsEnabled()) return;
        nm.createNotificationChannel(new NotificationChannel(CHANNEL, "Aggiornamenti", NotificationManager.IMPORTANCE_DEFAULT));
        Intent open = new Intent(ctx, MainActivity.class)
                .putExtra(MainActivity.EXTRA_UPDATE, true)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent pi = PendingIntent.getActivity(ctx, 0, open,
                PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        Notification n = new Notification.Builder(ctx, CHANNEL)
                .setSmallIcon(R.drawable.ic_notify)
                .setContentTitle("Nuova versione della Dama")
                .setContentText("Tocca per aggiornare alla build " + r.build)
                .setContentIntent(pi)
                .setAutoCancel(true)
                .build();
        nm.notify(1, n);
        sp.edit().putInt("notified", r.build).apply();
    }

    static void copy(InputStream in, OutputStream out) throws Exception {
        byte[] b = new byte[8192];
        int n;
        while ((n = in.read(b)) > 0) out.write(b, 0, n);
    }
}
