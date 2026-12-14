package com.viluong.business;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothDevice;
import android.bluetooth.BluetoothSocket;
import android.content.ComponentName;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.PowerManager;
import android.provider.Settings;
import android.util.Log;
import android.webkit.JavascriptInterface;

import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;

import org.json.JSONObject;

import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public class ViLuongBridge {
    private static final String TAG = "ViLuongBridge";
    private static final UUID SPP_UUID = UUID.fromString("00001101-0000-1000-8000-00805F9B34FB");
    private final MainActivity activity;
    private final NativeTtsEngine ttsEngine;
    private final ExecutorService bluetoothExecutor = Executors.newSingleThreadExecutor();

    public ViLuongBridge(MainActivity activity, NativeTtsEngine ttsEngine) {
        this.activity = activity;
        this.ttsEngine = ttsEngine;
    }

    public void shutdown() {
        bluetoothExecutor.shutdownNow();
    }

    @JavascriptInterface
    public void speak(String text, float rate, float pitch, float volume) {
        if (ttsEngine != null) {
            ttsEngine.speak(text, rate, pitch, volume);
        }
    }

    @JavascriptInterface
    public void speakWithId(String text, float rate, float pitch, float volume, String utteranceId) {
        if (ttsEngine != null) {
            ttsEngine.speak(text, rate, pitch, volume, utteranceId);
        }
    }

    @JavascriptInterface
    public void stopSpeak() {
        if (ttsEngine != null) {
            ttsEngine.stop();
        }
    }

    @JavascriptInterface
    public boolean isTtsSpeaking() {
        return ttsEngine != null && ttsEngine.isSpeaking();
    }

    @JavascriptInterface
    public boolean requestMediaAudioFocus() {
        return ttsEngine == null || ttsEngine.requestMediaAudioFocus();
    }

    @JavascriptInterface
    public void abandonMediaAudioFocus() {
        if (ttsEngine != null) {
            ttsEngine.abandonMediaAudioFocus();
        }
    }

    @JavascriptInterface
    public void setLockScreenAssistantMode(boolean enabled) {
        activity.runOnUiThread(() -> activity.setLockScreenAssistantMode(enabled));
    }

    @JavascriptInterface
    public void startAssistantService() {
        activity.runOnUiThread(activity::startAssistantForegroundService);
    }

    @JavascriptInterface
    public void stopAssistantService() {
        activity.runOnUiThread(activity::stopAssistantForegroundService);
    }

    @JavascriptInterface
    public void pickContact() {
        activity.runOnUiThread(activity::launchNativeContactPicker);
    }

    @JavascriptInterface
    public void dialPhone(String phone) {
        activity.runOnUiThread(() -> {
            try {
                Intent intent = new Intent(Intent.ACTION_DIAL, Uri.parse("tel:" + phone));
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                activity.startActivity(intent);
            } catch (Exception e) {
                Log.e(TAG, "dialPhone failed", e);
            }
        });
    }

    @JavascriptInterface
    public void requestRuntimePermissions() {
        activity.runOnUiThread(() -> {
            try {
                List<String> needed = new ArrayList<>();
                needed.add(Manifest.permission.RECORD_AUDIO);
                needed.add(Manifest.permission.ACCESS_FINE_LOCATION);
                needed.add(Manifest.permission.ACCESS_COARSE_LOCATION);
                needed.add(Manifest.permission.READ_CONTACTS);
                needed.add(Manifest.permission.CALL_PHONE);
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                    needed.add(Manifest.permission.BLUETOOTH_CONNECT);
                    needed.add(Manifest.permission.BLUETOOTH_SCAN);
                }
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                    needed.add(Manifest.permission.POST_NOTIFICATIONS);
                }
                ActivityCompat.requestPermissions(activity, needed.toArray(new String[0]), 9001);
            } catch (Exception e) {
                Log.e(TAG, "requestRuntimePermissions failed", e);
            }
        });
    }

    @JavascriptInterface
    public String getBluetoothStatusJson() {
        return activity.buildBluetoothStatusJson();
    }

    @SuppressLint("MissingPermission")
    @JavascriptInterface
    public String enableSystemBluetooth() {
        JSONObject out = new JSONObject();
        try {
            BluetoothAdapter adapter = BluetoothAdapter.getDefaultAdapter();
            if (adapter == null) {
                out.put("ok", false);
                out.put("systemEnabled", false);
                out.put("message", "Thiết bị không có phần cứng Bluetooth.");
                return out.toString();
            }
            if (!activity.hasBluetoothConnectPermission()) {
                activity.runOnUiThread(activity::requestBluetoothPermission);
                out.put("ok", false);
                out.put("systemEnabled", false);
                out.put("message", "Vui lòng nhấn Cho phép quyền Thiết bị ở gần (Bluetooth) vừa hiện trên màn hình.");
                return out.toString();
            }
            if (adapter.isEnabled()) {
                activity.emitBluetoothStateToWeb();
                out.put("ok", true);
                out.put("systemEnabled", true);
                out.put("message", "Bluetooth hệ thống đang BẬT.");
                return out.toString();
            }
            activity.runOnUiThread(activity::launchBluetoothEnablePrompt);
            out.put("ok", true);
            out.put("systemEnabled", false);
            out.put("message", "Đã mở hộp thoại bật Bluetooth đồng bộ với Quick Settings Android.");
        } catch (Throwable t) {
            Log.e(TAG, "enableSystemBluetooth failed", t);
            try {
                out.put("ok", false);
                out.put("systemEnabled", false);
                out.put("message", "Không thể mở yêu cầu bật Bluetooth: " + t.getMessage());
            } catch (Exception ignored) {
            }
        }
        return out.toString();
    }

    @JavascriptInterface
    public void openBluetoothSettings() {
        activity.runOnUiThread(activity::openBluetoothQuickPanel);
    }

    @SuppressLint("MissingPermission")
    @JavascriptInterface
    public String checkBluetoothPrinter() {
        return activity.buildBluetoothStatusJson();
    }

    @SuppressLint("MissingPermission")
    @JavascriptInterface
    public String printBluetoothReceipt(String receiptText) {
        JSONObject out = new JSONObject();
        try {
            BluetoothAdapter adapter = BluetoothAdapter.getDefaultAdapter();
            if (adapter == null) {
                out.put("ok", false);
                out.put("message", "Thiết bị không hỗ trợ Bluetooth.");
                return out.toString();
            }
            if (!activity.hasBluetoothConnectPermission()) {
                activity.runOnUiThread(activity::requestBluetoothPermission);
                out.put("ok", false);
                out.put("message", "Vui lòng cấp quyền Bluetooth vừa hiện trên màn hình.");
                return out.toString();
            }
            if (!adapter.isEnabled()) {
                activity.runOnUiThread(activity::launchBluetoothEnablePrompt);
                out.put("ok", false);
                out.put("message", "Bluetooth đang tắt — đã mở hộp thoại bật Bluetooth cho bạn.");
                return out.toString();
            }
            Set<BluetoothDevice> bonded = adapter.getBondedDevices();
            if (bonded == null || bonded.isEmpty()) {
                activity.runOnUiThread(activity::openBluetoothQuickPanel);
                out.put("ok", false);
                out.put("message", "Chưa ghép nối máy in Bluetooth nào — đã mở cài đặt Bluetooth để ghép nối.");
                return out.toString();
            }
            final BluetoothDevice printer = bonded.iterator().next();
            final String printerName;
            String tmpName = "";
            try {
                tmpName = printer.getName() != null ? printer.getName() : printer.getAddress();
            } catch (SecurityException se) {
                tmpName = "Máy in Bluetooth";
            }
            printerName = tmpName;
            final String safeReceipt = receiptText != null ? receiptText : "";

            bluetoothExecutor.execute(() -> {
                JSONObject evt = new JSONObject();
                try (BluetoothSocket socket = printer.createRfcommSocketToServiceRecord(SPP_UUID)) {
                    socket.connect();
                    OutputStream os = socket.getOutputStream();
                    byte[] initEscPos = new byte[]{0x1B, 0x40};
                    byte[] body = (safeReceipt + "\n\n\n").getBytes(StandardCharsets.UTF_8);
                    os.write(initEscPos);
                    os.write(body);
                    os.flush();
                    evt.put("ok", true);
                    evt.put("deviceName", printerName);
                    evt.put("message", "Đã gửi lệnh in ESC/POS tới " + printerName);
                } catch (Throwable e) {
                    Log.e(TAG, "printBluetoothReceipt background failed", e);
                    try {
                        evt.put("ok", false);
                        evt.put("deviceName", printerName);
                        evt.put("message", "Lỗi in Bluetooth (" + printerName + "): " + e.getMessage());
                    } catch (Exception ignored) {
                    }
                }
                activity.dispatchWebEvent("viluong-bt-print-result", evt.toString());
            });

            out.put("ok", true);
            out.put("pending", true);
            out.put("deviceName", printerName);
            out.put("message", "Đang kết nối và gửi lệnh in ESC/POS tới " + printerName + "...");
        } catch (Throwable e) {
            Log.e(TAG, "printBluetoothReceipt failed", e);
            try {
                out.put("ok", false);
                out.put("message", "Lỗi in Bluetooth: " + e.getMessage());
            } catch (Exception ignored) {
            }
        }
        return out.toString();
    }

    @JavascriptInterface
    public void openSystemSettings(String action) {
        activity.runOnUiThread(() -> {
            try {
                Intent intent = new Intent(action);
                if (Settings.ACTION_APPLICATION_DETAILS_SETTINGS.equals(action)
                        || Settings.ACTION_MANAGE_OVERLAY_PERMISSION.equals(action)
                        || Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS.equals(action)) {
                    intent.setData(Uri.parse("package:" + activity.getPackageName()));
                }
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                activity.startActivity(intent);
            } catch (Exception e) {
                Log.e(TAG, "openSystemSettings fallback for " + action, e);
                try {
                    Intent fallback = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
                    fallback.setData(Uri.parse("package:" + activity.getPackageName()));
                    fallback.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    activity.startActivity(fallback);
                } catch (Exception ignored) {
                }
            }
        });
    }

    @JavascriptInterface
    public String getPermissionsStatusJson() {
        JSONObject obj = new JSONObject();
        try {
            obj.put("microphone", checkPerm(Manifest.permission.RECORD_AUDIO));
            obj.put("location", checkPerm(Manifest.permission.ACCESS_FINE_LOCATION));
            obj.put("contacts", checkPerm(Manifest.permission.READ_CONTACTS));
            obj.put("phone", checkPerm(Manifest.permission.CALL_PHONE));
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                obj.put("bluetooth", checkPerm(Manifest.permission.BLUETOOTH_CONNECT));
            } else {
                obj.put("bluetooth", "granted");
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                obj.put("post_notifications", checkPerm(Manifest.permission.POST_NOTIFICATIONS));
            } else {
                obj.put("post_notifications", "granted");
            }

            try {
                obj.put("overlay", Settings.canDrawOverlays(activity) ? "granted" : "prompt");
            } catch (Throwable t) {
                obj.put("overlay", "prompt");
            }

            try {
                PowerManager pm = (PowerManager) activity.getSystemService(Activity.POWER_SERVICE);
                boolean ignoringBattery = pm != null && pm.isIgnoringBatteryOptimizations(activity.getPackageName());
                obj.put("battery_optimization", ignoringBattery ? "granted" : "prompt");
            } catch (Throwable t) {
                obj.put("battery_optimization", "prompt");
            }

            try {
                String enabledListeners = Settings.Secure.getString(
                        activity.getContentResolver(),
                        "enabled_notification_listeners"
                );
                String listenerName = new ComponentName(activity, ViLuongNotificationListenerService.class).flattenToString();
                boolean listenerEnabled = enabledListeners != null && enabledListeners.contains(listenerName);
                obj.put("notification_listener", listenerEnabled ? "granted" : "prompt");
            } catch (Throwable t) {
                obj.put("notification_listener", "prompt");
            }
        } catch (Exception e) {
            Log.e(TAG, "getPermissionsStatusJson failed", e);
        }
        return obj.toString();
    }

    private String checkPerm(String perm) {
        try {
            int res = ContextCompat.checkSelfPermission(activity, perm);
            return res == PackageManager.PERMISSION_GRANTED ? "granted" : "prompt";
        } catch (Throwable t) {
            return "prompt";
        }
    }
}
