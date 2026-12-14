package com.viluong.business;

import android.app.Notification;
import android.os.Bundle;
import android.service.notification.NotificationListenerService;
import android.service.notification.StatusBarNotification;
import android.util.Log;

import org.json.JSONObject;

public class ViLuongNotificationListenerService extends NotificationListenerService {
    private static final String TAG = "ViLuongNotifListener";

    public interface NotificationCallback {
        void onNotificationReceived(String jsonPayload);
    }

    private static volatile NotificationCallback callback;

    public static void setCallback(NotificationCallback cb) {
        callback = cb;
    }

    @Override
    public void onNotificationPosted(StatusBarNotification sbn) {
        try {
            if (sbn == null || sbn.getNotification() == null) return;
            String pkg = sbn.getPackageName();
            if (pkg == null || getPackageName().equals(pkg)) return;

            Bundle extras = sbn.getNotification().extras;
            if (extras == null) return;

            CharSequence titleCs = extras.getCharSequence(Notification.EXTRA_TITLE);
            CharSequence textCs = extras.getCharSequence(Notification.EXTRA_TEXT);
            CharSequence bigTextCs = extras.getCharSequence(Notification.EXTRA_BIG_TEXT);

            String title = titleCs != null ? titleCs.toString() : "";
            String content = bigTextCs != null ? bigTextCs.toString() : (textCs != null ? textCs.toString() : "");
            if (content.trim().isEmpty()) return;

            JSONObject obj = new JSONObject();
            obj.put("packageName", pkg);
            obj.put("title", title);
            obj.put("content", content);
            obj.put("postTime", sbn.getPostTime());
            NotificationCallback cb = callback;
            if (cb != null) {
                cb.onNotificationReceived(obj.toString());
            }
        } catch (Throwable t) {
            Log.e(TAG, "Error reading StatusBarNotification extras", t);
        }
    }
}
