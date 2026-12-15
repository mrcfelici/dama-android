package com.damavarianti.app;

import android.app.job.JobParameters;
import android.app.job.JobService;

/** Controllo periodico in background: notifica se c'è una nuova versione. */
public class UpdateJobService extends JobService {
    @Override
    public boolean onStartJob(JobParameters params) {
        new Thread(() -> {
            try {
                Updater.Release r = Updater.fetchLatest();
                if (Updater.isNewer(r)) Updater.notifyOnce(this, r);
            } catch (Exception ignored) {
            }
            jobFinished(params, false);
        }).start();
        return true;
    }

    @Override
    public boolean onStopJob(JobParameters params) {
        return true;
    }
}
