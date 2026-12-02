package app.kwenta.android;

import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import android.os.Bundle;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Kwenta's live status notification: an ongoing notification for things that are happening right now (a sync waiting for
 * a connection, a payment due today). On Android 16 and newer it asks to be shown as a Live Update, with the short text
 * in the status bar chip; older versions show it as a normal ongoing notification. Nothing here leaves the phone.
 *
 * Methods: show({ id, title, text, chip?, progress? }) and hide({ id }). progress is 0-100, or -1 for "working on it".
 */
@CapacitorPlugin(name = "KwentaLive")
public class KwentaLivePlugin extends Plugin {
    private static final String CHANNEL = "kwenta-live";
    // Extras the system reads to promote an ongoing notification to a Live Update (Android 16+). Ignored on older versions.
    private static final String EXTRA_REQUEST_PROMOTED_ONGOING = "android.requestPromotedOngoing";
    private static final String EXTRA_SHORT_CRITICAL_TEXT = "android.shortCriticalText";

    private void ensureChannel(Context ctx) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm.getNotificationChannel(CHANNEL) != null) return;
        NotificationChannel ch = new NotificationChannel(CHANNEL, "Live status", NotificationManager.IMPORTANCE_LOW);
        ch.setDescription("What Kwenta is doing right now: syncing, or a payment due today");
        ch.setShowBadge(false);
        nm.createNotificationChannel(ch);
    }

    @PluginMethod
    public void show(PluginCall call) {
        Context ctx = getContext();
        JSObject out = new JSObject();
        NotificationManagerCompat nm = NotificationManagerCompat.from(ctx);
        if (!nm.areNotificationsEnabled()) {
            out.put("shown", false);
            call.resolve(out);
            return;
        }
        ensureChannel(ctx);

        int id = call.getInt("id", 7001);
        String title = call.getString("title", "Kwenta");
        String text = call.getString("text", "");
        String chip = call.getString("chip");
        Integer progress = call.getInt("progress");

        Intent open = ctx.getPackageManager().getLaunchIntentForPackage(ctx.getPackageName());
        PendingIntent tap = open == null ? null : PendingIntent.getActivity(ctx, id, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);

        NotificationCompat.Builder b = new NotificationCompat.Builder(ctx, CHANNEL)
            .setSmallIcon(R.drawable.ic_stat_kwenta)
            .setColor(0xFF2F7A4D)
            .setContentTitle(title)
            .setContentText(text)
            .setStyle(new NotificationCompat.BigTextStyle().bigText(text))
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setShowWhen(false)
            .setCategory(NotificationCompat.CATEGORY_STATUS)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .setContentIntent(tap);
        if (progress != null) {
            if (progress < 0) b.setProgress(0, 0, true);
            else b.setProgress(100, Math.min(100, progress), false);
        }
        Bundle extras = new Bundle();
        extras.putBoolean(EXTRA_REQUEST_PROMOTED_ONGOING, true);
        if (chip != null && !chip.isEmpty()) extras.putString(EXTRA_SHORT_CRITICAL_TEXT, chip);
        b.addExtras(extras);

        try {
            nm.notify(id, b.build());
            out.put("shown", true);
        } catch (SecurityException e) {
            out.put("shown", false);
        }
        call.resolve(out);
    }

    @PluginMethod
    public void hide(PluginCall call) {
        NotificationManagerCompat.from(getContext()).cancel(call.getInt("id", 7001));
        call.resolve();
    }
}
